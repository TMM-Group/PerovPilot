import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initSync } from '@spglib/moyo-wasm'
import { analyzePOSCAR, examplePOSCAR, vaspInputs } from '../src/atom.js'
import { importCrystal } from '../src/crystalImport.js'
import { vaspModes, cubicPath } from '../src/vaspModes.js'
initSync({ module: readFileSync(new URL(import.meta.resolve('@spglib/moyo-wasm/moyo_wasm_bg.wasm'))) })

const read = async (name, text) => analyzePOSCAR((await importCrystal(name, text)).text)
const cif = `data_perov
_cell_length_a 6.30(2)
_cell_length_b 6.30
_cell_length_c 6.30
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
_symmetry_space_group_name_H-M 'P m -3 m'
_space_group_IT_number 221
loop_
_atom_site_label
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_symmetry_multiplicity
_atom_site_occupancy
Cs1 0 0 0 1 1
Pb1 .5 .5 .5 1 1
I1 0 .5 .5 3 1`
test('CIF expansion with space group, uncertainties and special positions', async () => {
  const cell = await read('bulk.cif', cif)
  assert.equal(cell.formula, 'CsPbI3')
  assert.equal(cell.volume, 6.3 ** 3)
  await assert.rejects(read('bad.cif', cif.replace('3 1', '4 1')), /multiplicity/)
  await assert.rejects(read('bad.cif', cif.replace('3 1', '3 0.5')), /occupancy/)
  await assert.rejects(read('bad.cif', cif + '\ndata_other'), /block/)
})
test('explicit CIF symmetry, quoted text, translations and validation', async () => {
  const data =
    cif.split('_symmetry_space')[0] +
    `
loop_
_space_group_symop_operation_xyz
'x, y, z'
'-x+1/2, -y, -z'
loop_
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Si 0 1/3 0
`
  const cell = await read('test.cif', data)
  assert.equal(cell.formula, 'Si2')
  assert.ok(Math.abs(cell.sites[1].frac[1] - 2 / 3) < 1e-9)
  assert.equal(cell.sites[1].frac[0], 0.5)
  await assert.rejects(read('test.cif', data.replace('x+1/2', 'eval(1)')), /symmetry/)
})
test('periodic extXYZ, nonperiodic XYZ and non-standard columns', async () => {
  const data =
    '2\nLattice="4 0 0 0 4 0 0 0 4" Properties=species:S:1:extra:R:1:pos:R:3\nSi 16 0 0 0\nO 8 2 1 3'
  const cell = await read('test.extxyz', data)
  assert.deepEqual(cell.sites[1].frac, [0.5, 0.25, 0.75])
  const s = await importCrystal('test.xyz', '2\n\nSi -1 1 0\nO 1 0 0')
  assert.equal(s.nonPeriodic, true)
  const point = analyzePOSCAR(s.text).sites[0].cart.map((x, i) => x + s.offset[i])
  assert.ok(point.every((x, i) => Math.abs(x - [-1, 1, 0][i]) < 1e-12))
  await assert.rejects(read('test.xyz', data.replace('2\n', '3\n')), /frame/)
})
test('Quantum ESPRESSO crystal, cartesian, bohr and alat inputs, XSF and pymatgen', async () => {
  const lattice = '4 0 0\n0 4 0\n0 0 4'
  const qe =
    '&SYSTEM\nibrav=0, nat=2\n/\nCELL_PARAMETERS (angstrom)\n' +
    lattice +
    '\nATOMIC_POSITIONS {crystal}\nNa 0 0 0\nCl .5 .5 .5'
  const xsf = 'CRYSTAL\nPRIMVEC\n' + lattice + '\nPRIMCOORD\n2 1\n11 0 0 0\n17 2 2 2'
  const json = JSON.stringify({
    lattice: {
      matrix: [
        [4, 0, 0],
        [0, 4, 0],
        [0, 0, 4],
      ],
    },
    sites: ['Na', 'Cl'].map((element, i) => ({ species: [{ element, occu: 1 }], abc: Array(3).fill(i / 2) })),
  })
  for (const [name, data] of [
    ['a.in', qe],
    ['a.in', qe.replace('{crystal}', 'angstrom').replace('.5 .5 .5', '2 2 2')],
    ['a.pwi', qe.replace('angstrom', 'alat').replace('nat=', 'A=1, nat=')],
    ['a.xsf', xsf],
    ['a.json', json],
  ]) {
    const c = await read(name, data)
    assert.equal(c.formula, 'NaCl')
    assert.equal(c.volume, 64)
    assert.deepEqual(c.sites[1].frac, [0.5, 0.5, 0.5])
  }
  const c = await read('a.in', qe.replace('angstrom', 'bohr'))
  assert.ok(Math.abs(c.lengths[0] - 4 * 0.529177210903) < 1e-9)
  await assert.rejects(read('a.in', qe.replace('angstrom', 'alat')), /alat/)
  await assert.rejects(read('a.in', qe.replace('ibrav=0', 'ibrav=1')), /ibrav/)
  await assert.rejects(read('a.json', json.replace('"occu":1', '"occu":0.5')), /occupancy/)
})
test('15 VASP presets carry distinct working tags and validated paths', () => {
  const checks = {
    static: 'LCHARG = .TRUE.',
    relax: 'ISIF = 2',
    cell: 'ISIF = 3',
    bands: 'ICHARG = 11',
    dos: 'NEDOS = 2001',
    pdos: 'LORBIT = 11',
    soc: 'LSORBIT = .TRUE.',
    hse: 'HFSCREEN = 0.2',
    dielectric: 'LEPSILON = .TRUE.',
    piezo: 'LEPSILON = .TRUE.',
    elastic: 'IBRION = 6',
    optics: 'LOPTICS = .TRUE.',
    forces: 'ISYM = 0',
    phonon: 'IBRION = 8',
    polar: 'LCALCPOL = .TRUE.',
  }
  assert.deepEqual(Object.keys(vaspModes).sort(), Object.keys(checks).sort())
  for (const [mode, tag] of Object.entries(checks)) {
    const f = vaspInputs(examplePOSCAR, {
      mode,
      path: cubicPath,
      points: 31,
      nbands: 96,
      sampling: 'spacing',
    })
    assert.ok(f.INCAR.includes(tag), mode)
    assert.equal(analyzePOSCAR(f.POSCAR).formula, 'CsPbI3')
    const tags = f.INCAR.split('\n')
      .filter((s) => /^\w+ =/.test(s))
      .map((s) => s.split(' ')[0])
    assert.equal(new Set(tags).size, tags.length)
    if (mode === 'bands') {
      assert.match(f.KPOINTS, /\n31\nLine-mode\nReciprocal/)
      assert.doesNotMatch(f.INCAR, /KSPACING/)
    } else assert.equal(f.KPOINTS, undefined)
  }
  for (const path of ['', '0 0 0 G', '0 0 0 G\n0 0 0 X', '0 0 0 G\n.5 0 0 X\nENCUT=300'])
    assert.throws(() => vaspInputs(examplePOSCAR, { mode: 'bands', path }))
})
