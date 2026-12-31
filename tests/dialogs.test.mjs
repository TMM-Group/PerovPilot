import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  appendTurn,
  dialogTitle,
  listRecent,
  recentMatch,
  displayTitle,
  shortTitle,
  messageAgent,
  studyAgent,
  saveChat,
  getChats,
  dropChat,
} from '../src/dialogs.js'
import { configure, connection, askPersonal, removeConnection } from '../src/personalModel.js'
import { parseFilter } from '../src/retrieval.js'
import { docMatches } from '../src/knowledge.js'

test('recent history prefixes each module and preserves standalone research', () => {
  const history = ['jv', 'ml', 'scholar', 'atom', 'sweep', 'jvfit', 'tandem', 'plan'].map((kind, i) => ({
    kind,
    title: kind,
    time: '2026-12-31T0' + i,
  }))
  assert.deepEqual(history.map(studyAgent), [
    'Analyst',
    'Analyst',
    'Scholar',
    'Atom',
    'Device',
    'Device',
    'Device',
    'Pilot',
  ])
  const chats = appendTurn(
    [],
    history[2].time,
    { question: 'What is SLME?', evidence: [{ page: 'Atom' }] },
    'en',
    '2027',
    history[2],
  )
  const recent = listRecent(chats, [...history, { ...history[0], thread: chats[0].id }])
  assert.equal(recent.length, 8)
  assert.equal(recent[0].title, 'scholar')
  assert.equal(recent[0].agent, 'Scholar')
  assert.equal(chats[0].turns[0].agent, 'Atom')
  assert.equal(messageAgent({ source: 'deepseek-flash' }), 'Pilot')
  assert.equal(messageAgent({ source: 'Atlas · 2026-12-30' }), 'Analyst')
})
test('titles reflect the first substantive question, stay short and respect a manual rename', () => {
  const question = '请比较 Atlas 中 p-i-n 和 n-i-p 的 PCE 中位数？'
  const a = { question, filter: parseFilter(question) }
  let chats = appendTurn([], 'a', { question: '你好' }, 'zh')
  chats = appendTurn(chats, 'a', a, 'zh')
  assert.equal(chats[0].title, '正倒置 PCE 对比')
  assert.equal(chats[0].agent, 'Pilot')
  assert.equal(chats[0].turns.at(-1).agent, 'Analyst')
  chats = appendTurn(chats, 'b', { question: '什么是 SLME？', evidence: [{ page: 'Atom' }] }, 'zh')
  assert.match(chats[0].title, /SLME/)
  assert.equal(chats[0].agent, 'Pilot')
  assert.equal(chats[0].turns.at(-1).agent, 'Atom')
  chats = appendTurn(chats, 'a', { question: '为什么？' }, 'zh')
  assert.equal(chats[0].title, '正倒置 PCE 对比')
  assert.equal(chats[1].turns.length, 1)
  assert.equal(chats[0].turns.length, 3)
  const own = appendTurn(
    [{ id: 'c', title: '自定义', agent: 'Pilot', manual: true, turns: [{ question: '你好' }] }],
    'c',
    a,
    'zh',
  )
  assert.equal(own[0].title, '自定义')
  assert.equal(dialogTitle({ simulation: { connection: '2T' } }, 'zh'), '2T 叠层器件仿真')
  assert.equal(shortTitle('Can you tell me about charge transport?'), 'charge transport')
  assert.ok(shortTitle('材料'.repeat(30)).length <= 20)
  for (let i = 0; i < 103; i++) chats = appendTurn(chats, 'a', { question: String(i) }, 'en')
  assert.equal(chats[0].turns.length, 100)
  assert.equal(chats[0].turns[0].question, '3')
  assert.equal(chats[0].title, '正倒置 PCE 对比')
})
test('legacy chat migration and restricted storage fallback keep chats distinct', async () => {
  const db = new Map([
    ['pp:turns', JSON.stringify([{ question: 'First', answer: 'answer', source: 'Atom' }])],
  ])
  globalThis.localStorage = { getItem: (k) => db.get(k) ?? null, setItem: (k, v) => db.set(k, v) }
  try {
    const data = await getChats('en')
    assert.equal(data[0].id, 'legacy')
    assert.equal(data[0].agent, 'Pilot')
    assert.equal(data[0].turns[0].agent, 'Atom')
    assert.equal(await saveChat(data[0]), true)
    const next = appendTurn(data, 'b', { question: 'Next' }, 'en')
    await saveChat(next[0])
    assert.equal((await getChats('en')).length, 2)
    await dropChat('legacy')
    assert.deepEqual(
      (await getChats('en')).map((c) => c.id),
      ['b'],
    )
    await dropChat()
    assert.equal((await getChats('en')).length, 0)
  } finally {
    delete globalThis.localStorage
  }
})
test('paper retrieval uses the active import first and retains sample labels', () => {
  const rows = [
    {
      title: 'latest',
      evidence: [{ group: 'g', field: 'PCE', value: 23, unit: '%', sample: 'modified', page: 2 }],
    },
    { title: 'older' },
  ]
  const match = docMatches('我上传的论文有哪些参数', rows, [], 'zh')[0]
  assert.equal(match.title, 'latest')
  assert.match(match.text, /modified .*PCE 23%/)
  assert.equal(match.private, true)
})
test('personal mode restricts credentials to the selected host and blocks echoed credentials', async () => {
  const key = 'test-credential-only',
    signal = new AbortController().signal,
    original = globalThis.fetch
  assert.throws(() => configure('custom', key, 'test'), /provider/)
  assert.throws(() => configure('personal-kimi', 'short', 'test'), /key/)
  assert.throws(() => configure('personal-deepseek', key, key), /model/)
  try {
    for (const [id, url] of [
      ['personal-kimi', 'https://api.moonshot.cn/v1/chat/completions'],
      ['personal-deepseek', 'https://api.deepseek.com/chat/completions'],
    ]) {
      configure(id, key, 'test-model')
      assert.equal(connection(id), 'test-model')
      let echo = false
      globalThis.fetch = async (host, req) => {
        assert.equal(host, url)
        assert.equal(req.headers.Authorization, 'Bearer ' + key)
        assert.equal(req.redirect, 'error')
        assert.equal(req.credentials, 'omit')
        assert.equal(req.referrerPolicy, 'no-referrer')
        assert.ok(!req.body.includes(key))
        assert.equal(JSON.parse(req.body).model, 'test-model')
        return Response.json({ choices: [{ message: { content: echo ? key : 'sample' } }] })
      }
      assert.equal((await askPersonal(id, { question: 'test' }, signal)).answer, 'sample')
      echo = true
      await assert.rejects(askPersonal(id, {}, signal), /reply/)
      globalThis.fetch = async () => new Response('', { status: 401 })
      await assert.rejects(askPersonal(id, {}, signal), /key/)
      removeConnection(id)
      await assert.rejects(askPersonal(id, {}, signal), /noKey/)
    }
  } finally {
    globalThis.fetch = original
  }
})

test('a web follow-up is visible and searchable without changing the originating agent', () => {
  let c = appendTurn([], 'id', { question: '什么是 SLME？', source: 'Atom' }, 'zh')
  const q = '最高报道的单结钙钛矿太阳能电池效率'
  c = appendTurn(
    c,
    'id',
    {
      question: q,
      answer: '实测效率',
      agent: 'Scholar',
      provider: 'auto',
      webProvider: 'DeepSeek',
      webSources: [{ title: 'Solar cell efficiency tables', url: 'https://example.org' }],
    },
    'zh',
  )
  c = appendTurn(c, 'id', { question: '接下来呢', source: 'Device' }, 'zh')
  const [r] = listRecent(c, [])
  assert.equal(r.agent, 'Pilot')
  assert.equal(r.title, 'SLME 效率预测')
  assert.equal(recentMatch(r, '', 'zh').preview, q)
  assert.equal(recentMatch(r, '', 'zh').engine, 'DeepSeek')
  for (const word of ['联网', 'deepseek', '单结', '最高报道', '实测效率', 'efficiency tables', '文献助手'])
    assert.equal(recentMatch(r, word, 'zh').index, 1)
  assert.equal(recentMatch(r, '接下来', 'zh').index, 2)
  assert.equal(recentMatch(r, 'not-present', 'zh'), null)
  assert.equal(listRecent([{ ...r, owner: undefined, agent: 'Atom' }], [])[0].agent, 'Pilot')
  assert.equal(displayTitle({ study: true, title: 'Thickness study', manual: true }, 'zh'), 'Thickness study')
  assert.equal(studyAgent({ kind: 'age' }), 'Analyst')
  assert.equal(studyAgent({ kind: 'eqe' }), 'Analyst')
})
