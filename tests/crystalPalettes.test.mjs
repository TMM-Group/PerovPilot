import assert from 'node:assert/strict'
import { test } from 'node:test'
import { atomElements } from '../src/atom.js'
import { paletteColors, paletteNames, palettes } from '../src/crystalPalette.js'

const species = ['Cs', 'Pb', 'I']

test('All named presets return valid colors and the default retains viewer swatches', () => {
  const names = ['PerovPilot', 'VESTA', 'Jmol', 'Alloy', 'Studio', 'CPK', 'MOLCAS GV', 'Okabe–Ito']
  assert.deepEqual([...paletteNames].sort(), names.sort())
  assert.deepEqual(paletteColors('PerovPilot', species), {})
  assert.deepEqual(paletteColors('toString', species), {})
  for (const name of paletteNames.filter((name) => name !== 'PerovPilot')) {
    const colors = paletteColors(name, species)
    assert.deepEqual(Object.keys(colors), species)
    for (const value of Object.values(colors)) assert.match(value, /^#[0-9a-f]{6}$/)
  }
})

test('Fixed tables cover their documented elements and remain independent of species order', () => {
  for (const [name, count] of Object.entries({
    Jmol: 109,
    VESTA: 109,
    Alloy: 109,
    CPK: 109,
    'MOLCAS GV': 103,
  })) {
    const entries = Object.entries(palettes[name])
    assert.equal(entries.length, count)
    for (const [symbol, color] of entries) {
      assert.ok(atomElements.has(symbol), symbol)
      assert.match(color, /^#[0-9a-f]{6}$/)
    }
    assert.deepEqual(paletteColors(name, [...species].reverse()), paletteColors(name, species))
    assert.deepEqual(paletteColors(name, ['Og']), {})
  }
  assert.deepEqual(paletteColors('Alloy', species), { Cs: '#ff0000', Pb: '#009786', I: '#940094' })
  assert.equal(new Set(Object.values(palettes.CPK)).size, 16)
  assert.deepEqual(paletteColors('CPK', ['C', 'N', 'O', 'I', 'Cs', 'Pb']), {
    C: '#c8c8c8',
    N: '#8f8fff',
    O: '#f00000',
    I: '#a020f0',
    Cs: '#ff1493',
    Pb: '#ff1493',
  })
  const molcas = palettes['MOLCAS GV']
  assert.deepEqual(
    Object.keys(molcas).filter((s) => molcas[s] !== palettes.Jmol[s]),
    ['H', 'C', 'N', 'O', 'F', 'S', 'Cl'],
  )
  assert.equal(molcas.O, '#f32e42')
})

test('Ordinal palettes use the first occurrence of each species, then cycle at nine species', () => {
  const elements = [...species, 'I', 'Br', 'Cl', 'N', 'S', 'O', 'F']
  const studio = paletteColors('Studio', elements)
  assert.deepEqual(Object.values(studio), [
    '#35e1ac',
    '#b38af7',
    '#ff9066',
    '#5cb3ff',
    '#ffcc48',
    '#f277bb',
    '#c6e1e4',
    '#addf68',
    '#35e1ac',
  ])
  for (const name of ['Studio', 'Okabe–Ito']) {
    const view = paletteColors(name, elements)
    assert.equal(new Set(Object.values(view)).size, 8)
    assert.equal(view.Cs, view.F)
    assert.equal(paletteColors(name, ['Pb', 'Cs']).Pb, view.Cs)
    assert.deepEqual(paletteColors(name, ['Cs', 'Pb', 'I', 'I', 'I']), paletteColors(name, species))
  }
  assert.deepEqual(paletteColors('Okabe–Ito', species), { Cs: '#0072b2', Pb: '#e69f00', I: '#009e73' })
})

test('Per-view overrides do not change palette data or mutate input species', () => {
  const input = Object.freeze([...species, 'Pb'])
  for (const name of paletteNames) {
    const view = paletteColors(name, input)
    view.Cs = '#123456'
    assert.notEqual(paletteColors(name, input).Cs, view.Cs)
    assert.notEqual(palettes[name]?.Cs, view.Cs)
  }
})
