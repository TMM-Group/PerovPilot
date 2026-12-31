import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzePOSCAR, examplePOSCAR, vaspInputs } from '../src/atom.js'
import { displayFormula, reducedFormula, transformStructure } from '../src/atomStructures.js'
import { buildCrystal, initialView, orbit, pickSite, previewLimit, projectCrystal } from '../src/atomView.js'
import { parseResult } from '../src/atomResults.js'

const cubic = analyzePOSCAR(examplePOSCAR)
const supercell = transformStructure(examplePOSCAR, { repeat: [2, 2, 2] })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8)

test('Subscripts survive a round trip through search without changing the VASP draft', () => {
  const formula = analyzePOSCAR(supercell).formula
  assert.equal(displayFormula(formula), 'Cs₈Pb₈I₂₄')
  assert.equal(reducedFormula(displayFormula(formula)), 'CsI3Pb')
  assert.match(vaspInputs(supercell).INCAR, /^SYSTEM = Cs8Pb8I24 PBE static/m)
  assert.throws(() => reducedFormula('Cs₀PbI₃'))
})

test('Boundary images retain POSCAR indices and the cubic Pb site has six nearest iodine contacts', () => {
  const model = buildCrystal(cubic)
  assert.equal(model.atoms.length, 15)
  assert.equal(model.atoms.filter((a) => a.site === 1).length, 8)
  assert.equal(model.bonds.length, 6)
  for (const pair of model.bonds) {
    assert.deepEqual(pair.map((i) => model.atoms[i].element).sort(), ['I', 'Pb'])
  }
  assert.deepEqual(
    buildCrystal(cubic, false).atoms.map((a) => a.site),
    [1, 2, 3, 4, 5],
  )
  const frame = projectCrystal(model, initialView, 1, 620, 350)
  for (const atom of frame.atoms) {
    assert.equal(pickSite(frame.atoms, atom.x, atom.y), atom.site)
  }
  assert.equal(pickSite(frame.atoms, 0, 0), null)
})

test('Orbit preserves distances, overlapping picks choose the nearer atom, and zoom scales around the center', () => {
  const model = buildCrystal(cubic)
  let view = initialView
  for (let i = 0; i < 500; i++) view = orbit(view, 0.05, -0.08)
  view.forEach((row, i) => {
    close(Math.hypot(...row), 1)
    const next = view[(i + 1) % 3]
    close(
      row.reduce((sum, x, j) => sum + x * next[j], 0),
      0,
    )
  })
  const small = projectCrystal(model, view, 1, 500, 400)
  const big = projectCrystal(model, view, 1.6, 500, 400)
  for (const [i, a] of small.atoms.entries()) {
    const b = big.atoms[i]
    close(1.6 * (a.x - 250), b.x - 250)
    close(1.6 * (a.y - 200), b.y - 200)
    close(1.6 * a.r, b.r)
  }
  const straight = projectCrystal(
    model,
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ],
    1,
    500,
    400,
  )
  assert.equal(pickSite(straight.atoms, 250, 200), 3)
})

test('Cartesian display respects non-orthogonal cells and limits large previews only', () => {
  const oblique = analyzePOSCAR(examplePOSCAR.replace('0 6.30 0', '3 6 0'))
  const model = buildCrystal(oblique)
  close(model.corners[2][0] - model.corners[0][0], 3)
  close(model.corners[2][1] - model.corners[0][1], 6)
  close(model.axes[1][0], 3 / Math.sqrt(45))
  const large = analyzePOSCAR(transformStructure(examplePOSCAR, { repeat: [7, 7, 7] }))
  const preview = buildCrystal(large, false)
  assert.equal(preview.atoms.length, previewLimit)
  assert.equal(large.sites.length, 1715)
})

test('File contents identify renamed VASP results before falling back to file names', () => {
  const inputs = [
    ['run.log', ' 1 F= -2.2 E0= -2\n 2 F= -3.6 E0= -3', 'OSZICAR'],
    ['run.dat', 'vasp.6.0\nE-fermi : 3.22\nGeneral timing and accounting', 'OUTCAR'],
    ['density', '1\n1\n0\nCAR\nSi\n10 -10 2 1.5 1\n1 2 3\n2 3 4', 'DOSCAR'],
    ['electrons.txt', '2 2 1 1\n\n\nCAR\nDemo\n2 1 2\n0 0 0 1\n1 -1 1\n2 .4 0', 'EIGENVAL'],
    [
      'OUTCAR.xml',
      '<modeling><calculation><i name="e_fr_energy">-4</i></calculation></modeling>',
      'vasprun.xml',
    ],
    ['alpha.csv', 'energy_eV,alpha_cm^-1\n0,0\n4,10000', 'spectrum'],
  ]
  for (const [name, content, format] of inputs) assert.equal(parseResult(name, content).format, format)
  assert.throws(() => parseResult('bad.txt', 'vacuum'))
  assert.throws(() => parseResult('incomplete.dat', '<modeling><calculation>'))
})
