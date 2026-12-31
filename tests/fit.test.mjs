import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fitJV } from '../src/fit.js'
import { initialDiode, report } from '../src/pilot.js'
import { parseJV, simulateDiode } from '../src/analyst.js'

const source = parseJV(fs.readFileSync(new URL('../examples/synthetic-JV.csv', import.meta.url), 'utf8'))
test('Five-parameter least squares recovers the known synthetic device', () => {
  const s = fitJV(source)
  assert.equal(s.kind, 'jvfit')
  assert.equal(s.diagnostics.holdout_n, 40)
  assert.ok(s.diagnostics.holdout_rmse < 1e-6)
  assert.ok(s.diagnostics.rmse < 1e-6)
  for (const [field, value] of Object.entries(initialDiode))
    assert.ok(Math.abs(s.parameters[field] / value - 1) < 1e-6, field)
  assert.match(report(s), /holdout_rmse/)
})
test('Fit is stable on noisy data and flags a boundary solution', () => {
  const noisy = source.map(({ v, j }, i) => ({ v, j: i === source.length - 1 ? 0 : j + 0.08 * Math.sin(i) }))
  const s = fitJV(noisy, { pin: 50 })
  assert.ok(s.diagnostics.rmse > 0.01 && s.diagnostics.rmse < 0.1)
  assert.ok(s.diagnostics.holdout_rmse < 0.12)
  assert.ok(s.diagnostics.r2 > 0.99)
  assert.ok(s.metrics.pce > 40)
  assert.ok(fitJV(simulateDiode({ rs: 0 })).diagnostics.at_bounds.includes('Rs'))
})
test('Fit rejects invalid data, unnormalized inputs and bad temperatures', () => {
  for (const curve of [
    [],
    source.slice(0, 12),
    [...source].reverse(),
    source.map((p) => ({ ...p, j: -p.j })),
  ])
    assert.throws(() => fitJV(curve))
  assert.throws(() => fitJV(source, { temp: 0 }))
})
