import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRIS, extractPaper, mergePapers, findPapers, crossref } from '../src/scholar.js'

const ris = `TY  - JOUR
TI  - A study of MAPbI₃
AU  - López, Jane
AU  - Tang, Gang
DO  - https://doi.org/10.1234/ABC(1).
PY  - 2025/01/31
JO  - PV Journal
AB  - The measured PCE was 24.8%.
   The devices were stable.
ER  -

TY  - JOUR
T1  - 有机添加剂筛选
Y1  - 2024
JF  - 光伏
A1  - 张三
ER  -`

test('RIS preserves multiline metadata, DOI, authors, multilingual labels', () => {
  const [r, s] = parseRIS('\ufeff' + ris.replaceAll('\n', '\r\n'))
  assert.equal(r.title, 'A study of MAPbI₃')
  assert.equal(r.year, '2025')
  assert.deepEqual(r.authors, ['López, Jane', 'Tang, Gang'])
  assert.equal(r.doi, '10.1234/abc(1)')
  assert.match(r.abstract, /devices were stable/)
  assert.equal(s.title, '有机添加剂筛选')
  assert.equal(s.year, '2024')
  assert.equal(s.doi, '')
  assert.throws(() => parseRIS('Hello'))
})
test('paper candidates are unit-aware and retain their page context', () => {
  const p = extractPaper(
    [
      'Organic additives in metal halide perovskites\nDOI: 10.1234/ABC(1).\nAbstract: This solar cell achieved a power conversion efficiency of 25.1%.\nIntroduction',
      'V OC = 1140 mV, JSC = 240 A/m², FF of 82%. T₈₀ exceeded 1,000 h.',
    ],
    'sample.pdf',
  )
  assert.equal(p.doi, '10.1234/abc(1)')
  assert.equal(p.title, 'Organic additives in metal halide perovskites')
  assert.deepEqual(
    p.evidence.map((e) => [e.field, +e.value.toFixed(4), e.unit, e.page]),
    [
      ['PCE', 25.1, '%', 1],
      ['Voc', 1.14, 'V', 2],
      ['Jsc', 24, 'mA/cm²', 2],
      ['FF', 82, '%', 2],
      ['T80', 1000, 'h', 2],
    ],
  )
  assert.ok(p.evidence.every((e) => e.snippet && e.candidate))
})
test('Chinese text, reversed attribute order, no unitless or unrelated percentages', () => {
  const p = extractPaper(
    [
      '薄膜钙钛矿太阳能电池实验\n光电转换效率达到23.5％，开路电压为1.11 V，短路电流密度为25.2 mA cm⁻²，填充因子81.2%。T80 为 5 天。',
      'A 24.9% PCE. FF increased. Test humidity was 80%. Voc 1.13.',
    ],
    'test.pdf',
  )
  assert.deepEqual(
    p.evidence.map((e) => e.value),
    [23.5, 1.11, 25.2, 81.2, 120, 24.9],
  )
  assert.throws(() => extractPaper(['  '], 'scan.pdf'))
})
test('merge enriches exact DOI, preserves distinct DOIs, immutable original and normalized search', () => {
  const data = parseRIS(ris)
  const p = extractPaper(['A study of MAPbI3\nhttps://doi.org/10.1234/Abc(1)\nVoc=1.12 V'], 'test.pdf')
  const n = data[0].evidence.length
  const merged = mergePapers(data, [p, p, { ...data[0], doi: '10.1234/abc(2)' }])
  assert.equal(merged.length, 3)
  assert.equal(data[0].evidence.length, n)
  assert.equal(merged[0].evidence.length, n + 1)
  assert.equal(findPapers(merged, 'lopez MAPbi3 2025').length, 2)
  assert.equal(findPapers(merged, '添加剂').length, 1)
  assert.equal(findPapers(merged, '10.1234/abc(2)').length, 1)
})
test('crossref parses public records, normalizes JATS and handles errors without fallback', async (t) => {
  const get = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).searchParams.get('query.bibliographic'), 'perovskite & ML')
    return {
      ok: true,
      json: async () => ({
        message: {
          items: [
            {
              title: ['A <i>new</i> study'],
              DOI: '10.1234/AAA',
              author: [{ given: 'Jane', family: 'Doe' }],
              issued: { 'date-parts': [[2025, 1, 1]] },
              'container-title': ['Test'],
              abstract: '<jats:p>A &amp; B</jats:p>',
            },
          ],
        },
      }),
    }
  })
  const [record] = await crossref('perovskite & ML')
  assert.equal(record.doi, '10.1234/aaa')
  assert.equal(record.title, 'A new study')
  assert.equal(record.abstract, 'A & B')
  assert.deepEqual(record.authors, ['Jane Doe'])
  assert.equal(record.year, '2025')
  get.mock.mockImplementation(async () => ({ ok: false, status: 429 }))
  await assert.rejects(crossref('perovskite'), /429/)
  get.mock.mockImplementation(async () => {
    throw new TypeError('Failed to fetch')
  })
  await assert.rejects(crossref('perovskite'), /Crossref/)
  await assert.rejects(crossref(' '))
})
