import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyzePOSCAR } from '../src/atom.js'
import { parsePotential } from '../src/AtomJobs.js'
import { loadNEP } from '../src/nep89.js'
import {
  checkSettings,
  checkWeights,
  exportPotential,
  historyCSV,
  runStudy,
  trajectory,
} from '../src/nepStudy.js'

const example = (name) =>
  analyzePOSCAR(readFileSync(new URL('../examples/POSCAR-' + name, import.meta.url), 'utf8'))
const si = example('Si-NEP')
const relax = { task: 'relax', fmax: 0.0001, steps: 100 }
const md = { task: 'md', dt: 1, temperature: 300, steps: 100 }
// Cartesian harmonic pair with a known minimum. This also checks the conversion
// back from fractional coordinates in a non-orthogonal primitive cell.
const pair = {
  evaluate(lattice, types, frac) {
    assert.deepEqual(types, ['Si', 'Si'])
    const d = [0, 1, 2].map(
      (k) => frac[1].reduce((s, x, j) => s + (x - frac[0][j]) * lattice[j][k], 0) - 1.3575,
    )
    return { energy: d.reduce((a, v) => a + (v * v) / 2, 0), forces: [d, d.map((x) => -x)] }
  },
}
test('L-BFGS respects Cartesian forces, step limits and the original skew cell', () => {
  const backup = structuredClone(si)
  const sp = runStudy(pair, si, { task: 'single' })
  assert.equal(sp.frames.length, 1)
  assert.ok(Math.abs(sp.frames[0].fmax - 0.01086) < 1e-12)
  assert.equal(runStudy(pair, si, { ...relax, steps: 1 }).status, 'limit')
  const r = runStudy(pair, si, relax)
  assert.equal(r.status, 'converged')
  assert.ok(r.frames.at(-1).fmax < 1e-12)
  assert.ok(r.frames.every((f, i) => !i || r.frames[i - 1].energy >= f.energy))
  assert.deepEqual(si, backup)
  const { potential } = parsePotential('nep.json', exportPotential(si, r))
  assert.equal(potential.browserTask, 'relax')
  assert.equal(potential.energy, r.frames.at(-1).energy)
  assert.equal(potential.rows.length, 2)
})
test('velocity Verlet is reproducible, preserves the center of mass and exports every frame', () => {
  const r = runStudy(pair, si, md)
  assert.deepEqual(r, runStudy(pair, si, md))
  assert.equal(r.status, 'complete')
  assert.equal(r.frames.length, 101)
  assert.ok(Math.abs(r.frames[0].temperature - 300) < 1e-9)
  assert.equal(r.frames.at(-1).time, 100)
  const first = r.frames[0]
  for (const f of r.frames) {
    assert.ok(Math.abs(f.total - first.total) < 1e-5)
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(f.x[k] + f.x[k + 3] - first.x[k] - first.x[k + 3]) < 1e-11)
  }
  assert.equal(trajectory(si, r).trim().split('\n').length, 404)
  assert.equal(historyCSV(r).trim().split('\n').length, 102)
})
test('refuses invalid controls and constraints instead of silently moving fixed sites', async () => {
  assert.equal(checkSettings({ ...si, nonPeriodic: true }, relax), 'cell-size')
  assert.equal(checkSettings({ ...si, sites: Array(97).fill(si.sites[0]) }, md), 'cell-size')
  assert.equal(checkSettings({ ...si, sites: [{ flags: ['T', 'F', 'T'] }] }, relax), 'constraint')
  assert.equal(checkSettings(si, { ...md, dt: NaN }), 'thermostat')
  assert.equal(checkSettings(si, { ...md, steps: 501 }), 'steps')
  assert.equal(checkSettings(si, { ...relax, fmax: 0 }), 'fmax')
  await assert.rejects(checkWeights(new Uint8Array(20)), /weights/)
})
const weights = process.env.PEROVPILOT_TEST_NEP89
if (weights)
  test('pinned NEP89 relaxes distorted CsPbI3 and conserves NVE energy', async () => {
    const data = readFileSync(weights)
    await checkWeights(data)
    const model = loadNEP(data.toString())
    const cell = example('CsPbI3-NEP89')
    const r = runStudy(model, cell, { ...relax, fmax: 0.01 })
    assert.equal(r.status, 'converged')
    assert.ok(Math.abs(r.frames[0].energy + 14.77552269) < 1e-7)
    assert.ok(Math.abs(r.frames.at(-1).energy + 14.89428744) < 1e-6)
    assert.ok(r.frames.at(-1).fmax <= 0.01)
    const { frames } = runStudy(model, cell, md)
    assert.ok(frames.every((f) => Math.abs(f.total - frames[0].total) / cell.sites.length < 2e-6))
  })
