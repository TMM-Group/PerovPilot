import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractPaper } from '../src/scholar.js'
import { sweepTables, paperStudy } from '../src/scholarCurve.js'
import { plotAxes } from '../src/scholarPDF.js'
import { findSeries, traceColor } from '../src/scholarTracing.js'
import { lifetimeStudy, lifetimeCSV, traceBreaks } from '../src/scholarLifetime.js'
import { fixtures, score } from './scholar-benchmark.mjs'

const plots = fixtures()
for (const [name, fixture] of Object.entries(plots)) {
  test('tracing truth · ' + name, () => {
    const { hits, count, mae, padding, extras } = score(fixture)
    assert.equal(padding, 0, 'do not fill white gaps')
    assert.equal(extras, 0, 'avoid unrelated series')
    assert.ok(hits >= count * 0.97)
    if (count)
      assert.ok(mae < (name === 'Legend and noise' ? 0.4 : name === 'Same color crossing' ? 0.1 : 0.02))
  })
}

const anchors = [
  { x: 0, y: 100 },
  { x: 100, y: 100 },
  { x: 0, y: 0 },
]
test('click tracing stays on the selected hue even on an antialiased crossing', () => {
  const { image, frame } = plots.Crossing
  for (const { points } of findSeries(image, frame)) {
    const seed = { x: points[41].x, y: Math.round(points[41].y) }
    const trace = traceColor(image, seed, [
      { x: 0, y: frame.bottom },
      { x: frame.b, y: frame.bottom },
      { x: 0, y: 0 },
    ])
    assert.equal(trace.length, points.length)
    assert.ok(Math.abs(trace.at(-1).y - points.at(-1).y) < 0.1)
  }
})

test('lifetime table metadata stays separate from J–V and point estimates', () => {
  const tables = sweepTables(
    'time (h),normalized PCE\n0,1\n20,0.87\n时间（分钟） 保持率（%）\n0 100\n60 95\nV J (mA/cm²)\n0 19\n1 11\n1.1 0',
    5,
  )
  assert.deepEqual(
    tables.map((t) => [t.kind, t.xUnit, t.yUnit]),
    [
      ['age', 'h', 'retention-fraction'],
      ['age', 'min', 'retention'],
      [undefined, 'V', 'mA/cm²'],
    ],
  )
  assert.equal(sweepTables('Time (min),PCE (%)\n60,18.5\nTime (s), PCE\n0,20\n2,18', 1).length, 0)
  const paper = extractPaper([
    'Stability study\nReported 95% after 1500 h of MPP tracking.',
    'Fig. 3. (A) Stability after 1000 h of MPP tracking.',
    'Unrelated',
  ])
  assert.deepEqual(paper.documents[0].lifetimePages, [2, 1])
})

test('selectable PDF text accepts a nonzero normalized y origin, rejects mismatched units and log ticks', () => {
  const item = (str, x, y, width = 8, rot = false) => ({
    str,
    width,
    height: 6,
    transform: rot ? [0, 6, -6, 0, x, y] : [6, 0, 0, 6, x, y],
  })
  const items = [item('Time (min)', 110, 100, 40), item('Normalized PCE', 90, 112, 60, true)]
  for (let i = 0; i < 4; i++)
    items.push(item(String(i * 200), 96 + i * 20, 107), item(String((i + 2) / 5), 90, 112 + i * 20))
  const plot = () => plotAxes(items, [0, 0, 500, 500])[0]
  assert.deepEqual(plot().limits, { x0: 0, x1: 600, y0: 0.4, y1: 1 })
  assert.equal(plot().kind, 'age')
  assert.equal(plot().xUnit, 'min')
  assert.equal(plot().yUnit, 'retention-fraction')
  items[1].str = 'PCE (%)'
  assert.equal(plot().yUnit, 'pce')
  items[0].str = 'Voltage (V)'
  assert.equal(plot(), undefined)
  items[0].str = 'Time (s)'
  items.at(-1).str = '10'
  assert.equal(plot(), undefined)
})

const paper = { doi: '10.0000/test' },
  doc = { source: 'experiment.pdf' }
function age(overrides = {}) {
  return lifetimeStudy(paper, doc, {
    method: 'manual',
    page: 2,
    xUnit: 'h',
    yUnit: 'retention-fraction',
    confirmed: false,
    points: [
      { x: 20, y: 1 },
      { x: 60, y: 0.9 },
      { x: 80, y: 0.7 },
    ],
    ...overrides,
  })
}
test('four PCE representations share Analyst timing, scale and source metadata', () => {
  for (const [xUnit, yUnit, sx, sy] of [
    ['s', 'pce', 3600, 20],
    ['min', 'pce-fraction', 60, 0.2],
    ['h', 'retention', 1, 100],
    ['d', 'retention-fraction', 1 / 24, 1],
  ]) {
    const points = age()
      .provenance.points.map(({ x, y }) => ({ x: x * sx, y: y * sy }))
      .reverse()
    const { kind, analysis: a, provenance: p } = age({ xUnit, yUnit, points })
    assert.equal(kind, 'age')
    assert.equal(a.initial, yUnit.startsWith('pce') ? 20 : 100)
    assert.ok(Math.abs(a.retention - 70) < 1e-9)
    assert.ok(Math.abs(a.t80 - 50) < 1e-9)
    assert.ok(Math.abs(a.t90 - 40) < 1e-9)
    assert.deepEqual(p.points, points)
    assert.equal(p.candidate, true)
    assert.equal(p.confirmed, false)
    assert.equal(p.page, 2)
    assert.equal(p.doi, paper.doi)
    assert.match(
      lifetimeCSV(a),
      yUnit.startsWith('pce') ? /^Time \(h\),PCE \(%\)/ : /^Time \(h\),Retention \(%\)/,
    )
  }
  assert.throws(() => age({ xUnit: 'k' }), /unit/)
  assert.throws(
    () =>
      age({
        points: [
          { x: 1, y: 1 },
          { x: 1, y: 0.8 },
        ],
      }),
    /monotonic/,
  )
  assert.throws(
    () =>
      age({
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0.8 },
        ],
      }),
    /positive/,
  )
  assert.equal(
    age({
      points: [
        { x: 0, y: 1 },
        { x: 1000, y: 0.97 },
      ],
    }).analysis.t80,
    null,
  )
})
test('raster gaps and jumps break the plot and invalidate only crossings inside them', () => {
  const points = [
    { x: 0, y: 1 },
    { x: 1, y: 0.89 },
    { x: 23, y: 0.75 },
    { x: 24, y: 0.73 },
  ]
  const pixels = points.map(({ x, y }) => ({ x, y: 100 - 100 * y }))
  const scan = { method: 'image trace', points, calibration: { anchors, pixels } }
  for (const input of [
    scan,
    { ...scan, points: points.toReversed(), calibration: { anchors, pixels: pixels.toReversed() } },
  ]) {
    const a = age(input).analysis
    assert.equal(a.t80, null)
    assert.equal(a.t80Uncertain, true)
    assert.ok(a.t90 > 0 && a.t90 < 1)
    assert.deepEqual(a.gaps, [{ from: 1, to: 23 }])
    assert.equal(a.curve[2].breakBefore, true)
    assert.equal(a.curve.length, 4)
  }
  assert.deepEqual(traceBreaks({ ...scan, method: 'PDF vector' }), [])
  assert.deepEqual(traceBreaks({ ...scan, method: 'manual' }), [])
  assert.deepEqual(
    traceBreaks({
      method: 'color',
      calibration: {
        anchors,
        pixels: [
          { x: 1, y: 10 },
          { x: 2, y: 62 },
        ],
      },
    }),
    [1],
  )
})

test('no J–V metrics from a missing open circuit crossing, even if the scan is otherwise valid', () => {
  const points = [
    { x: 0, y: 20 },
    { x: 0.8, y: 17 },
    { x: 0.9, y: 6 },
    { x: 1.2, y: -6 },
  ]
  const scan = {
    method: 'image trace',
    points,
    xUnit: 'V',
    yUnit: 'mA/cm²',
    calibration: {
      anchors,
      pixels: [
        { x: 0, y: 10 },
        { x: 2, y: 10 },
        { x: 3, y: 18 },
        { x: 45, y: 26 },
      ],
    },
  }
  assert.throws(() => paperStudy(paper, doc, scan, 100), /gap/)
  assert.equal(paperStudy(paper, doc, { ...scan, method: 'manual' }, 100).metrics.voc, 1.05)
})
