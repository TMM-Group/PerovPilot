import { test } from 'node:test'
import assert from 'node:assert/strict'
import { solveDD } from '../src/drift.js'

function close(actual, expected, tolerance) {
  assert.ok(
    Math.abs(actual - expected) < tolerance,
    'expected ' + expected + ' ± ' + tolerance + ', got ' + actual,
  )
}

test('Device reproduces two independent SciPy reference runs', () => {
  // Python perovpilot.drift.simulate, 100 cells. Check both power and spatial output.
  for (const [params, voc, jsc, ff, pce, quarterPhi] of [
    [{}, 1.19707263, 24.02471449, 85.27750495, 24.52523753, 0.360252367],
    [
      {
        thickness_nm: 800,
        mobility: 0.4,
        lifetime_ns: 45,
        generation: 2e21,
        epsilon_r: 15,
        bandgap_ev: 1.4,
        temperature_k: 325,
      },
      0.94985499,
      24.3103418,
      67.50927758,
      15.58876939,
      0.328879723,
    ],
  ]) {
    const a = solveDD(params)
    close(a.metrics.voc, voc, 1e-6)
    close(a.metrics.jsc, jsc, 1e-5)
    close(a.metrics.ff, ff, 1e-4)
    close(a.metrics.pce, pce, 1e-4)
    close(a.profile[25].phi, quarterPhi, 1e-7)
    assert.ok(a.current_error < 1e-6 * a.j_generation)
    assert.ok(a.balance_error < 1e-6 * a.j_generation)
  }
})

test('Device reports the photovoltaic branch, current balance and ideal selective contacts', () => {
  const { curve, profile, metrics, built_in_v, j_generation } = solveDD()
  assert.equal(curve[0].v, 0)
  assert.equal(curve[0].j, metrics.jsc)
  assert.equal(curve.at(-1).v, metrics.voc)
  assert.equal(curve.at(-1).j, 0)
  assert.ok(curve.every(({ v, j }, i) => j >= 0 && (!i || v > curve[i - 1].v)))
  assert.ok(metrics.jsc < j_generation)
  close(metrics.pce, Math.max(...curve.map(({ v, j }) => v * j)), 1e-7)
  close((metrics.ff * metrics.voc * metrics.jsc) / 100, metrics.pce, 1e-7)
  close(profile[0].phi, 0, 1e-10)
  close(profile.at(-1).phi, built_in_v, 1e-10)
  assert.equal(profile[0].p, 1e17)
  assert.equal(profile.at(-1).n, 1e17)
  profile.forEach(({ ec, ev, n, p }, i) => {
    close(ec - ev, 1.55, 1e-10)
    assert.ok(n > 0 && p > 0)
    close(n / profile.at(-i - 1).p, 1, 1e-7)
  })
})

test('Changing lifetime affects recombination and voltage, bad inputs fail explicitly', () => {
  assert.ok(solveDD({ lifetime_ns: 200 }).metrics.voc > solveDD({ lifetime_ns: 10 }).metrics.voc)
  for (const p of [
    { thickness_nm: 99 },
    { epsilon_r: Infinity },
    { mobility: NaN },
    { cells: 65.3 },
    { temperature_k: '300' },
    { generation: 1e22, thickness_nm: 1200 },
  ]) {
    assert.throws(() => solveDD(p), RangeError)
  }
})
