import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeTrace, integratedEQE } from '../src/analyst.js'
import { atlasSeriesCSV } from '../src/atlasCurves.js'

test('EQE import reads reordered columns and uses explicit units over selected defaults', () => {
  const x = analyzeTrace('id,EQE (%),Wavelength (nm)\na,75,800\nb,85,550\nc,70,300', 'eqe', 'eqe-fraction')
  const y = analyzeTrace('300 .70\n550 .85\n800 .75', 'eqe', 'eqe-fraction')
  assert.equal(x.count, 3)
  assert.deepEqual(x.peak, { v: 550, j: 85 })
  assert.deepEqual(x.curve, y.curve)
  assert.equal(x.jsc, y.jsc)
  assert.ok(x.jsc > 15 && x.jsc < 25)
  assert.equal(analyzeTrace('波长,外量子效率\n120,95\n220,50', 'eqe').jsc, null)
})
test('EQE integration is limited to overlap and splits at intermediate spectral and measured knots', () => {
  // Unit irradiance from 300–600 nm. A triangular EQE peaked at 400 nm with a
  // 200 nm base has area 100 nm and its first moment is 40000 nm².
  const q = integratedEQE(
    [
      { v: 300, j: 0 },
      { v: 400, j: 100 },
      { v: 500, j: 0 },
    ],
    [
      [300, 1],
      [355, 1],
      [435, 1],
      [600, 1],
    ],
  )
  assert.equal(q.first, 300)
  assert.equal(q.last, 500)
  assert.ok(Math.abs(q.jsc - 40000 / 1239.8419843320026 / 10) < 1e-10)
})
test('T80 and T90 use the first loss, elapsed from initial sample without extrapolating', () => {
  const v = analyzeTrace('Time (min);PCE (%)\n120;20\n240;15\n360;22', 'age')
  assert.equal(v.start, 2)
  assert.equal(v.end, 6)
  assert.equal(v.t90, 0.8)
  assert.equal(v.t80, 1.6)
  assert.equal(v.retention, 110)
  const h = analyzeTrace('时间(天),保持率(%)\n1,90\n2,81', 'age')
  assert.equal(h.t80, null)
  assert.equal(h.t90, 24)
  assert.equal(h.retention, 90)
  assert.equal(h.field, 'retention')
})
test('Atlas measurements round-trip via CSV without conflating time or current axes', () => {
  const e = atlasSeriesCSV('eqe', { id: '11', label: 'sample', x: [380, 700], eqe: [50, 75] }, 'eqe')
  assert.equal(analyzeTrace(e, 'eqe').peak.v, 700)
  const h = atlasSeriesCSV('age', { id: '12', label: 'sample', x: [0, 1], retention: [100, 80] }, 'retention')
  assert.equal(analyzeTrace(h, 'age').t80, 1)
  assert.throws(() => analyzeTrace(e, 'age'))
  assert.throws(() => analyzeTrace(h, 'eqe'))
})
test('Invalid units, repeated coordinates and missing measurements are rejected', () => {
  for (const a of [
    'Time (ms),pce\n0,5\n20,4',
    'Time,ff\n0,99\n20,98',
    '0,0\n20,21',
    '0,22\n0,21',
    '0,20\n120,18\n50,17',
    '0,20\n1,',
  ])
    assert.throws(() => analyzeTrace(a, 'age'))
  for (const a of ['λ (μm),EQE\n0.4,22\n0.5,35', '400,10\n500,115', '400,11\n500,NaN', '0,0\n400,25'])
    assert.throws(() => analyzeTrace(a, 'eqe'))
})
