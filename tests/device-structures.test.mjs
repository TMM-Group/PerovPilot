import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layerPresets, solveStack, scanStack, stackJsc } from '../src/stack.js'
import { solveTandem, matchTandem } from '../src/tandem.js'
import { report } from '../src/pilot.js'

const near = (x, y, eps = 1e-8) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y)
const names = (s) => [...new Set(s.profile.map((p) => p.layer))]

test('Uniform illumination mirrors the complete geometry and leaves the delivered current invariant', () => {
  const interlayers = [layerPresets.spacer, layerPresets.hole, layerPresets.electron]
  const a = solveStack({ interlayers }),
    b = solveStack({ interlayers, architecture: 'nip' })
  assert.deepEqual(names(a), ['HTL', 'P1', 'P2', 'PVK', 'N3', 'ETL'])
  assert.deepEqual(names(b), names(a).reverse())
  assert.deepEqual(a.curve, b.curve)
  near(b.profile[0].n, 1e17, 1e6)
  near(b.profile.at(-1).p, 1e17, 1e6)
  near(b.profile[0].phi, b.built_in_v)
  near(b.profile.at(-1).phi, 0)
  a.profile.forEach((p, i) => {
    const q = b.profile.at(-1 - i)
    near(p.x + q.x, 580)
    near(p.phi, q.phi)
    assert.equal(p.doping_cm3, q.doping_cm3)
  })
})

test('Directional absorption obeys the sheet budget and changes asymmetric collection', () => {
  const p = { alpha_cm: 1e5, trap_left: 1e12, mobility: 0.5 }
  const a = solveStack(p),
    b = solveStack({ ...p, architecture: 'nip' })
  for (const s of [a, b]) {
    const active = s.profile.filter((r) => r.layer === 'PVK')
    assert.ok(active[0].generation > active.at(-1).generation * 100)
    const integrated = s.profile.reduce((sum, r) => sum + r.generation * r.width_nm * 1e-7, 0)
    near(integrated * 1.602176634e-16, s.j_generation)
    assert.ok(s.profile.every((r) => r.layer === 'PVK' || r.generation === 0))
    near(stackJsc(s.parameters), s.metrics.jsc)
    assert.ok(s.metrics.jsc <= s.j_generation)
  }
  near(a.j_generation, b.j_generation)
  assert.ok(b.metrics.jsc > a.metrics.jsc + 1)
})

test('Inserted layers carry band shifts, Poisson charge and SRH losses. Their order affects J–V', () => {
  const { hole, spacer } = layerPresets
  const s = solveStack({ interlayers: [hole, spacer] })
  const other = solveStack({ interlayers: [spacer, hole] })
  const doped = solveStack({ interlayers: [hole, spacer], doping_cm3: 1e16, etl_donors: 2e17 })
  assert.ok(Math.abs(s.metrics.pce - other.metrics.pce) > 1e-3)
  assert.ok(Math.abs(s.metrics.pce - doped.metrics.pce) > 0.01)
  const p1 = s.profile.filter((c) => c.layer === 'P1')
  near(
    p1.reduce((sum, x) => sum + x.width_nm, 0),
    hole.thickness_nm,
  )
  near(p1[0].ec - p1[0].ev, s.parameters.bandgap_ev + hole.ec_shift - hole.ev_shift)
  near(p1[0].doping_cm3 / hole.doping_cm3, 1)
  const lossy = solveStack({
    interlayers: [{ ...hole, thickness_nm: 100, mobility: 0.01, lifetime_ns: 1 }, spacer],
  })
  assert.ok(lossy.metrics.pce < s.metrics.pce)
  assert.ok(lossy.current_error < 1e-4 && lossy.balance_error < 1e-4)
})

test('Ions remain confined and conserved in a reversed multilayer junction', () => {
  const s = scanStack({
    architecture: 'nip',
    alpha_cm: 5e4,
    interlayers: [layerPresets.electron],
    ion_cm3: 5e16,
    scan_rate: 0.01,
  })
  for (const ions of [s.ion_turn, s.ion_end]) {
    assert.ok(ions.every((c, i) => (s.profile[i].layer === 'PVK' ? c >= 0 : c === 0)))
    near(
      ions.reduce((sum, c, i) => sum + c * s.profile[i].width_nm, 0) /
        s.parameters.thickness_nm /
        s.parameters.ion_cm3,
      1,
    )
  }
  assert.ok(s.ion_error < 1e-6)
  assert.equal(s.reverse.curve.at(-1).v, 0)
})

test('Optical budget is one AM1.5G aperture with bottom attenuation, finite interlayer loss and back transmission', () => {
  const s = solveTandem(),
    o = s.optics
  near(o.absorbed_mW_cm2[0] + o.absorbed_mW_cm2[1] + o.transmitted_mW_cm2 + o.interconnect_loss_mW_cm2, 100)
  s.subcells.forEach((c, i) => {
    near(c.j_generation, o.generated_mA_cm2[i])
    assert.ok(c.j_generation * c.parameters.bandgap_ev <= o.absorbed_mW_cm2[i])
    assert.ok(c.current_error < 1e-4 && c.balance_error < 1e-4)
  })
  const thick = solveTandem({ top: { thickness_nm: 700 } })
  assert.ok(thick.subcells[0].j_generation > s.subcells[0].j_generation)
  assert.ok(thick.subcells[1].j_generation < s.subcells[1].j_generation)
  const dim = solveTandem({ transmission: s.parameters.transmission / 2 })
  near(dim.subcells[0].j_generation, s.subcells[0].j_generation)
  near(dim.subcells[1].j_generation, s.subcells[1].j_generation / 2)
})

test('2T conserves current at every voltage, includes reverse bias and adds the series drop only once', () => {
  const s = solveTandem()
  near(s.metrics.voc, s.subcells[0].metrics.voc + s.subcells[1].metrics.voc)
  near(s.metrics.pce, 34.26593, 0.001)
  assert.ok(s.curve[0].top_v < 0)
  const branches = s.subcells.map((c) => [...c.reverse_bias, ...c.curve])
  for (const p of [...s.curve, s.operating_point]) {
    near(p.v, p.top_v + p.bottom_v - (p.j * s.parameters.series_ohm_cm2) / 1000)
    ;[p.top_v, p.bottom_v].forEach((v, i) => {
      const branch = branches[i]
      const k = branch.findIndex((c) => c.v >= v - 1e-12)
      const a = branch[k - 1],
        b = branch[k]
      near(p.j, a.j + ((b.j - a.j) * (v - a.v)) / (b.v - a.v))
    })
  }
  near(s.operating_point.v, s.metrics.vmp)
  assert.ok(solveTandem({ series_ohm_cm2: 10 }).metrics.pce < s.metrics.pce)
  assert.match(report(s), /2T/)
})

test('4T has two circuits with independent MPPs, without a fictitious aggregate J–V', () => {
  const params = { connection: '4T', bottom: { architecture: 'nip' } }
  const s = solveTandem(params)
  near(
    s.metrics.pmax,
    s.subcells.reduce((sum, c) => sum + c.metrics.pmax, 0),
  )
  near(s.metrics.pce, (100 * s.metrics.pmax) / s.input_power_mw_cm2)
  assert.ok(s.metrics.pce >= solveTandem().metrics.pce)
  assert.equal(s.curve, undefined)
  assert.equal(s.metrics.voc, undefined)
  assert.equal(s.subcells[1].profile[0].layer, 'ETL')
  assert.match(report(s), /4T/)
  assert.doesNotMatch(report(s), /undefined|NaN/)
})

test('Top thickness tuning recomputes collected currents at both subcells', () => {
  const params = { top: { thickness_nm: 400, architecture: 'nip' } }
  const s = matchTandem(params)
  near(s.parameters.top.thickness_nm, 494.7, 0.1)
  assert.ok(s.mismatch_mA_cm2 < 0.001)
  assert.equal(params.top.thickness_nm, 400)
  assert.throws(() => matchTandem({ top: { bandgap_ev: 2.3 } }), /No Jsc match/)
})

test('Invalid structures and optical or circuit parameters fail before producing a curve', () => {
  for (const p of [
    { architecture: 'invalid' },
    { alpha_cm: -1 },
    { area_cm2: 0 },
    { doping_cm3: NaN },
    { interlayers: [{}] },
    { interlayers: [{ ...layerPresets.spacer, side: 'i' }] },
    { interlayers: [{ ...layerPresets.hole, mobility: 0 }] },
    { interlayers: Array(7).fill(layerPresets.hole) },
  ])
    assert.throws(() => solveStack(p), RangeError)
  for (const p of [
    { connection: '3T' },
    { transmission: 1.001 },
    { transmission: 0 },
    { series_ohm_cm2: -1 },
    { top: { bandgap_ev: 1.2 } },
    { top: { alpha_cm: 0 } },
    { bottom: { architecture: 'nip' } },
  ])
    assert.throws(() => solveTandem(p), RangeError)
})
