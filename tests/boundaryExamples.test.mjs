import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzePOSCAR, directPOSCAR } from '../src/atom.js'
import { buildCrystal } from '../src/atomView.js'
import { defaultBonds } from '../src/crystalBonds.js'
import { localPOSCAR, queryLocal } from '../src/structureSources.js'

function laMoN3Cell(id = 'agm003104742') {
  const row = queryLocal('nitride', id)[0]
  assert.equal(row.formula, 'LaMoN3')
  return analyzePOSCAR(localPOSCAR(row))
}

// Only the original in-box Mo centers may bring in exterior N neighbors.
function complete(cell, max = 2.4, repeat = 1) {
  return buildCrystal(cell, true, repeat, {
    settings: {
      ...defaultBonds,
      coordination: { from: 'Mo', to: 'N' },
      rules: {
        'Mo-N': { max },
        'La-N': { enabled: false },
        'La-Mo': { enabled: false },
        'Mo-Mo': { enabled: false },
        'N-N': { enabled: false },
        'La-La': { enabled: false },
      },
    },
  })
}

function shift(cell, atom) {
  return atom.frac.map((x, i) => {
    const d = x - cell.sites[atom.site - 1].frac[i]
    assert.ok(Math.abs(d - Math.round(d)) < 1e-8)
    return Math.round(d) || 0
  })
}

test('LaMoN3 #161 has two MoN6 octahedra even though no site is exactly on a face', () => {
  const cell = laMoN3Cell()
  const before = directPOSCAR(cell)
  const model = complete(cell)
  const { atoms, bonds, faces } = model
  assert.equal(model.boundaryCount, 0)
  assert.equal(model.extraCount, 6)
  assert.equal(atoms.length, 16)
  assert.equal(bonds.length, 12)
  assert.equal(faces.length, 16)
  assert.deepEqual(
    atoms
      .filter((a) => a.extra)
      .map((a) => [a.site, ...shift(cell, a)])
      .sort((a, b) => a[0] - b[0]),
    [
      [3, 0, -1, -1],
      [4, 0, -1, 0],
      [5, 0, 0, -1],
      [6, -1, 0, 0],
      [7, -1, -1, 0],
      [8, -1, 0, -1],
    ],
  )
  for (const site of [1, 2]) {
    const index = atoms.findIndex((a) => a.site === site)
    const lengths = bonds
      .filter((edge) => edge.includes(index))
      .map(([a, b]) => Math.hypot(...atoms[a].point.map((p, i) => p - atoms[b].point[i])))
      .sort((a, b) => a - b)
    assert.equal(lengths.length, 6)
    lengths.forEach((distance, i) => assert.ok(Math.abs(distance - (i < 3 ? 1.87298 : 2.27668)) < 1e-5))
    assert.equal(faces.filter((f) => f.center === index).length, 8)
  }
  assert.equal(directPOSCAR(cell), before)
})

test('a shorter Mo–N cutoff excludes the outer three ligands without forcing sixfold coordination', () => {
  const model = complete(laMoN3Cell(), 2.1)
  assert.equal(model.extraCount, 3)
  assert.equal(model.bonds.length, 6)
  assert.equal(model.faces.length, 0)
})

// Independent values from enumerating [-3, 3]³ lattice translations around
// each closed-box center and taking the union of (site, translation) pairs.
for (const [id, group, repeat, boundary, extra, bonds] of [
  ['agm003104749', 62, 1, 8, 40, 72],
  ['agm003104717', 8, 1, 0, 6, 11],
  ['agm003104686', 38, 1, 0, 4, 6],
  ['agm003104742', 161, 2, 0, 30, 96],
  ['agm003104742', 161, 3, 0, 72, 324],
]) {
  test(`LaMoN3 #${group}, repeat ${repeat} · shared N images are unique and all Mo–N contacts survive`, () => {
    const cell = laMoN3Cell(id)
    const model = complete(cell, 2.4, repeat)
    assert.equal(model.boundaryCount, boundary)
    assert.equal(model.extraCount, extra)
    assert.equal(model.atoms.length, cell.sites.length * repeat ** 3 + boundary + extra)
    assert.equal(model.bonds.length, bonds)
    const images = new Set()
    for (const atom of model.atoms) {
      assert.equal(atom.element, cell.sites[atom.site - 1].element)
      if (atom.extra) assert.equal(atom.element, 'N')
      images.add([atom.site, ...shift(cell, atom)].join(','))
    }
    assert.equal(images.size, model.atoms.length)
    const edges = new Set()
    for (const [i, j] of model.bonds) {
      assert.deepEqual([model.atoms[i].element, model.atoms[j].element].sort(), ['Mo', 'N'])
      edges.add([Math.min(i, j), Math.max(i, j)].join(','))
    }
    assert.equal(edges.size, bonds)
  })
}

test('a skew lattice can require a neighbor two cells away along one basis vector', () => {
  const cell = analyzePOSCAR(`Skew Mo–N example
1.0
2 0 0
10 2 0
0 0 9
Mo N
1 1
Direct
0.1 0.1 0.5
0.1 0.55 0.5`)
  // 0.45 b − 2 a = (0.5, 0.9, 0) Å. No translation in [-1, 1]³ works.
  const model = complete(cell, 1.1)
  assert.equal(model.atoms.length, 3)
  assert.equal(model.extraCount, 1)
  assert.equal(model.bonds.length, 1)
  const extra = model.atoms.find((a) => a.extra)
  assert.equal(extra.site, 2)
  assert.deepEqual(shift(cell, extra), [-2, 0, 0])
  const [a, b] = model.bonds[0].map((i) => model.atoms[i])
  const distance = Math.hypot(...a.point.map((v, i) => v - b.point[i]))
  assert.ok(Math.abs(distance - Math.sqrt(1.06)) < 1e-8)
  assert.equal(complete(cell, 1.02).extraCount, 0)
})
