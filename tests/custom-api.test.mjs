import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  configure,
  endpoint,
  chatURL,
  connection,
  askPersonal,
  removeConnection,
} from '../src/personalModel.js'
import { respond } from '../src/conversation.js'
const id = 'personal-compatible'
test('compatible endpoints accept provider paths or loopback, with no URL credentials or redirects', () => {
  for (const [url, base] of [
    ['https://example.org', 'https://example.org/v1'],
    ['https://example.org/endpoint/v1/', 'https://example.org/endpoint/v1'],
    ['http://127.0.0.1:11434/v1/chat/completions', 'http://127.0.0.1:11434/v1'],
    ['http://[::1]:5099', 'http://[::1]:5099/v1'],
  ])
    assert.equal(chatURL(url), base + '/chat/completions')
  for (const url of [
    '',
    'http://insecure.tld/',
    'https://u:p@example.org',
    'https://site.tld?key=not-allowed',
    'https://site.tld#no',
    'file:///tmp/test',
    'data:,test',
    'http://localhost.example.org',
    'http://127.0.0.1@other.tld/',
  ])
    assert.throws(() => chatURL(url), /url/)
})
test('custom chats are separate from the gateway and never send DeepSeek-specific options', async (t) => {
  let seen = []
  const key = 'sample-test-key-1234',
    model = 'provider/model:latest'
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    seen.push({ url, opts })
    return Response.json({ choices: [{ message: { content: [{ type: 'text', text: 'Result' }] } }] })
  })
  const signal = new AbortController().signal
  try {
    configure(id, key, model, 'https://api.example.org/compatible/v1')
    assert.equal(endpoint(id), 'https://api.example.org/compatible/v1/chat/completions')
    assert.equal(connection(id), model)
    const r = await respond({
      question: '为何铁电材料的声子软化与应变有关？',
      model: id,
      turns: [],
      papers: [],
      studies: [],
      lang: 'zh',
      signal,
      status() {},
    })
    assert.equal(r.answer, 'Result')
    assert.equal(r.source, model)
    assert.equal(r.provider, id)
    assert.equal(r.webProvider, undefined)
    assert.equal(seen.length, 1)
    const [{ url, opts }] = seen
    assert.equal(url, endpoint(id))
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.headers.Authorization, 'Bearer ' + key)
    assert.ok(!opts.body.includes(key))
    assert.ok(!JSON.stringify(r).includes(key))
    const body = JSON.parse(opts.body)
    assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'stream'])
    configure(id, '', 'local-model', 'http://localhost:11434/v1/')
    await askPersonal(id, { question: 'test' }, signal)
    assert.equal(seen[1].opts.headers.Authorization, undefined)
    assert.equal(seen[1].url, 'http://localhost:11434/v1/chat/completions')
    removeConnection(id)
    assert.equal(endpoint(id), '')
    await assert.rejects(askPersonal(id, {}, signal), /noKey/)
  } finally {
    removeConnection(id)
  }
})
