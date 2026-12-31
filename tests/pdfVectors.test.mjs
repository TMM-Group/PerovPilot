import test from 'node:test'
import assert from 'node:assert/strict'
import { collectStrokes, storeStrokes, vectorSeries } from '../src/pdfVectors.js'
const ops = {
  save: 1,
  restore: 2,
  transform: 3,
  paintFormXObjectBegin: 4,
  paintFormXObjectEnd: 5,
  beginGroup: 6,
  endGroup: 7,
  setGState: 8,
  setStrokeRGBColor: 9,
  setStrokeTransparent: 10,
  setStrokeColorN: 11,
  constructPath: 12,
  stroke: 13,
}
const viewport = [2, 0, 0, -2, 0, 200]
const stream = (a) => ({ fnArray: a.map((t) => t[0]), argsArray: a.map((t) => t.slice(1)) })
const curve = [0, 0, 90, 1, 12, 89, 1, 24, 85, 1, 36, 82, 1, 48, 80]
const ink = [
  [9, '#c81111'],
  [12, 13, [curve]],
]
const render = (color = [200, 17, 17, 255]) => ({
  getContext: () => ({ getImageData: () => ({ data: color }) }),
})
const rect = { x: 0, b: 100, top: 0, bottom: 100 }
test('Vector paths follow the rotated or translated page and nested form stack', () => {
  const paths = collectStrokes(
    stream([[4, [1, 0, 0, 1, 3, 6]], [1], [3, 2, 0, 0, 1, 0, 0], ...ink, [2], [5], ...ink]),
    viewport,
    ops,
  )
  assert.equal(paths.length, 2)
  assert.deepEqual(paths[0].points.at(-1), { x: 198, y: 28 })
  assert.deepEqual(paths[1].points[0], { x: 0, y: 20 })
  assert.equal(paths[0].ink, '#c81111')
})
test('Clipping, horizontal grid lines, loops, markers, invisible or unmatched ink are not series', () => {
  const canvas = render()
  storeStrokes(
    canvas,
    stream([
      ...ink,
      [12, 13, [[...curve, 4]]],
      [12, 13, [[...curve, 1, 8, 78]]],
      [12, 13, [[0, 0, 42, 1, 10, 42, 1, 20, 42, 1, 30, 42, 1, 45, 42]]],
      [8, [['CA', 0]]],
      ...ink,
    ]),
    viewport,
    ops,
  )
  assert.equal(vectorSeries(canvas, rect).length, 1)
  assert.equal(vectorSeries(canvas, { ...rect, b: 2000 }).length, 0)
  const blank = render([255, 255, 255, 255])
  storeStrokes(blank, stream(ink), viewport, ops)
  assert.equal(vectorSeries(blank, rect).length, 0)
})
test('Curves use rendered geometry and reverse sweeps are sorted for calibration', () => {
  const canvas = render()
  storeStrokes(
    canvas,
    stream([
      [9, '#c81111'],
      [12, 13, [[0, 48, 56, 2, 30, 87, 10, 87, 0, 80]]],
    ]),
    viewport,
    ops,
  )
  const [{ points, curved }] = vectorSeries(canvas, rect)
  assert.equal(curved, true)
  assert.deepEqual(points[0], { x: 0, y: 40 })
  assert.deepEqual(points.at(-1), { x: 96, y: 88 })
  assert.ok(points.length > 6)
})
