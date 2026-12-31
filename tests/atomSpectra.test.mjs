import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCalculation } from '../src/atomSpectra.js'
import { slme } from '../src/atomResults.js'

test('Phonopy preserves segments, imaginary modes and discontinuous labels', () => {
  const yaml =
    `nqpoint: 4
npath: 2
segment_nqpoint:
- 2
- 2
labels:
- [ '\\Gamma', 'X' ]
- [ 'L', 'X' ]
natom: 1
phonon:
` +
    [0, 0.5, 0.5, 1]
      .map(
        (x, i) => `- q-position: [ ${x}, 0, 0 ]
  distance: ${x}
  band:
  - # 1
    frequency: ${i - 1}
    eigenvector:
    - [1, 0]
  - frequency: 2
  - frequency: 3
`,
      )
      .join('')
  const { phonons: p } = parseCalculation('band.yaml', yaml)
  assert.deepEqual(p.rows[0], [0, -1, 2, 3])
  assert.deepEqual(p.ticks, [
    [0, 'Γ'],
    [0.5, 'X|L'],
    [1, 'X'],
  ])
  assert.deepEqual(p.breaks, [2])
  assert.deepEqual(p.coords[1], [0.5, 0, 0])
  for (const bad of [
    yaml.replace('natom: 1', 'natom: 2'),
    yaml.replace('nqpoint: 4', 'nqpoint: 3'),
    yaml.replace('frequency: 3', 'frequency: nan'),
    yaml.replace('frequency: 3', ''),
    yaml.replace('distance: 0', ''),
  ])
    assert.throws(() => parseCalculation('band.yaml', bad))
})
test('QE gnuplot blocks transpose by k coordinate, no guessed Fermi energy or gap', () => {
  const text = '0 -1\n.2 -1.8\n.4 -1\n\n0 .6\n.2 .7\n.4 2.1'
  const result = parseCalculation('Si.bands.dat.gnu', text)
  assert.deepEqual(result.dispersion.rows, [
    [0, -1, 0.6],
    [0.2, -1.8, 0.7],
    [0.4, -1, 2.1],
  ])
  assert.equal(result.bands, undefined)
  assert.throws(() => parseCalculation('bands.dat.gnu', text.replace('.2 .7', '.3 .7')))
})
test('QE total DOS skips integrated values and references EF only when supplied', () => {
  const text = '# E (eV) dosup(E) dosdw(E) Int dos(E) EFermi = 4.50 eV\n4 1 2 3\n5 2 3 8'
  assert.deepEqual(parseCalculation('si.dos', text).dos, {
    fermi: 4.5,
    relative: true,
    rows: [
      [-0.5, 1, 2],
      [0.5, 2, 3],
    ],
  })
  assert.deepEqual(parseCalculation('dos.dat', '-1 .8\n1 .2').dos, {
    fermi: null,
    relative: false,
    rows: [
      [-1, 0.8],
      [1, 0.2],
    ],
  })
  assert.throws(() => parseCalculation('dos.csv', '0 1 2\n1 4 3'))
})
test('Generic data uses explicit type, checks units, covers SLME and rejects arbitrary positive tables', () => {
  const text = '0,0\n1,0\n1.5,1D5\n5,1e5'
  const { spectrum } = parseCalculation('data.csv', text, 'absorption')
  assert.deepEqual(parseCalculation('spectra.txt', 'energy_eV,alpha_cm^-1\n' + text).spectrum, spectrum)
  assert.ok(slme(spectrum, { gap: 1.5, allowed: 1.5 }).pce > 25)
  assert.throws(() => parseCalculation('sample.csv', text))
  for (const header of ['# nm,alpha', 'E,m^-1', 'energy_eV,alpha_m⁻¹', 'wavelength,alpha'])
    assert.throws(() => parseCalculation('absorption.csv', header + '\n' + text))
  assert.throws(() => parseCalculation('phonons.txt', 'q ν(cm⁻¹)\n0 3\n1 4'))
  assert.deepEqual(parseCalculation('file.csv', 'q,frequency_THz\n0,-1\n1,0').phonons.rows, [
    [0, -1],
    [1, 0],
  ])
  assert.deepEqual(parseCalculation('file.txt', '0 -3 1\n1 -2 2', 'bands').dispersion.rows, [
    [0, -3, 1],
    [1, -2, 2],
  ])
})
test('VASP EIGENVAL includes all bands and preserves spin channels without inferring a spin gap', () => {
  const up =
    '2 2 1 1\n\n\nCAR\nDemo\n2 2 5\n0 0 0 1\n1 -1 1\n2 .4 0\n3 2 0\n4 3 0\n5 4 0\n.5 0 0 1\n1 -2 1\n2 1 0\n3 2 0\n4 3 0\n5 4 0'
  const file = parseCalculation('EIGENVAL', up)
  assert.deepEqual(file.dispersion.rows[0], [1, -1, 0.4, 2, 3, 4])
  assert.equal(file.bands.gap, 1.4)
  const both =
    '2 2 1 2\n\n\nCAR\nDemo\n2 2 2\n0 0 0 1\n1 -1 -2 1 1\n2 .4 .9 0 0\n.5 0 0 1\n1 -2 -3 1 1\n2 1 2 0 0'
  const spin = parseCalculation('EIGENVAL', both)
  assert.deepEqual(spin.dispersion.rows, [
    [1, -1, 0.4, -2, 0.9],
    [2, -2, 1, -3, 2],
  ])
  assert.equal(spin.bands, undefined)
  assert.throws(() => parseCalculation('EIGENVAL', both.slice(0, -5)))
})
test('VASP XML plots metallic bands with no automatic gap', () => {
  const xml = `<modeling><parameters><i name="ISPIN">1</i><i name="NELECT">2</i><i name="NBANDS">2</i></parameters>
  <varray name="kpointlist"><v>0 0 0</v><v>.5 0 0</v></varray>
  <calculation><eigenvalues><set comment="spin 1">
  <set comment="kpoint 1"><r>-1 1</r><r>.4 0</r></set>
  <set comment="kpoint 2"><r>0 .5</r><r>.1 .5</r></set>
  </set></eigenvalues></calculation></modeling>`
  const result = parseCalculation('vasprun.xml', xml)
  assert.deepEqual(result.dispersion.rows, [
    [1, -1, 0.4],
    [2, 0, 0.1],
  ])
  assert.equal(result.bands, undefined)
})
test('vasprun.xml uses the explicit finalpos and matching atom labels for structure visualization', () => {
  const xml = `<modeling><atominfo><array name="atoms"><set><rc><c>Na </c><c>1</c></rc><rc><c>Cl</c><c>2</c></rc></set></array></atominfo>
<calculation><i name="e_fr_energy">-4</i></calculation>
<structure name="finalpos"><crystal><varray name="basis"><v>5 0 0</v><v>0 5 0</v><v>0 0 5</v></varray></crystal>
<varray name="positions"><v>0 0 0</v><v>.5 .5 .5</v></varray></structure></modeling>`
  const r = parseCalculation('vasprun.xml', xml)
  assert.equal(r.structure.formula, 'NaCl')
  assert.match(r.structure.poscar, /Na Cl\n1 1\nDirect\n0 0 0\n0.5 0.5 0.5/)
  assert.equal(parseCalculation('vasprun.xml', xml.replace('finalpos', 'initialpos')).structure, null)
  assert.equal(parseCalculation('vasprun.xml', xml.replace('Na ', '??')).structure, null)
})
