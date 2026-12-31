import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasStats, parseFilter, needsAtlas, modelInput, rankDocs } from '../src/retrieval.js'
import { guide, docMatches } from '../src/knowledge.js'
import { route, simulationOptions, respond } from '../src/conversation.js'
import { planLocal } from '../src/pilot.js'
const base = {
  architecture: 'p-i-n',
  composition: 'MAPbI3',
  intensity: 100,
  spectra: 'AM 1.5',
  module: false,
  doi: '10.1000/test',
  year: 2021,
  dataset: 'PDP v1.0.1',
}
const rows = [
  { pce: 18 },
  { pce: 20 },
  { pce: 29, spectra: 'Indoor light' },
  { pce: 24, architecture: 'n-i-p' },
  { pce: null },
  { pce: 22, module: true },
].map((x, i) => ({ ...base, ...x, id: 'PDP-' + i }))

test('Atlas numbers keep illumination, architecture, missingness and certification distinct', () => {
  const f = parseFilter('Atlas MAPbI₃ p-i-n 2021 年 PCE 中位数')
  const a = atlasStats(rows, f)
  assert.match(a.answer, /3 条记录，?\s*有效 PCE 2/)
  assert.match(a.answer, /中位数 19%/)
  assert.equal(a.links[0].label, 'PDP-1 · 10.1000/test')
  assert.equal(a.table.summary[0].count, 3)
  assert.equal(a.table.summary[0].valid, 2)
  assert.equal(a.table.summary[0].mid, '19%')
  assert.equal(a.table.summary[0].id, 'PDP-1')
  assert.equal(atlasStats(rows, parseFilter('PDP-1')).table, undefined)
  const next = parseFilter('那 n-i-p 呢？', f)
  assert.equal(next.year, 2021)
  assert.deepEqual(next.terms, ['mapbi3'])
  assert.match(atlasStats(rows, next).answer, /中位数 24%/)
  assert.match(atlasStats(rows, parseFilter('室内弱光呢？', f)).answer, /29%/)
  assert.match(atlasStats(rows, parseFilter('只看认证器件', f)).answer, /0 条记录/)
  assert.match(atlasStats(rows, parseFilter('PCE ≥ 19%', f)).answer, /中位数 20%/)
  assert.equal(parseFilter('重置筛选', f).year, undefined)
})
test('record lookup and named datasets work without known light classification', () => {
  assert.equal(parseFilter('nomad').mode, 'all')
  assert.equal(parseFilter('PDP-3').id, 'pdp-3')
  assert.equal(parseFilter('它的Voc呢', parseFilter('PDP-3')).id, 'pdp-3')
  assert.match(atlasStats(rows, parseFilter('PDP-2')).answer, /Indoor light/)
  assert.equal(parseFilter('10.1000/test').doi, '10.1000/test')
  assert.equal(needsAtlas('只看认证器件', {}), true)
  assert.equal(needsAtlas('当前我上传的论文中有多少结果', {}), false)
})
test('routing does not turn explanations into simulated results', () => {
  for (const q of [
    '什么是 p-i-n？',
    'How do I select KPOINTS?',
    '为什么 500 nm 时 Jsc 降低？',
    'Atlas 最高效率',
  ])
    assert.equal(route(q, planLocal(q)), 'chat')
  for (const q of ['模拟 n-i-p 电池', 'Simulate a 2T tandem', 'Compare 300 and 500 nm'])
    assert.equal(route(q, planLocal(q)), 'run')
  assert.equal(route('换成 4T 呢？', {}, { simulation: { connection: '2T' } }), 'run')
  assert.equal(simulationOptions('模拟 n-i-p 器件').architecture, 'nip')
  assert.equal(guide('SLME 代表什么？', 'zh').page, 'Atom')
})
test('evidence ordering, deduplication and private exclusions', () => {
  const papers = [
    {
      title: 'paper',
      source: 'PDF',
      evidence: Array(3).fill({ field: 'PCE', value: 12, unit: '%', page: 2 }),
    },
  ]
  const d = docMatches('我上传的论文参数', papers, [], 'zh')
  assert.equal(d[0].text, 'PCE 12 % p.2')
  assert.equal(
    rankDocs('退火', [
      { title: '退火温度', text: '100' },
      { title: '效率', text: '20' },
    ])[0].text,
    '100',
  )
  const history = Array.from({ length: 8 }, (_, i) => ({
    question: String(i),
    answer: 'yes',
    private: i === 7,
  }))
  const body = modelInput('why', 'en', history, d, false)
  assert.equal(body.context.length, 0)
  assert.deepEqual(
    body.history.map((h) => h[0]),
    ['2', '3', '4', '5', '6'],
  )
  assert.equal(modelInput('why', 'en', history, d, true).context.length, 1)
})
test('private attachments and easy questions never contact the public model by default', async () => {
  const old = global.fetch
  let count = 0
  global.fetch = () => {
    count++
    throw Error()
  }
  try {
    const common = {
      lang: 'zh',
      turns: [],
      papers: [{ title: 'private', source: 'PDF', abstract: 'confidential' }],
      studies: [],
      model: 'deepseek',
      signal: new AbortController().signal,
      status: () => {},
    }
    const a = await respond({ ...common, question: '什么是 SLME？' })
    assert.match(a.answer, /吸收谱/)
    const b = await respond({ ...common, question: '分析原因', attached: true, force: true })
    assert.equal(b.private, true)
    assert.match(b.warning, /摘要/)
    assert.equal(count, 0)
  } finally {
    global.fetch = old
  }
})

test('paper follow-ups stay on the originating study and separate stability from preparation', async () => {
  const paper = {
    title: 'Original sample',
    evidence: [
      {
        group: 'p1',
        field: 'Temperature',
        category: 'process',
        operation: 'Annealing',
        value: 110,
        unit: '°C',
        page: 2,
      },
      {
        group: 't1',
        field: 'Temperature',
        category: 'test',
        operation: 'Stability',
        value: 65,
        unit: '°C',
        page: 3,
      },
    ],
  }
  const reply = await respond({
    question: '这篇论文的测试条件呢？',
    lang: 'zh',
    turns: [{ private: true, evidence: [{ title: 'unrelated', text: 'other', private: true }] }],
    studies: [{ kind: 'scholar', records: [paper] }],
    papers: [{ title: 'Other paper' }],
    model: 'auto',
    signal: new AbortController().signal,
    status: () => {},
  })
  assert.equal(reply.private, true)
  assert.match(reply.answer, /65 °C/)
  assert.doesNotMatch(reply.answer, /110 °C|unrelated/)
})
