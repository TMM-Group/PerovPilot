import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFilter } from '../src/retrieval.js'
import { searchPapers } from '../src/paperSearch.js'

const response = (...result) => ({ ok: true, json: async () => ({ resultList: { result } }) })
const paper = (arch, i) => ({
  title: `Performance of ${arch} perovskite solar cells ${i}`,
  doi: `10.1234/${arch}.${i}`,
  firstPublicationDate: '2026-01-02',
  abstractText:
    'The layer was optimized. '.repeat(30) +
    `The ${arch} device with Sn&lt;sub&gt;2&lt;/sub&gt; achieved a <b>PCE</b> of 25.43&nbsp;%. ` +
    'The devices retained 94% of initial efficiency after 500 h.',
})
const question = '查一下 2026 年 p-i-n 和 n-i-p 钙钛矿电池效率，私人备注 XYZ-secret'
const filter = parseFilter(question)

test('two fixed public queries yield balanced excerpts and never send arbitrary input', async (t) => {
  const mock = t.mock.method(global, 'fetch', async (input, init) => {
    const url = new URL(input)
    const query = url.searchParams.get('query')
    const arch = query.includes('p-i-n') ? 'p-i-n' : 'n-i-p'
    const records = [1, 1, 2, 3, 4].map((i) => paper(arch, i))
    return response(...records)
  })
  const results = await searchPapers({
    question,
    filter: { ...filter, terms: ['secret-token'], archs: [...filter.archs, 'private-entry'] },
    lang: 'zh',
  })
  assert.equal(mock.mock.callCount(), 2)
  for (const {
    arguments: [input, init],
  } of mock.mock.calls) {
    const url = new URL(input)
    assert.equal(url.origin + url.pathname, 'https://www.ebi.ac.uk/europepmc/webservices/rest/search')
    assert.equal(url.searchParams.get('resultType'), 'core')
    assert.equal(url.searchParams.get('sort'), 'FIRST_PDATE_D desc')
    assert.match(url.searchParams.get('query'), /FIRST_PDATE:\[2026-01-01 TO 2026-12-31\]/)
    assert.doesNotMatch(decodeURIComponent(url.href), /secret|private|备注/)
    assert.equal(init.body, undefined)
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
  }
  assert.equal(new Set(results.map((x) => x.url)).size, 4)
  assert.equal(results.filter((x) => x.title.includes('p-i-n')).length, 2)
  assert.equal(results.filter((x) => x.title.includes('n-i-p')).length, 2)
  for (const { title, date, url, page, text } of results) {
    assert.ok(title && text.length <= 450)
    assert.match(text, /Sn2 achieved a PCE of 25.43 %/)
    assert.doesNotMatch(text, /[<>]|&nbsp;/)
    assert.equal(date, '2026-01-02')
    assert.equal(page, 'Scholar')
    assert.match(url, /^https:\/\/doi\.org\/10\.1234\//)
  }
})

test('unrelated questions and exact private identifiers do not initiate a request', async (t) => {
  const mock = t.mock.method(global, 'fetch', () => response())
  for (const question of [
    '查一下2026年汽车的效率',
    'latest CPU speed',
    'How do I change my PIN?',
    'perovskite LEDs',
  ]) {
    assert.deepEqual(await searchPapers({ question, filter }), [])
  }
  assert.deepEqual(await searchPapers({ question, filter: { ...filter, doi: '10.1010/private' } }), [])
  assert.equal(mock.mock.callCount(), 0)
})

test('one failed branch does not hide the other, unsafe links and mismatched results are skipped', async (t) => {
  const good = { ...paper('n-i-p', 1), doi: 'javascript:alert(1)', id: '1234', source: 'MED' }
  t.mock.method(global, 'fetch', async (url) => {
    if (String(url).includes('p-i-n')) throw Error('offline')
    return response(
      null,
      paper('p-i-n', 1),
      { ...good, id: '../bad' },
      { ...good, firstPublicationDate: '2025-12-31' },
      { ...good, firstPublicationDate: '2026-02-31' },
      { ...good, abstractText: '' },
      good,
    )
  })
  const hits = await searchPapers({ question, filter })
  assert.deepEqual(
    hits.map((x) => x.url),
    ['https://europepmc.org/article/MED/1234'],
  )
})

test('only allowlisted materials and metric synonyms are added to a PV search', async (t) => {
  const mock = t.mock.method(global, 'fetch', () => response())
  const question = '最近钙钛矿太阳能电池 SnO₂ 开路电压的研究'
  await searchPapers({ question, filter: parseFilter(question) })
  const query = new URL(mock.mock.calls[0].arguments[0]).searchParams.get('query')
  assert.match(query, /sno2/i)
  assert.match(query, /open.circuit voltage/i)
})

test('service errors degrade to no hits while caller cancellation propagates', async (t) => {
  const mock = t.mock.method(global, 'fetch', async () => ({ ok: false, status: 503 }))
  assert.deepEqual(await searchPapers({ question, filter }), [])
  const controller = new AbortController()
  mock.mock.mockImplementation(async (url, { signal }) => {
    controller.abort()
    signal.throwIfAborted()
  })
  await assert.rejects(searchPapers({ question, filter, signal: controller.signal }), { name: 'AbortError' })
})

test('a mixed architecture abstract keeps its numerical qualifiers and the explicit architecture', async (t) => {
  const statement = 'For n-i-p cells the PCE was 25.4%, while p-i-n cells reached 26.5% (25.9% certified).'
  t.mock.method(global, 'fetch', () =>
    response({
      ...paper('n-i-p', 1),
      title: 'Interfaces in perovskite solar cells',
      abstractText: 'Typical cells have PCE above 20%. ' + statement,
    }),
  )
  const hits = await searchPapers({ question, filter })
  assert.equal(hits.length, 1)
  assert.equal(hits[0].text, statement)
})
