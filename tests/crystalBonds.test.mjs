import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzePOSCAR, examplePOSCAR } from '../src/atom.js'
import { buildCrystal, initialView, projectCrystal } from '../src/atomView.js'
import { localPOSCAR, queryLocal } from '../src/structureSources.js'
import {
  bondSteps,
  inclusiveCutoff,
  automaticMax,
  connectBonds,
  defaultBonds,
  pairKey,
  thresholds,
} from '../src/crystalBonds.js'
import { rangeImages } from '../src/crystalBoundary.js'

const cubic = analyzePOSCAR(examplePOSCAR)
const forPair = (rule) =>
  buildCrystal(cubic, true, 1, {
    settings: { ...defaultBonds, rules: { [pairKey('Pb', 'I')]: rule } },
  })
const custom = (a, b) => [
  [a, b],
  [0, 1],
  [0, 1],
]

test('A single distance can be selected exactly, with both endpoints included', () => {
  assert.equal(forPair({ max: 3.14 }).bonds.length, 0)
  assert.equal(forPair({ min: 3.15, max: 3.15 }).bonds.length, 6)
  assert.equal(forPair({ min: 3.16, max: 3.15 }).pairs.find((p) => p.key === 'I-Pb').valid, false)
  assert.equal(forPair({ enabled: false }).bonds.length, 0)
  assert.equal(forPair({}).bonds.length, 6)
})

test('Manual pair ranges can reach beyond the nearest-neighbor ceiling without changing other pairs', () => {
  const model = buildCrystal(cubic, true, 1, {
    settings: { ...defaultBonds, rules: { 'Cs-I': { max: 4.46 } } },
  })
  assert.equal(model.pairs.find((p) => p.key === 'Cs-I').count, 24)
  assert.equal(model.bonds.length, 30)
  assert.equal(cubic.sites.length, 5)
})

test('Automatic radii and uniform bounds can be overridden per pair', () => {
  const radii = { ...defaultBonds, mode: 'radii', scale: 1 }
  assert.equal(automaticMax(radii, 'Mo', 'N'), 2.25)
  assert.equal(automaticMax(radii, 'Xe', 'O'), 2.01)
  assert.equal(
    automaticMax({ ...radii, mode: 'near', coordination: { from: 'Mo', to: 'N' } }, 'N', 'Mo'),
    2.5875,
  )
  assert.equal(thresholds({ ...defaultBonds, mode: 'uniform', min: 2, max: 1 }, 'Pb', 'I').valid, false)
  assert.equal(
    thresholds({ ...defaultBonds, mode: 'uniform', min: 2, max: 1 }, 'Pb', 'I', { max: 3.2 }).valid,
    true,
  )
})

test('Closed and half-open boxes handle negative translations and endpoints exactly once', () => {
  const closed = buildCrystal(cubic, true, 1, { range: custom(-1, 1) })
  const open = buildCrystal(cubic, false, 1, { range: custom(-1, 1) })
  assert.equal(closed.atoms.length, 25)
  assert.equal(open.atoms.length, 10)
  assert.equal(closed.boundaryCount, 15)
  assert.equal(new Set(closed.atoms.map((a) => a.site + '@' + a.frac)).size, 25)
  const { atoms } = projectCrystal(closed, initialView, 1, 640, 370)
  for (const { x, y, r } of atoms) assert.ok(x >= r && y >= r && x + r <= 640 && y + r <= 370)
})

test('Empty, invalid and excessive ranges fail with a usable preview', () => {
  for (const [range, issue] of [
    [custom(1, 0), 'range'],
    [custom(0.1, 0.2), 'empty'],
    [custom(-950, 950), 'capacity'],
  ]) {
    const view = buildCrystal(cubic, true, 1, { range })
    assert.equal(view.rangeError, issue)
    assert.equal(view.atoms.length, 5)
  }
  assert.equal(rangeImages([{ offset: [0, 0, 0] }], custom(0, Infinity), true).error, 'range')
})

test('Dense boundary populations fall back safely and a dense bond graph is never partially drawn', () => {
  const sites = Array.from({ length: 910 }, (_, i) => ({ ...cubic.sites[0], frac: [0, 0, (i + 0.1) / 910] }))
  const model = buildCrystal({ ...cubic, sites })
  assert.equal(model.rangeError, 'capacity')
  assert.equal(model.atoms.length, 910)
  const over = connectBonds(model.atoms.slice(0, 202), model.near, {
    ...defaultBonds,
    mode: 'uniform',
    max: 10,
  })
  assert.ok(over.overflow)
  assert.equal(over.bonds.length, 0)
  assert.equal(over.pairs[0].count, 0)
})

test('Non-periodic imports never generate boundary or coordination images', () => {
  const model = buildCrystal({ ...cubic, nonPeriodic: true }, true, 3, {
    range: custom(-1, 1),
    settings: { ...defaultBonds, coordination: { from: 'Pb', to: 'I' } },
  })
  assert.equal(model.atoms.length, 5)
  assert.equal(model.extraCount, 0)
  assert.equal(model.boundaryCount, 0)
})

const pnma = analyzePOSCAR(localPOSCAR(queryLocal('nitride', 'agm003104749')[0]))
const pnmaBonds = (max, repeat = 1) =>
  buildCrystal(pnma, true, repeat, {
    settings: { ...defaultBonds, rules: { 'Mo-N': { max } } },
  })

test('Pnma LaMoN3 reports the actual next and previous Mo–N distance thresholds', () => {
  const view = pnmaBonds(2.4)
  const row = view.pairs.find((p) => p.key === 'Mo-N')
  const { less, more } = bondSteps(row)
  assert.equal(row.count, 24)
  assert.equal(less, 2.032)
  assert.equal(more, 4.23)
  assert.equal(pnmaBonds(less).bonds.length, 16)
  assert.equal(pnmaBonds(more).bonds.length, 32)
  assert.deepEqual(pnmaBonds(3.2).bonds, view.bonds)
  assert.equal(pnmaBonds(2.01).bonds.length, 0)
  assert.equal(pnmaBonds(2.02).bonds.length, 16)
  assert.equal(pnmaBonds(inclusiveCutoff(row.nearest)).bonds.length, 8)
})

test('Nearest distance action includes N–N despite a rounded-down displayed distance', () => {
  const pair = pnmaBonds(2.4).pairs.find((p) => p.key === 'N-N')
  const max = inclusiveCutoff(pair.nearest)
  assert.equal(pair.nearest.toFixed(3), '2.831')
  assert.equal(max, 2.832)
  const view = buildCrystal(pnma, true, 1, { settings: { ...defaultBonds, rules: { 'N-N': { max } } } })
  assert.ok(view.pairs.find((p) => p.key === 'N-N').count > 0)
  assert.deepEqual(bondSteps({ ...pair, enabled: false }), {})
  assert.deepEqual(bondSteps({ ...pair, valid: false }), {})
})

test('Octahedra and sticks update together when pair filters change without cross-cell search', () => {
  assert.equal(forPair({ max: 3.15 }).faces.length, 8)
  assert.equal(forPair({ max: 3.14 }).faces.length, 0)
  assert.equal(forPair({ enabled: false }).faces.length, 0)
  assert.equal(pnmaBonds(2.4, 2).faces.length, 96)
  assert.equal(pnmaBonds(2.02, 2).faces.length, 0)
  assert.equal(pnmaBonds(1, 2).faces.length, 0)
  assert.equal(pnmaBonds(2.4, 2).bonds.length, 192)
})
