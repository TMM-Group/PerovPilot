import { test } from 'node:test'
import assert from 'node:assert/strict'
import { respond, route } from '../src/conversation.js'
import { planLocal } from '../src/pilot.js'
import { atlasStats, parseFilter } from '../src/retrieval.js'
import { wantsOnline, researchScope } from '../src/research.js'
import { configure, removeConnection } from '../src/personalModel.js'

const latest = '2026年目前为止最新的报道'
const initial = '比较 Atlas 中 p-i-n 和 n-i-p 的 PCE 中位数'
const prev = { question: initial, answer: 'Atlas · 2020', filter: parseFilter(initial + ' 2020年') }
const url = 'https://example.org/paper'
function ask(question, extra = {}) {
  return respond({
    question,
    model: 'deepseek',
    lang: 'zh',
    turns: [prev],
    papers: [],
    studies: [],
    signal: new AbortController().signal,
    status() {},
    ...extra,
  })
}
function stub(t, reply) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, payload: opts?.body ? JSON.parse(opts.body) : null })
    if (String(url).startsWith('https://www.ebi.ac.uk/')) return Response.json({ resultList: { result: [] } })
    return Response.json(
      reply || {
        answer: 'Native response',
        model: 'deepseek-flash',
        searched: true,
        webSources: [{ url: 'https://example.org/paper', date: '2026-10-25', title: 'Paper' }],
      },
    )
  })
  return calls
}
test('latest reports take priority over inherited Atlas year and p-i-n/n-i-p filters', async (t) => {
  const calls = stub(t)
  const a = await ask(latest)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/answer')
  const body = calls[0].payload
  assert.equal(body.search, true)
  assert.ok(body.question.startsWith(latest))
  assert.equal(a.question, latest)
  assert.match(body.context[0], /p-i-n vs n-i-p · PCE · 2026/)
  assert.equal(a.research.filter.year, 2026)
  assert.equal(a.webProvider, 'DeepSeek')
  assert.equal(a.provider, 'deepseek')
  assert.equal(a.webSources[0].url, url)
  assert.equal(a.table, undefined)
  assert.equal(a.filter, undefined)
  assert.deepEqual(body.history, [[initial, prev.answer]])
  assert.equal(researchScope('那最新的呢？', prev).filter.year, undefined)
  assert.equal(researchScope('最新铁电材料报道', prev).filter, null)
  const b = await ask('那只看 n-i-p 呢？', { turns: [prev, a] })
  assert.equal(b.research.filter.year, 2026)
  assert.deepEqual(b.research.filter.archs, ['n-i-p'])
})
test('provider citation numbers are not indices into the filtered source list', async (t) => {
  stub(t, {
    answer:
      '沿 [110] 方向 [1][2][5]。效率升高 [12]，机理尚不清楚 [15]。A [citation:4]. [2](https://example.org/paper)',
    model: 'deepseek-flash',
    searched: true,
    webSources: [{ url, title: 'Paper' }],
  })
  const a = await ask(latest)
  assert.equal(a.answer, '沿 [110] 方向。效率升高，机理尚不清楚。A. [2](https://example.org/paper)')
  assert.equal(a.webSources[0].url, url)
})
test('search and research intent outrank local paper commands, stale cards and simulations', async (t) => {
  const calls = stub(t)
  for (const q of [
    latest,
    '请搜索最新的叠层电池论文',
    '那目前世界最高认证效率是多少？',
    'What about the latest p-i-n world record?',
    'Find papers on the latest tandem PCE',
    '当前单结钙钛矿效率纪录是多少？',
    '联网搜索 p-i-n 最新论文',
  ]) {
    assert.equal(wantsOnline(q, prev), true, q)
    assert.equal(route(q, planLocal(q), prev), 'chat')
    const a = await ask(q, {
      studies: [{ kind: 'jv', title: 'private measurement', description: 'private parameter' }],
    })
    assert.equal(a.webProvider, 'DeepSeek')
    assert.ok(!JSON.stringify(calls.at(-1)).includes('private parameter'))
  }
  for (const q of [
    '只看 2020 年呢？',
    '在 Atlas 查询 2026 年最高效率',
    '只查本地文献中的最新记录',
    '我上传的论文最新测试条件',
    'What is short-circuit current?',
    '不要联网，只用本地知识',
    'Search my library for recent papers',
    '模拟 p-i-n 器件',
  ])
    assert.equal(wantsOnline(q, prev), false, q)
  for (const q of [
    '离子迁移会导致 Voc 下降吗？',
    'How does ion migration affect Voc?',
    'Why do p-i-n devices degrade?',
    '柔性器件在实际弯折中电极老化的微观驱动力有哪些？',
  ]) {
    const a = await ask(q)
    assert.equal(a.webProvider, 'DeepSeek', q)
    assert.equal(calls.at(-1).payload.search, true)
  }
})
test('offline or private work stays local, easy definitions stay local and search history excludes private turns', async (t) => {
  const calls = stub(t)
  await ask('什么是 SLME？')
  await ask(latest, { model: '' })
  await ask('不要联网，请分析界面复合机制')
  await ask('我上传的论文最新测试条件', { attached: true })
  await ask('这篇论文中最新的报道是什么？', {
    turns: [{ private: true, question: 'confidential', answer: 'private' }],
  })
  assert.equal(calls.length, 0)
  await ask(latest, {
    share: true,
    turns: [{ private: true, question: 'secret', answer: 'private' }, prev],
    papers: [{ title: 'private', source: 'PDF', abstract: 'secret detail' }],
  })
  assert.equal(calls.length, 1)
  assert.ok(!JSON.stringify(calls[0]).includes('secret'))
})
test('no search badge or fabricated latest figures without provider metadata', async (t) => {
  const calls = stub(t, { answer: 'Pretend latest record 99%', model: 'deepseek-flash' })
  const a = await ask(latest)
  assert.equal(a.webProvider, undefined)
  assert.doesNotMatch(a.answer, /99%/)
  assert.match(a.answer, /核验/)
  assert.equal(calls.filter((c) => c.url === '/api/answer').length, 1)
})
test('missing data are distinct from zero-valued results and private dataset requests', async (t) => {
  const calls = stub(t)
  const f = parseFilter('2026年 p-i-n PCE')
  const row = {
    id: 'A',
    architecture: 'p-i-n',
    year: 2026,
    spectra: 'AM 1.5',
    intensity: 100,
    module: false,
    pce: 0,
  }
  assert.equal(atlasStats([row], f).valid, 1)
  assert.equal(atlasStats([{ ...row, pce: null }], f).valid, 0)
  assert.equal(atlasStats([{ ...row, pce: null }], f).matched, 1)
  assert.equal(atlasStats([], f).matched, 0)
  const a = await ask('只查 Atlas 中 2026 年器件记录')
  assert.ok(!a.provider)
  assert.equal(calls.filter((c) => c.url === '/api/answer').length, 0)
  const b = await ask('只看 2026 年呢？')
  assert.equal(b.webProvider, 'DeepSeek')
  assert.match(b.warning, /Atlas/)
})
test('direct personal DeepSeek allows native search without sending the hosted visitor ID', async (t) => {
  const key = 'dummy-only-for-this-test'
  configure('personal-deepseek', key, 'deepseek-flash')
  const calls = stub(t, {
    choices: [
      {
        message: {
          content: 'Current example',
          server_tool_calls: [
            {
              calls: [
                { status: 'completed', type: 'deepseek_web_search', sources: [{ title: 'Example', url }] },
              ],
            },
          ],
        },
      },
    ],
  })
  try {
    const a = await ask(latest, { model: 'personal-deepseek' })
    assert.deepEqual(calls[0].payload.tools, [{ type: 'deepseek_web_search' }])
    assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions')
    assert.ok(!JSON.stringify(calls[0]).includes(key))
    assert.equal(a.webSources[0].url, url)
  } finally {
    removeConnection('personal-deepseek')
  }
})
