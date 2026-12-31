import test from 'node:test'
import assert from 'node:assert/strict'
import { examplePOSCAR, analyzePOSCAR, geometryOnly, vaspInputs } from '../src/atom.js'
import {
  queryURL,
  reducedFormula,
  findStructures,
  fromOptimade,
  cubicABX3,
  transformStructure,
} from '../src/atomStructures.js'
import { references } from '../src/atomReferences.js'
import { inputZip } from '../src/atomZip.js'
import { parseResult, parseAbsorption, slme } from '../src/atomResults.js'
import { am15g } from '../src/am15g.js'

const close = (actual, value, tol = 1e-8) =>
  assert.ok(Math.abs(actual - value) < tol, `${actual} differs from ${value}`)
test('OPTIMADE lookup reduces ordered counts and rejects invalid symbols and query syntax', async () => {
  assert.equal(reducedFormula('Cs2Pb2I6'), 'CsI3Pb')
  assert.equal(reducedFormula('CH3NH3PbI3'), 'CH6I3NPb')
  for (const bad of ['CsPbI3" OR id="x', 'Cs0PbI3', 'C1.5N', 'Ab', 'ABC', '', 'Cs(PbI3)'])
    assert.throws(() => queryURL(bad))
  const fixture = {
    id: 'agm12345',
    attributes: {
      chemical_formula_reduced: 'ClNa',
      nsites: 2,
      dimension_types: [1, 1, 1],
      structure_features: [],
      lattice_vectors: [
        [4, 0, 0],
        [0, 4, 0],
        [0, 0, 4],
      ],
      cartesian_site_positions: [
        [0, 0, 0],
        [2, 2, 2],
      ],
      species_at_sites: ['A', 'B'],
      species: [
        { name: 'A', chemical_symbols: ['Na'], concentration: [1] },
        { name: 'B', chemical_symbols: ['Cl'], concentration: [1] },
      ],
    },
  }
  const defective = structuredClone(fixture)
  defective.attributes.species[0].concentration[0] = 0.5
  assert.throws(() => fromOptimade(defective))
  const rows = await findStructures('NaCl', async (url, options) => {
    const u = new URL(url)
    assert.equal(u.hostname, 'alexandria.icams.rub.de')
    assert.equal(u.searchParams.get('filter'), 'chemical_formula_reduced="ClNa"')
    assert.equal(options.credentials, 'omit')
    return Response.json({ data: [fixture, defective] })
  })
  assert.equal(rows.length, 1)
  assert.deepEqual(analyzePOSCAR(rows[0].text).sites[1].frac, [0.5, 0.5, 0.5])
  await assert.rejects(() => findStructures('Si', async () => new Response(null, { status: 503 })), /503/)
})
test('All offline Alexandria structure IDs, site counts and reduced compositions match', () => {
  for (const { text, id, formula, nsites } of references) {
    const cell = analyzePOSCAR(text)
    assert.equal(cell.sites.length, nsites)
    assert.equal(reducedFormula(cell.formula), reducedFormula(formula))
    assert.equal(cell.title, 'Alexandria PBE ' + id)
  }
})
test('Cubic builder, diagonal supercell, strain and individual substitutions/vacancies', () => {
  const seed = cubicABX3('Cs', 'Sn', 'Br', 5.7)
  const expanded = transformStructure(seed, { strain: 1, repeat: [2, 1, 2] })
  const cell = analyzePOSCAR(expanded)
  assert.equal(cell.formula, 'Cs4Sn4Br12')
  close(cell.volume, 4 * (5.7 * 1.01) ** 3)
  assert.deepEqual(cell.sites[3].frac, [0.5, 0, 0.5])
  const swapped = transformStructure(expanded, { site: 8, replace: 'I' })
  assert.equal(analyzePOSCAR(swapped).sites.filter((s) => s.element === 'I').length, 1)
  assert.equal(analyzePOSCAR(transformStructure(swapped, { site: 1, replace: 'vacancy' })).sites.length, 19)
  for (const options of [
    { strain: -100 },
    { repeat: [1, 1, 0] },
    { repeat: [100, 100, 100] },
    { site: 5, replace: 'Y' },
    { site: 1, replace: 'fake' },
  ])
    assert.throws(() => transformStructure(seed, options))
  assert.throws(() => cubicABX3('Cs', 'Sn', 'Cl\nAg', 5.4))
  const flags = 'Si\n1\n2 0 0\n0 2 0\n0 0 2\nSi\n1\nSelective dynamics\nDirect\n0 0 0 T F F\n'
  assert.deepEqual(analyzePOSCAR(transformStructure(flags, { repeat: [2, 1, 1] })).sites[1].flags, [
    'T',
    'F',
    'F',
  ])
  assert.equal(geometryOnly(flags + '\n0 0 0\n'), flags)
  assert.throws(() => analyzePOSCAR(geometryOnly(flags + '\n0 0\n')))
})
test('Spacing mode cannot accidentally ship KPOINTS. Optical work requires NBANDS.', async () => {
  const files = vaspInputs(examplePOSCAR, { sampling: 'spacing', kspacing: 0.18, mode: 'optics', nbands: 96 })
  assert.deepEqual(Object.keys(files), ['POSCAR', 'INCAR'])
  assert.match(files.INCAR, /KSPACING = 0.18\nKGAMMA = .TRUE./)
  assert.match(files.INCAR, /LOPTICS = .TRUE.\nNBANDS = 96/)
  assert.equal(vaspInputs(examplePOSCAR, { mode: 'dos' }).INCAR.includes('NEDOS = 2001'), true)
  for (const options of [{ mode: 'optics' }, { mode: 'optics', nbands: 1.5 }, { sampling: 'random' }])
    assert.throws(() => vaspInputs(examplePOSCAR, options))
  const zip = await inputZip(files).arrayBuffer()
  const end = new DataView(zip, zip.byteLength - 22)
  assert.equal(end.getUint32(0, true), 0x06054b50)
  assert.equal(end.getUint16(10, true), 2)
  assert.equal(new TextDecoder().decode(zip).includes('KPOINTS'), false)
})
test('DOSCAR reads total DOS only, confirms spin and subtracts EF', () => {
  const header = '1\n1\n0\nCAR\nSi\n10 -10 2 1.5 1\n'
  const { dos } = parseResult('DOSCAR', header + '1 2 3 4 5\n2 5 6 7 8\nPDOS\n')
  assert.deepEqual(dos.rows, [
    [-0.5, 2, 3],
    [0.5, 5, 6],
  ])
  assert.throws(() => parseResult('DOSCAR', header + '1 0 0\n'))
  assert.throws(() => parseResult('DOSCAR', header + '1 0 0\n1 0 0\n'))
  assert.deepEqual(
    parseResult('OSZICAR', 'DAV: 1\n1 F= -.5000D+02 E0= -12\n 2 F= -51 E0= -52').energies,
    [-50, -51],
  )
})
const imag = ['0 0 0 0 0 0 0', '2 4 4 4 0 0 0', '5 4 4 4 0 0 0']
const real = imag.map((row) => row[0] + ' 3 3 3 0 0 0')
const xmlRows = (rows) => rows.map((r) => '<r>' + r + '</r>').join('')
test('LOPTICS readers agree for epsilon=(2+i)^2 and skip the second current response', () => {
  const block = (name, rows) =>
    'frequency dependent ' +
    name +
    ' DIELECTRIC FUNCTION\nE(eV) X Y Z XY YZ ZX\n----\n' +
    rows.join('\n') +
    '\n\n'
  const outcar =
    'E-fermi : 1.123\nFREE ENERGIE OF THE ION-ELECTRON SYSTEM (eV)\n ---------\n free  energy TOTEN = -52.2 eV\n' +
    block('IMAGINARY', imag) +
    block('REAL', real)
  const out = parseResult('OUTCAR', outcar)
  assert.equal(out.fermi, 1.123)
  assert.equal(out.finished, false)
  assert.deepEqual(out.energies, [-52.2])
  close(out.spectrum[1][1], (4 * Math.PI * 2e7) / 1239.8419843320026, 1e-6)
  const xml =
    '<modeling><calculation><dielectricfunction comment="density-density"><imag>' +
    xmlRows(imag) +
    '</imag><real>' +
    xmlRows(real) +
    '</real></dielectricfunction><dielectricfunction comment="current-current"></dielectricfunction></calculation></modeling>'
  assert.deepEqual(parseResult('vasprun.xml', xml).spectrum, out.spectrum)
  assert.throws(() => parseResult('vasprun.xml', xml.slice(0, -12)))
  assert.throws(() => parseResult('OUTCAR', outcar.replace('2 4 4', '3 4 4')))
})
test('Realistic unit occupation and XML conversion yield consistent gaps, DOS and energies', () => {
  const eigen = '2 2 1 1\n\n\nCAR\nDemo\n2 1 2\n0 0 0 1\n1 -1 1\n2 .4 0'
  const result = parseResult('EIGENVAL', eigen)
  close(result.bands.gap, 1.4)
  assert.deepEqual(result.bands.bandRows[0].energies, [-1, 0.4])
  const xml = `<modeling><parameters><i name="ISPIN">1</i><i name="NELECT">2</i><i name="NBANDS">2</i></parameters>
 <varray name="kpointlist"><v>0 0 0</v></varray>
 <calculation><scstep><i name="e_fr_energy">-3</i></scstep><i name="e_fr_energy">-4</i>
 <eigenvalues><set comment="spin 1"><set comment="kpoint 1"><r>-1 1</r><r>.4 0</r></set></set></eigenvalues>
 <dos><i name="efermi">0.25</i><total><set comment="spin 1"><r>-1 5 0</r><r>1 2 4</r></set></total></dos>
 </calculation></modeling>`
  const parsed = parseResult('vasprun.xml', xml)
  assert.deepEqual(parsed.bands, result.bands)
  assert.deepEqual(parsed.dos.rows, [
    [-1.25, 5],
    [0.75, 2],
  ])
  assert.deepEqual(parsed.energies, [-4])
  const soc = parseResult('vasprun.xml', xml.replace('<parameters>', '<parameters><i name="LSORBIT">T</i>'))
  assert.equal(soc.bands, undefined)
  assert.equal(soc.warnings.length, 1)
})
test('ASTM G173 integrated irradiance and step absorber recover the one-sun SQ limit', () => {
  const data = parseAbsorption('energy_eV,alpha_cm^-1\n0,1e7\n5,1e7')
  const r = slme(data, { gap: 1.34, allowed: 1.34 })
  assert.equal(am15g.length, 2002)
  close(r.power, 1000.37065557, 1e-6)
  close(r.pce, 33.68, 0.05)
  close(r.voc, 1.082, 0.001)
  close(r.jsc, 35.03, 0.01)
  close(r.curve.at(-1).j, 0)
  const indirect = slme(data, { gap: 1.14, allowed: 1.34 })
  close(indirect.voc, r.voc - 0.2, 1e-6)
  assert.ok(indirect.pce < r.pce)
  assert.ok(slme(data, { gap: 1.34, allowed: 1.34, thickness: 0.01 }).jsc < r.jsc)
})
test('SLME rejects unsupported units, nonmonotonic spectra and unphysical settings', () => {
  for (const input of [
    'nm,alpha\n300,1\n400,2',
    'eV,m^-1\n0,1\n3,2',
    '1,2\n1,3',
    '0,1\n2,-1',
    '1,2,3\n2,3,4',
    '0,0\n2,0',
  ])
    assert.throws(() => parseAbsorption(input))
  const data = [
    [1, 0],
    [2, 5e4],
    [3, 1e5],
  ]
  assert.equal(slme(data, { gap: 1.5, allowed: 1.5 }).limited, true)
  for (const patch of [
    { temperature: 0 },
    { thickness: -1 },
    { gap: 2 },
    { allowed: 4 },
    { allowed: 0.5, gap: 0.5 },
  ])
    assert.throws(() => slme(data, { gap: 1.5, allowed: 1.5, ...patch }))
})
