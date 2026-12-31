import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { examplePOSCAR, analyzePOSCAR, vaspInputs, parseEIGENVAL } from '../src/atom.js'

const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`)
const cell = (scale, mode, row) => `Example\n${scale}\n1 0 0\n1 1 0\n0 0 1\nSi\n1\n${mode}\n${row}\n`

test('CsPbI3 example agrees with downloadable file', () => {
  assert.equal(examplePOSCAR, readFileSync(new URL('../examples/POSCAR', import.meta.url), 'utf8'))
  const x = analyzePOSCAR(examplePOSCAR)
  assert.equal(x.formula, 'CsPbI3')
  near(x.volume, 6.3 ** 3)
  assert.deepEqual(x.lengths, [6.3, 6.3, 6.3])
  assert.deepEqual(x.angles, [90, 90, 90])
  assert.equal(x.sites.length, 5)
  assert.deepEqual(x.sites[1].cart, [3.15, 3.15, 3.15])
  assert.equal(x.sites[1].element, 'Pb')
})
test('Cartesian units on a skew cell, negative volume, Fortran exponent, CRLF', () => {
  const a = analyzePOSCAR('\uFEFF' + cell('-8', 'Cartesian', '7.5D-1 .25 .5').replaceAll('\n', '\r\n'))
  near(a.volume, 8)
  near(a.angles[2], 45)
  assert.deepEqual(a.sites[0].frac, [0.5, 0.25, 0.5])
  assert.deepEqual(a.sites[0].cart, [1.5, 0.5, 1])
})
test('three Cartesian scale factors, Selective dynamics, normalized round trip', () => {
  const s = cell('2 3 4', 'Selective dynamics\nK', '0.75 .25 .5 f T t   ! Si')
  const a = analyzePOSCAR(s)
  assert.deepEqual(a.lattice[1], [2, 3, 0])
  assert.deepEqual(a.sites[0].frac, [0.5, 0.25, 0.5])
  assert.deepEqual(a.sites[0].flags, ['F', 'T', 'T'])
  const exported = vaspInputs(s)
  assert.match(exported.POSCAR, /Selective dynamics\nDirect/)
  assert.deepEqual(analyzePOSCAR(exported.POSCAR).sites, a.sites)
})
test('reject unsupported, ambiguous or invalid structures', () => {
  const ref = cell('1', 'Direct', '0 0 0')
  for (const bad of [
    '',
    ref.replace('Si\n', ''),
    ref.replace('Si', 'Xx'),
    ref.replace('Si', 'Fe O'),
    ref.replace('Si\n1', 'Si\n2'),
    ref.replace('Si\n1', 'Si\n0'),
    ref.replace('1 1 0', '2 0 0'),
    ref.replace('0 0 1', '0 0 -1'),
    ref.replace('Direct', 'CIF'),
    ref.replace('Direct', 'Selective\nDirect'),
    ref.replace('0 0 0', '1abc 2 3'),
    ref + '0 1 2\n',
    ref.replace('Si\n1', 'Si\n2') + '1 2 -1\n',
    ...['0', '-1 1 1', '1 2', 'NaN', '1e400'].map((v) => cell(v, 'Direct', '0 0 0')),
  ])
    assert.throws(() => analyzePOSCAR(bad), Error, bad)
})
test('only produces static or fixed-cell relaxation drafts, no POTCAR', () => {
  const draft = vaspInputs(examplePOSCAR)
  assert.deepEqual(Object.keys(draft).sort(), ['INCAR', 'KPOINTS', 'POSCAR'])
  assert.match(draft.INCAR, /NSW = 0/)
  assert.match(draft.KPOINTS, /Gamma\n5 5 5\n/)
  const relax = vaspInputs(cell(2, 'Direct', '.2 .35 .9'), { mode: 'relax', encut: 600, kspacing: 1 })
  assert.match(relax.INCAR, /ISIF = 2/)
  assert.match(relax.INCAR, /ENCUT = 600/)
  assert.match(relax.KPOINTS, /Gamma\n5 4 4\n/)
  for (const settings of [{ mode: 'oops' }, { encut: '520\nIBRION = 2' }, { kspacing: 0 }, { kspacing: NaN }])
    assert.throws(() => vaspInputs(examplePOSCAR, settings))
})

const eigen = `   5   5   1   1
  1.0 0.1 0.1 0.1 0.1
  0.0
 CAR
Sample
   2   2   2

  0 0 0 0.5
  1 -1.0 2.0
  2  1.1 0.0

  0.5 0 0 0.5
  1 -0.5 2.0
  2  1.5 0.0
`
test('sampled indirect and minimum direct gaps use all k points', () => {
  const a = parseEIGENVAL(eigen)
  near(a.gap, 1.6)
  near(a.directGap, 2.0)
  assert.equal(a.direct, false)
  assert.deepEqual(a.kVbm, [0.5, 0, 0])
  assert.deepEqual(a.kCbm, [0, 0, 0])
  assert.equal(a.vbm, -0.5)
  assert.equal(a.cbm, 1.1)
  const d = parseEIGENVAL(eigen.replace('1.5 0.0', '1.1 0.0'))
  assert.equal(d.direct, true)
  assert.deepEqual(d.kVbm, d.kCbm)
})
test('reject spin, metallic, empty, inconsistent, or truncated EIGENVAL', () => {
  for (const bad of [
    '',
    eigen.replace('1   1', '1   2'),
    eigen.replace('2   2   2', '3   2   2'),
    eigen.replace('2.0', '1.0'),
    eigen.replace('1.1 0.0', '1.1 0.1'),
    eigen.slice(0, -16),
    eigen.replace('1.1 0.0', '-0.8 0.0'),
    eigen.replace('1.1 0.0', '1.1 2.0 0 0'),
  ])
    assert.throws(() => parseEIGENVAL(bad), Error, bad)
})
