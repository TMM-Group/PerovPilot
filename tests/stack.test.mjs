import { test } from 'node:test'
import assert from 'node:assert/strict'
import { solveStack, scanStack } from '../src/stack.js'
import { report } from '../src/pilot.js'

const near = (actual, expected, tol) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + ' vs ' + expected)

test('Three-layer finite volumes preserve band offsets, voltage and charge balance', () => {
  const s = solveStack()
  const { profile, parameters: p } = s
  assert.deepEqual([...new Set(profile.map((c) => c.layer))], ['HTL', 'PVK', 'ETL'])
  near(profile.at(-1).x, 555, 1e-9)
  near(profile.at(-1).phi, s.built_in_v, 1e-10)
  near(profile[0].p, 1e17, 1e6)
  const pvk = profile.filter((c) => c.layer === 'PVK')
  near(pvk[0].ec - pvk[0].ev, p.bandgap_ev, 1e-10)
  near(profile[0].ev - pvk[0].ev - pvk[0].phi, p.htl_offset, 1e-10)
  near(pvk.at(-1).ec + pvk.at(-1).phi - profile.at(-1).ec - profile.at(-1).phi, p.etl_offset, 1e-10)
  assert.ok(s.balance_error < 1e-4 && s.current_error < 1e-4)
  assert.ok(s.metrics.jsc < s.j_generation)
  assert.ok(profile.every((c) => c.n > 0 && c.p > 0))
  assert.ok(!report(s).includes('homogeneous absorber'))
  near(s.metrics.pce, solveStack({ cells: 160 }).metrics.pce, 0.01)
})
test('Each defect sheet and transport layer affects current collection', () => {
  const clean = solveStack({ trap_left: 0, trap_right: 0 }).metrics.pce
  for (const params of [
    { trap_left: 1e12 },
    { trap_right: 1e12 },
    { htl_mu: 0.01, htl_nm: 150 },
    { etl_mu: 0.01, etl_nm: 150 },
  ]) {
    assert.ok(solveStack(params).metrics.pce < clean - 0.05)
  }
})
test('Blocking ion transport conserves mobile charge and produces rate-dependent hysteresis', () => {
  const params = { ion_cm3: 5e16, scan_rate: 0.01 }
  const s = scanStack(params)
  assert.ok(s.hysteresis > 1)
  near(s.hysteresis, 100 * (1 - s.metrics.pce / s.reverse.metrics.pce), 1e-10)
  assert.deepEqual(s.curve.at(-1), s.reverse.curve[0])
  assert.equal(s.reverse.curve.at(-1).v, 0)
  assert.ok(s.ion_error < 1e-8)
  for (const profile of [s.ion_turn, s.ion_end]) {
    assert.ok(profile.every((c, i) => c >= 0 && (s.profile[i].layer === 'PVK' || c === 0)))
    near(profile.reduce((sum, c) => sum + c, 0) / s.parameters.cells / params.ion_cm3, 1, 1e-8)
  }
  near(s.hysteresis, scanStack({ ...params, steps: 192 }).hysteresis, 0.15)
  near(s.hysteresis, scanStack({ ...params, cells: 160 }).hysteresis, 0.15)
  assert.ok(Math.abs(s.hysteresis - scanStack({ ...params, scan_rate: 1 }).hysteresis) > 1)
  assert.match(report(s), /PCErev/)
})
test('Zero-ion continuous scan collapses to the static result', () => {
  const s = scanStack({ ion_cm3: 0 })
  near(s.hysteresis, 0, 1e-7)
  near(s.metrics.pce, solveStack().metrics.pce, 1e-6)
  for (let i = 0; i < s.curve.length; i++) near(s.curve[i].j, s.reverse.curve.at(-i - 1).j, 1e-4)
})
test('Stack rejects invalid parameters, grids and power budgets', () => {
  for (const p of [
    { htl_nm: 0 },
    { trap_left: -1 },
    { ion_cm3: NaN },
    { scan_rate: 0 },
    { ion_diffusion: -1 },
    { steps: 61.2 },
    { cells: 1000 },
    { generation: 1e22, thickness_nm: 1200 },
  ])
    assert.throws(() => scanStack(p), RangeError)
})
