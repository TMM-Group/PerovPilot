import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import {
  atlasSources,
  loadAtlasSeries,
  loadAgingSample,
  seriesPoints,
  atlasSeriesCSV,
} from '../src/atlasCurves.js'
const bytes = (data) => new TextEncoder().encode(JSON.stringify(data)).buffer
const cam = {
  doi: atlasSources.eqe.doi,
  license: 'CC BY-NC 4.0',
  curves: [
    { kind: 'eqe', id: 'test', label: 'Sample A', x: [310, 320], y: [5, 10], xUnit: 'nm', yUnit: '%' },
    { kind: 'jv', id: 'test-b', label: 'Sample B', x: [0, 1], y: [-25, 0], xUnit: 'V', yUnit: 'mA/cm²' },
  ],
}
test('Cambridge filters by measurement, preserves sign and retains source terms on export', async () => {
  const read = async (path) => {
    assert.equal(path, 'curves/cambridge.json')
    return bytes(cam)
  }
  const eqe = await loadAtlasSeries('eqe', read)
  assert.equal(eqe.items.length, 1)
  assert.deepEqual(seriesPoints(eqe.items[0], 'eqe'), [
    { v: 310, j: 5 },
    { v: 320, j: 10 },
  ])
  const jv = await loadAtlasSeries('jv', read)
  const csv = atlasSeriesCSV('jv', jv.items[0], 'jv')
  assert.match(csv, /0,-25,/)
  assert.match(csv, /CC BY-NC 4.0/)
  assert.match(csv, /10.17863\/CAM.120938/)
  await assert.rejects(
    loadAtlasSeries('eqe', async () => bytes({ ...cam, license: 'other' })),
    /terms/,
  )
})
test('PERLA links day indices to all four recorded quantities and rejects malformed samples', async () => {
  const item = {
    id: 'device',
    label: '=unexpected',
    doi: atlasSources.perla.doi,
    day: [1, 2],
    pce: [14, 13],
    voc: [1.1, 1],
    jsc: [18, 17],
    ff: [70, 65],
  }
  const { items } = await loadAtlasSeries('perla', async () => bytes([item]))
  assert.deepEqual(seriesPoints(items[0], 'ff'), [
    { v: 1, j: 70 },
    { v: 2, j: 65 },
  ])
  assert.match(atlasSeriesCSV('perla', items[0], 'ff'), /Sample =unexpected/)
  await assert.rejects(
    loadAtlasSeries('perla', async () => bytes([{ ...item, voc: [1] }])),
    /matching/,
  )
})
test('Ageing requests only the selected block, handling gzip and HTTP-decoded bytes', async () => {
  const index = {
    source: 'https://doi.org/10.5281/zenodo.8185883',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    count: 4,
    samples: 6,
    hours: 1,
    chunkSize: 2,
    rows: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }],
  }
  const block = [
    [18, 16, 15, 15, 14, 13],
    [20, 19, 18, 17, 16, 15],
  ]
  for (const gzip of [true, false]) {
    const sample = await loadAgingSample(index, 3, async (path) => {
      assert.equal(path, 'curves/age/001.json.gz')
      return gzip ? gzipSync(JSON.stringify(block)) : bytes(block)
    })
    const item = sample.items[0]
    assert.equal(item.x[3], 0.5)
    assert.equal(item.pce[0], 20)
    assert.equal(item.retention.at(-1), 75)
  }
  await assert.rejects(loadAgingSample(index, 4), /ID/)
  await assert.rejects(
    loadAgingSample(index, 1, async () => bytes([[]])),
    /PCE/,
  )
})
