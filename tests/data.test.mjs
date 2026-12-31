import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareCSV, demoCSV, trainingDefaults } from '../src/analyst.js'
import { treeSHAP, treeValue } from '../src/ensembles.js'
import {
  deviceGroups,
  readDevices,
  deltaRows,
  filterAtlas,
  atlasTraining,
  paperMatches,
  cambridge,
  decodeAtlas,
} from '../src/atlas.js'
import { shanHaiPapers, findPapers, mergePapers } from '../src/scholar.js'

test('three paired models are reproducible, sorted by held-out MAE and explain each refit', () => {
  const text = demoCSV(),
    config = trainingDefaults(text)
  const run = () => compareCSV(text, config.target, config.features, config)
  const fits = run()
  assert.deepEqual(run(), fits)
  assert.deepEqual(fits.map((r) => r.method).sort(), ['boost', 'forest', 'ridge'])
  for (const [i, f] of fits.entries()) {
    assert.equal(f.group, 'batch')
    assert.ok(!i || fits[i - 1].mae <= f.mae)
    assert.ok(f.r2 > 0.5)
    for (const p of f.shap.samples) {
      const y = p.values.reduce((a, b) => a + b, f.shap.base)
      assert.ok(Math.abs(y - p.prediction) < 1e-8)
    }
    assert.equal(f.shap.importance[0].feature, 'Rs_ohm_cm2')
  }
})

test('all models keep every group out of the corresponding training split', () => {
  const text = 'batch,x,y\na,1,0\na,1,3\nb,4,14\nb,5,21'
  for (const f of compareCSV(text, 'y', ['x'], { group: 'batch', folds: 2 })) {
    const other = compareCSV(text.replace('a,1,0', 'a,1,900'), 'y', ['x'], { group: 'batch', folds: 2 }).find(
      (k) => k.method === f.method,
    )
    assert.deepEqual(f.predicted.slice(0, 2), other.predicted.slice(0, 2))
  }
})

test('tree SHAP equals exhaustive permutation attribution with interactions and repeated splits', () => {
  const leaf = (value) => ({ value }),
    split = (col, cut, left, right) => ({ col, cut, left, right })
  const tree = split(
    0,
    4,
    split(1, 3, leaf(1), split(0, 2, leaf(3), leaf(4))),
    split(2, 5, leaf(7), leaf(-4)),
  )
  const examples = [
    [1, 4, 7],
    [5, 1, 4],
    [3, 4, 6],
    [4, 2, 7],
  ]
  for (const x of examples)
    for (const z of examples) {
      const truth = [0, 0, 0],
        phi = [0, 0, 0]
      treeSHAP(tree, x, z, phi)
      for (const perm of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ]) {
        const row = z.slice()
        for (const j of perm) {
          const prev = treeValue(tree, row)
          row[j] = x[j]
          truth[j] += (treeValue(tree, row) - prev) / 6
        }
      }
      phi.forEach((v, i) => assert.ok(Math.abs(v - truth[i]) < 1e-12))
    }
})

const devices = Array.from({ length: 6 }, (_, i) => ({
  id: 'PDP-' + i,
  doi: i < 3 ? '10.1234/a' : '10.1234/b',
  composition: 'CsPbI3',
  architecture: i % 2 ? 'n-i-p' : 'p-i-n',
  etl: 'TiO2',
  htl: 'Spiro-MeOTAD',
  pce: 12 + i,
  voc: 1,
  jsc: 19,
  ff: 70,
  spectra: 'AM 1.5',
  intensity: 100,
  module: false,
}))

test('Atlas identifies added, modified and retired IDs and rejects duplicates or incorrect checksums', async () => {
  const before = devices.slice(0, 5),
    next = devices.slice(1)
  next[1] = { ...next[1], pce: 5 }
  assert.deepEqual(deltaRows(before, next), {
    added: 1,
    updated: 1,
    removed: 1,
    remove: ['PDP-0'],
    put: [next[1], next[4]],
  })
  assert.throws(() => deltaRows(before, devices.concat(devices[1])))
  await assert.rejects(decodeAtlas(new ArrayBuffer(50), { bytes: 50, sha256: 'bad' }), /checksum/)
})

test('Atlas search understands subscripts, links publications and excludes performance leakage', () => {
  assert.equal(filterAtlas(devices, 'CsPbI₃ TiO2', 'n-i-p').length, 3)
  assert.equal(paperMatches(devices, [{ doi: 'https://doi.org/10.1234/A' }]).length, 3)
  const { text, ids } = atlasTraining([...devices, { ...devices[0], intensity: 50 }])
  assert.equal(ids.length, 6)
  const settings = trainingDefaults(text)
  assert.equal(settings.group, 'doi')
  assert.equal(settings.target, 'PCE')
  assert.ok(!settings.features.some((k) => /voc|jsc|ff|pce/i.test(k)))
  assert.throws(() => atlasTraining(devices.slice(0, 3)))
})

test('Atlas J–V explicitly normalizes polarity and records dataset attribution', async (t) => {
  const data = {
    doi: '10.17863/CAM.120938',
    license: 'CC BY-NC 4.0',
    curves: [{ kind: 'jv', label: 'fixture', x: [0, 0.5, 1], y: [-20, -10, 0], xUnit: 'V', yUnit: 'mA/cm²' }],
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(data)))
  const [result] = await cambridge()
  assert.equal(result.metrics.pce, 5)
  assert.equal(result.metrics.jsc, 20)
  assert.match(result.description, /CC BY-NC/)
  data.curves[0].yUnit = 'mA'
  await assert.rejects(cambridge(), /Unsupported/)
})

test('ShanHai keeps bilingual titles and SI page references and excludes private catalogue fields', () => {
  const data = {
    id: 'abc',
    title_zh: '钙钛矿',
    title_en: 'Perovskite',
    year: 2025,
    docs: [{ path: 'private' }],
    notes: 'private',
    abstract_en: 'PCE of 21%',
    hits: [{ page: 4, si: true, excerpt: 'private' }],
  }
  const incoming = shanHaiPapers({ papers: [data] })
  assert.doesNotMatch(JSON.stringify(incoming), /private/)
  assert.equal(findPapers(incoming, '钙钛矿').length, 1)
  assert.equal(incoming[0].evidence[0].value, 21)
  const revised = shanHaiPapers([{ ...data, title_en: 'New title', doi: '10.1234/abc' }])
  const merged = mergePapers(revised, incoming)
  assert.equal(merged.length, 1)
  assert.deepEqual(merged[0].locations, [{ page: 4, si: true }])
  assert.equal(mergePapers(merged, [{ ...merged[0], doi: '10.1234/other' }]).length, 2)
})

test('Atlas cache reads legacy rows and applies ID deltas without losing neighbors', () => {
  const old = Array.from({ length: 1000 }, (_, i) => ({
    id: 'record' + String(i).padStart(4, '0'),
    pce: i % 20,
  }))
  const manifest = { records: old.length }
  assert.equal(readDevices(old, manifest).grouped, false)
  const groups = deviceGroups(old)
  assert.ok(groups.length <= 256)
  const memory = new Map(groups.map((group) => [group.id, group]))
  assert.deepEqual(readDevices([...memory.values()], manifest).rows, old)
  const next = [{ ...old[0], pce: 12 }, ...old.slice(2), { id: 'record9999', pce: 13 }]
  const patch = deviceGroups(next, deltaRows(old, next))
  assert.ok(patch.length > 0 && patch.length <= 3)
  for (const group of patch) {
    if (!group.devices.length) memory.delete(group.id)
    else memory.set(group.id, group)
  }
  assert.deepEqual(readDevices([...memory.values()], manifest).rows, next)
  assert.equal(readDevices([...memory.values()], { records: 101 }), null)
  assert.equal(deviceGroups([], deltaRows([{ id: 'single' }], []))[0].devices.length, 0)
})
