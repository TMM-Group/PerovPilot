import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initSync, analyze_cell } from '@spglib/moyo-wasm'
import { analyzePOSCAR, examplePOSCAR } from '../src/atom.js'
import { references } from '../src/atomReferences.js'
import { transformStructure } from '../src/atomStructures.js'
import { detectGroup, symmetryInput, symmetryLimit } from '../src/atomSymmetry.js'

initSync({ module: readFileSync(new URL(import.meta.resolve('@spglib/moyo-wasm/moyo_wasm_bg.wasm'))) })
const group = (s) => detectGroup(analyze_cell, symmetryInput(analyzePOSCAR(s)))
test('space group is calculated from geometry, independent of formula, label, or previous database metadata', () => {
  const ideal = group(examplePOSCAR)
  assert.equal(ideal.number, 221)
  assert.equal(ideal.symbol, 'Pm-3m')
  assert.equal(group(references[1].text).number, 62)
  assert.equal(group(transformStructure(examplePOSCAR, { repeat: [2, 2, 1] })).number, 221)
  assert.notEqual(group(transformStructure(examplePOSCAR, { site: 3, replace: 'Br' })).number, 221)
  assert.notEqual(group(examplePOSCAR.replace('0.5 0.5 0.5', '0.5 0.5 0.46')).number, 221)
})
test('symmetry uses periodic coordinates, atomic numbers and the full cell', () => {
  const cell = analyzePOSCAR(examplePOSCAR.replace('0.5 0.5 0.5', '-0.5 1.5 0.5'))
  const data = symmetryInput(cell)
  assert.deepEqual(data.numbers, [55, 82, 53, 53, 53])
  assert.deepEqual(data.positions[1], [0.5, 0.5, 0.5])
  assert.equal(symmetryInput({ ...cell, sites: Array(symmetryLimit + 1).fill(cell.sites[0]) }), null)
})

import { parseVaspOutput } from '../src/atomResults.js'
test('Atom accepts only VASP outputs, including renamed files, not arbitrary two-column spectra', () => {
  assert.throws(() => parseVaspOutput('spectrum.csv', '0,0\n4,2000'), /vasprun/)
  assert.deepEqual(parseVaspOutput('steps.txt', '1 F= -9.5 E0= -8\n2 F= -10 E0= -9').energies, [-9.5, -10])
})
