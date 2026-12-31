import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { extractPaper } from '../src/scholar.js'

const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { Context } = await vite.ssrLoadModule('/src/util.js')
const { CurveReview } = await vite.ssrLoadModule('/src/ScholarCurve.jsx')
const { Papers, default: Scholar } = await vite.ssrLoadModule('/src/Scholar.jsx')

function render(component, props, lang = 'en') {
  const value = { lang, t: (en, zh) => (lang === 'zh' ? zh : en), query: '', papers: [], api: {} }
  return renderToStaticMarkup(createElement(Context.Provider, { value }, createElement(component, props)))
}

function review(extra = {}) {
  const scan = {
    method: 'image trace',
    page: 2,
    xUnit: 'V',
    yUnit: 'mA/cm²',
    confirmed: false,
    points: [
      { x: 0, y: 20 },
      { x: 0.9, y: 18 },
      { x: 1.1, y: 0 },
    ],
    ...extra,
  }
  return render(CurveReview, { doc: { source: 'example.pdf' }, paper: {}, scan, verify: () => {} })
}

test('automatically detected valid traces can be exported and sent without marking them reviewed', () => {
  const html = review()
  assert.match(html, /Checked against the source \(optional\)/)
  assert.match(html, /Extracted J–V/)
  assert.match(html, /Open in Analyst/)
  assert.equal(html.match(/<button/g).length, 3)
  assert.doesNotMatch(html, /disabled|checked=""/)
})

test('missing area prevents conversion and transfer, while raw I–V data remains visible and exportable', () => {
  const html = review({ yUnit: 'mA' })
  assert.match(html, /I–V needs a positive active area/)
  assert.match(html, /I \(mA\) vs V \(V\)/)
  assert.doesNotMatch(html, /sch-metrics/)
  const actions = html.match(/<button[^>]*>/g)
  assert.deepEqual(
    actions.map((s) => s.includes('disabled')),
    [true, true, false],
  )
})

test('a missing crossing only disables transfer, preserving both exports', () => {
  const html = review({
    points: [
      { x: 0, y: 20 },
      { x: 0.2, y: 19 },
      { x: 0.4, y: 18 },
    ],
  })
  assert.match(html, /single nonzero Voc/)
  assert.doesNotMatch(html, /sch-metrics/)
  assert.deepEqual(
    html.match(/<button[^>]*>/g).map((s) => s.includes('disabled')),
    [true, false, false],
  )
})

test('fabrication diagrams follow reported operations and the import hint uses public file types', () => {
  const paper = extractPaper([
    'Synthetic cell\nPrecursor solution was stirred for 5 min.',
    'Films were spin-coated at 2000 rpm for 25 s.',
  ])
  const html = render(Papers, { items: [paper] }, 'zh')
  assert.match(html, /烧杯示意图/)
  assert.match(html, /旋涂仪示意图/)
  assert.match(html, /2000 rpm/)
  assert.match(html, /第 2 页/)
  assert.doesNotMatch(html, /加热台示意图/)
  for (const lang of ['en', 'zh']) assert.doesNotMatch(render(Scholar, {}, lang), /ShanHai JSON|山海 JSON/)
})
