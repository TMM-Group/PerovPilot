import { test } from 'node:test'
import assert from 'node:assert/strict'
import gateway, { reserveSQL } from '../gateway/index.js'

const origin = 'https://tmm-group.github.io'
const token = 'dummy-provider-token-for-tests'
const input = {
  visitor: '00000000-0000-4000-8000-000000000001',
  question: '示例电池的效率是多少？',
  lang: 'zh',
  context: ['Synthetic cell · 18%'],
  history: [['示例中有几种电池？', '一种。']],
}

function request(body = input, { method = 'POST', path = '/api/answer', headers } = {}) {
  return new Request('https://gateway.invalid' + path, {
    method,
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  })
}

function reply(content, finish_reason = 'stop') {
  return Response.json({ choices: [{ message: { content }, finish_reason }] })
}

// Capture D1 bindings here. test_chat.py executes the production SQL in SQLite.
function fixture(t) {
  const batches = []
  const upstream = t.mock.method(globalThis, 'fetch', async () => reply(' 18% [1] ', 'length'))
  const env = {
    DEEPSEEK_API_KEY: token,
    DB: {
      prepare: (sql) => ({ bind: (...params) => ({ sql, params }) }),
      async batch(statements) {
        batches.push(statements)
        return [{}, { results: [{ hits: 1 }] }]
      },
    },
  }
  return { upstream, env, batches }
}

async function checkError(response, status, code) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { error: code })
  assert.ok(!JSON.stringify([...response.headers]).includes(token))
}

test('gateway checks origin, route and method before spending quota', async (t) => {
  const { env, upstream, batches } = fixture(t)
  const preflight = await gateway.fetch(request(input, { method: 'OPTIONS' }), env)
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.equal(preflight.headers.get('vary'), 'Origin')
  for (const method of ['POST', 'OPTIONS']) {
    for (const other of ['null', origin + '.invalid', 'http://localhost:5173']) {
      const req = request(input, { method, headers: { origin: other } })
      await checkError(await gateway.fetch(req, env), 403, 'origin')
    }
  }
  const missing = request()
  missing.headers.delete('origin')
  await checkError(await gateway.fetch(missing, env), 403, 'origin')
  await checkError(await gateway.fetch(request(input, { method: 'GET' }), env), 405, 'method')
  await checkError(await gateway.fetch(request(input, { path: '/other' }), env), 404, 'not_found')
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(batches.length, 0)
})

test('malformed, oversized and invalid questions never reach D1 or the model', async (t) => {
  const { env, upstream, batches } = fixture(t)
  for (const patch of [
    { visitor: 'invalid' },
    { lang: 'fr' },
    { question: '   ' },
    { question: 'q'.repeat(1801) },
    { context: ['x'.repeat(561)] },
    { context: Array(7).fill('a') },
    { context: [42] },
    { history: [['missing answer']] },
    { history: Array(6).fill(['q', 'a']) },
    { history: [['q'.repeat(341), 'a']] },
    { history: [['q', 'a'.repeat(451)]] },
  ])
    await checkError(await gateway.fetch(request({ ...input, ...patch }), env), 400, 'input')
  for (const req of [
    request('{'),
    request(input, { headers: { 'content-type': 'text/plain' } }),
    request(input, { headers: { 'content-length': '32769' } }),
    request({ ...input, padding: '字'.repeat(11000) }),
  ])
    await checkError(await gateway.fetch(req, env), 400, 'input')
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(batches.length, 0)
})

test('gateway sends bounded evidence and history only to the configured upstream', async (t) => {
  const { env, upstream, batches } = fixture(t)
  const result = await gateway.fetch(request(input), env)
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), { answer: '18% [1]', model: 'deepseek-flash', truncated: true })
  assert.equal(upstream.mock.callCount(), 1)
  const [url, options] = upstream.mock.calls[0].arguments
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  assert.equal(options.redirect, 'error')
  assert.equal(options.headers.Authorization, 'Bearer ' + token)
  assert.ok(!options.body.includes(token) && !options.body.includes(input.visitor))
  const body = JSON.parse(options.body)
  assert.equal(body.model, 'deepseek-flash')
  assert.deepEqual(
    body.messages.map((m) => m.role),
    ['system', 'user'],
  )
  assert.deepEqual(JSON.parse(body.messages[1].content), {
    language: input.lang,
    question: input.question,
    history: input.history,
    evidence: [{ id: 1, text: input.context[0] }],
  })
  assert.equal(batches[0][1].sql, reserveSQL)
  assert.ok(!JSON.stringify(batches).includes(input.visitor))
  assert.ok(!JSON.stringify(batches).includes(input.question))
  assert.deepEqual(batches[0][1].params.slice(-2), [100, 10])
})

test('a denied reservation, invalid limits or an unavailable quota store blocks upstream calls', async (t) => {
  const { env, upstream } = fixture(t)
  for (const patch of [{ DB: null }, { DEEPSEEK_API_KEY: '' }]) {
    await checkError(await gateway.fetch(request(), { ...env, ...patch }), 503, 'unavailable')
  }
  for (const patch of [
    { DAILY_CAP: '0' },
    { VISITOR_CAP: '-1' },
    { DAILY_CAP: '1.5' },
    { VISITOR_CAP: 'invalid' },
  ]) {
    await checkError(await gateway.fetch(request(), { ...env, ...patch }), 429, 'limit')
  }
  env.DB.batch = async () => [{}, { results: [] }]
  await checkError(await gateway.fetch(request(), env), 429, 'limit')
  env.DB.batch = async () => {
    throw Error(token)
  }
  await checkError(await gateway.fetch(request(), env), 503, 'quota_store')
  assert.equal(upstream.mock.callCount(), 0)
})

test('day boundary is midnight UTC+8 and changes the stored visitor digest', async (t) => {
  const { env, batches } = fixture(t)
  env.DAILY_CAP = '17'
  env.VISITOR_CAP = '3'
  let now = Date.parse('2026-01-01T15:59:58Z')
  t.mock.method(Date, 'now', () => now)
  for (let i = 0; i < 3; i++) {
    assert.equal((await gateway.fetch(request(), env)).status, 200)
    now += 1500
  }
  const [[day, id], [same, another], [tomorrow, newId]] = batches.map((b) => b[1].params)
  assert.equal(day, same)
  assert.equal(id, another)
  assert.equal(tomorrow, day + 1)
  assert.notEqual(id, newId)
  assert.match(id, /^[0-9a-f]{64}$/)
  assert.deepEqual(batches[2][0].params, [tomorrow - 1])
  assert.deepEqual(batches[2][1].params.slice(-3), [tomorrow, 17, 3])
})

test('invalid replies, upstream errors and echoed credentials are sanitized', async (t) => {
  const { env, upstream } = fixture(t)
  for (const bad of [' ', 'x'.repeat(13001), 'echo ' + token]) {
    upstream.mock.mockImplementation(async () => reply(bad))
    await checkError(await gateway.fetch(request(), env), 502, 'invalid_reply')
  }
  upstream.mock.mockImplementation(async () => new Response(token, { status: 429 }))
  await checkError(await gateway.fetch(request(), env), 502, 'upstream_429')
  upstream.mock.mockImplementation(async () => {
    throw Error(token)
  })
  await checkError(await gateway.fetch(request(), env), 502, 'connection')
})

test('native search returns bounded real sources, suppresses private fields and accepts no tool selection', async (t) => {
  const { env, upstream, batches } = fixture(t)
  const url = 'https://example.org/paper'
  const message = {
    content: 'Published in 2026',
    reasoning_content: 'hidden',
    annotations: [
      { type: 'url_citation', url_citation: { title: 'New publication', url } },
      { type: 'url_citation', url_citation: { title: token, url: 'https://other.example/test' } },
      { type: 'url_citation', url_citation: { url: 'javascript:alert(1)' } },
    ],
    server_tool_calls: [
      {
        calls: [
          {
            type: 'deepseek_web_search',
            status: 'completed',
            signature: 'private',
            sources: [
              { url: 'https://other.example/uncited' },
              { url, title: 'Research', published_at: '2026-07-22T09:30:00Z', snippet: 'snippet' },
            ],
          },
        ],
      },
    ],
  }
  upstream.mock.mockImplementation(async () => Response.json({ choices: [{ message }] }))
  await checkError(await gateway.fetch(request({ ...input, search: 'yes' }), env), 400, 'input')
  const result = await gateway.fetch(request({ ...input, search: true, tools: [{ type: 'custom' }] }), env)
  const body = JSON.parse(upstream.mock.calls[0].arguments[1].body)
  assert.deepEqual(body.tools, [{ type: 'deepseek_web_search' }])
  assert.equal(body.max_tokens, 900)
  assert.equal(body.thinking.type, 'disabled')
  assert.equal(body.tool_choice, undefined)
  assert.equal(batches.length, 1)
  assert.deepEqual(await result.json(), {
    answer: message.content,
    model: 'deepseek-flash',
    truncated: false,
    searched: true,
    webSources: [{ title: 'New publication', url, date: '2026-07-22' }],
  })
  upstream.mock.mockImplementation(async () => reply('No citation'))
  const skipped = await (await gateway.fetch(request({ ...input, search: true }), env)).json()
  assert.equal(skipped.searched, false)
  assert.deepEqual(skipped.webSources, [])
})
