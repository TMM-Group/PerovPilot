import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findSeries, linearScale, rasterPanels } from '../src/scholarRaster.js'
import { digitize, calibration, analyzeSweep } from '../src/scholarCurve.js'

function page() {
  const width = 450,
    height = 230
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  function dot(x, y, c = [0, 0, 0]) {
    data.set([...c, 255], 4 * (y * width + x))
  }
  function frame(x) {
    for (let i = 0; i <= 180; i++) {
      dot(x + i, 35)
      dot(x + i, 170)
    }
    for (let j = 35; j <= 170; j++) {
      dot(x, j)
      dot(x + 180, j)
    }
  }
  return { width, height, data, dot, frame }
}

test('bitmap panels require four connected sides and do not assume a scale', () => {
  const p = page()
  assert.equal(rasterPanels(p).length, 0)
  p.frame(40)
  p.frame(245)
  for (let i = 0; i < 450; i++) p.dot(i, 5)
  const panels = rasterPanels(p)
  assert.deepEqual(
    panels.map((t) => t.frame),
    [40, 245].map((x) => ({ x, b: x + 180, top: 35, bottom: 170 })),
  )
  assert.ok(panels.every((t) => !t.anchors && !t.limits))
})
test('scale needs four consistent ticks, tolerates one outlier out of six, rejects log axes', () => {
  const rows = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v, i) => ({ p: 50 * i, v }))
  rows[2].v = 4
  assert.deepEqual(linearScale(rows), [rows[0], rows.at(-1)])
  assert.equal(linearScale(rows.slice(3)), undefined)
  assert.equal(linearScale(rows.map((row, i) => ({ ...row, v: 10 ** i }))), undefined)
  assert.equal(linearScale(Array(500).fill(rows[0])), undefined)
})
test('trace separate colors from the same panel without filling white gaps or following legends', () => {
  const p = page()
  p.frame(40)
  for (let i = 0; i <= 180; i++) {
    const y = Math.round(50 + 120 * (i / 180) ** 4)
    if (i !== 72) p.dot(40 + i, y, [200, 12, 20])
    if (i < 135) p.dot(40 + i, 110, [0, 92, 172])
    if (i < 28) p.dot(40 + i, 135, [240, 10, 10])
    p.dot(250 + i, 98, [90, 220, 45])
  }
  const [{ frame }] = rasterPanels(p)
  const traces = findSeries(p, frame)
  assert.equal(traces.length, 2)
  assert.deepEqual(
    traces.map((r) => r.points.length),
    [180, 135],
  )
  const pixels = traces[0].points
  assert.ok(!pixels.some((q) => q.x === 112))
  const axis = calibration(
    [
      { x: 40, y: 170 },
      { x: 220, y: 170 },
      { x: 40, y: 35 },
    ],
    { x0: 0, x1: 1.2, y0: 0, y1: 27 },
  )
  const result = analyzeSweep({ points: digitize(pixels, axis, true), xUnit: 'V', yUnit: 'mA/cm²' }, 100)
  assert.ok(Math.abs(result.metrics.voc - 1.2) < 1e-6)
  assert.equal(result.metrics.jsc, 24)
})
test('monochrome axes and short labels alone are not a color trace', () => {
  const p = page()
  p.frame(40)
  for (let i = 0; i < 36; i++) p.dot(80 + i, 100, [250, 73, 80])
  assert.equal(findSeries(p, rasterPanels(p)[0].frame).length, 0)
})
