import test from 'node:test'
import assert from 'node:assert/strict'
import { loadNEP } from '../src/nep89.js'

// Deterministic two-species NEP4 network. No downloaded parameters or reference software required.
const dim = 2 + 6 * 2
const weights = 2 * 3 * (dim + 2) + 1 + 2 ** 2 * (2 * 3 + 2 * 4)
const toy = [
  'nep4_zbl 2 C O',
  'zbl 1 2',
  'cutoff 6 5 274 158',
  'n_max 1 1',
  'basis_size 2 3',
  'l_max 4 2 1',
  'ANN 3 0',
  ...Array.from({ length: weights }, (_, i) => 0.31 * Math.sin(1.7 * i + 0.2)),
  ...Array.from({ length: dim }, (_, i) => 1 + i / dim),
].join('\n')
const { evaluate } = loadNEP(toy)
const lattice = [
  [4.82, 0.2, 0.1],
  [0.5, 4.6, -0.18],
  [0.2, -0.09, 5.2],
]
const symbols = ['C', 'O', 'O', 'C']
const sites = [
  [0, 0, 0],
  [0.45, 0.09, 0.16],
  [0.72, 0.53, 0.04],
  [0.11, 0.35, 0.63],
]
const cube = [
  [15, 0, 0],
  [0, 15, 0],
  [0, 0, 15],
]

function close(a, b, tol = 1e-9) {
  assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`)
}

test('NEP analytical Cartesian forces match energy differences in a skew periodic cell', () => {
  const { forces } = evaluate(lattice, symbols, sites)
  assert.ok(forces.flat().some((x) => Math.abs(x) > 1e-4))
  const h = 1e-6
  for (const [axis, row] of lattice.entries()) {
    close(
      forces.reduce((sum, f) => sum + f[axis], 0),
      0,
    )
    for (const [i, force] of forces.entries()) {
      // A step in fractional coordinate k moves the atom along lattice vector k.
      function displaced(step) {
        const pos = sites.map((p) => [...p])
        pos[i][axis] += step
        return evaluate(lattice, symbols, pos).energy
      }
      const expected = (displaced(-h) - displaced(h)) / (2 * h)
      close(
        force.reduce((sum, f, j) => sum + f * row[j], 0),
        expected,
        1e-7,
      )
    }
  }
})

test('NEP dimer covers ZBL core, switching region and radial-only neighbors', () => {
  const dimer = (r) =>
    evaluate(
      cube,
      ['O', 'C'],
      [
        [0, 0, 0],
        [r / 15, 0, 0],
      ],
    )
  const h = 1e-6
  for (const r of [0.8, 1.45, 2.5, 5.4]) {
    const { forces } = dimer(r)
    close(forces[1][0], (dimer(r - h).energy - dimer(r + h).energy) / (2 * h), 1e-6)
    close(forces[0][0], -forces[1][0])
  }
})

test('NEP includes periodic self-images and respects equivalent translated sites', () => {
  const primitive = evaluate(lattice, ['C'], [[0, 0, 0]])
  assert.deepEqual(primitive.forces, [[0, 0, 0]])
  const cell = [lattice[0].map((x) => 2 * x), ...lattice.slice(1)]
  const doubled = evaluate(
    cell,
    ['C', 'C'],
    [
      [0, 0, 0],
      [-0.5, 0, 1],
    ],
  )
  close(doubled.energy, 2 * primitive.energy)
  doubled.forces.flat().forEach((f) => close(f, 0))
  const shifted = sites.map(([x, y, z], i) => [x + i, y - 0.25, z + 1])
  const a = evaluate(lattice, symbols, sites)
  const b = evaluate(lattice, symbols, shifted)
  close(a.energy, b.energy)
  a.forces.forEach((f, i) => f.forEach((v, j) => close(v, b.forces[i][j])))
})

test('NEP rejects unsupported weights, missing species and invalid periodic cells', () => {
  for (const invalid of [
    toy.replace('C O', 'C C'),
    toy.replace('l_max 4', 'l_max 3'),
    toy.replace('cutoff 6', 'cutoff 0'),
    toy.slice(0, toy.lastIndexOf('\n')),
    toy + '\n1',
  ])
    assert.throws(() => loadNEP(invalid))
  assert.throws(() => evaluate(lattice, ['Si'], [[0, 0, 0]]))
  assert.throws(() => evaluate([lattice[1], lattice[1], lattice[2]], symbols, sites))
  assert.throws(() =>
    evaluate(
      lattice,
      ['C', 'O'],
      [
        [0, 0, 0],
        [0, 0, 1],
      ],
    ),
  )
  assert.throws(() => evaluate(lattice, ['C'], [[0, NaN, 0]]))
  assert.throws(() => evaluate(lattice, ['C'], []))
})
