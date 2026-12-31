import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzePOSCAR, examplePOSCAR } from '../src/atom.js'
import { reducedFormula } from '../src/atomStructures.js'
import { buildCrystal, projectCrystal, initialView } from '../src/atomView.js'
import { palettes } from '../src/crystalPalette.js'
import { crystalSVG } from '../src/crystalDrawing.js'
import {
  libraryPOSCAR,
  localMPAvailable,
  localPOSCAR,
  mpQuery,
  mpResults,
  mpScript,
  mpURL,
  queryLocal,
  searchMP,
  sourceLink,
} from '../src/structureSources.js'

test('Every offline structure has a traceable ID and round-trips its composition and cell', () => {
  const ids = new Set()
  for (const [source, count] of Object.entries({ halide: 53, oxide: 95, nitride: 12, jarvis: 1099 })) {
    const rows = queryLocal(source)
    assert.equal(rows.length, count)
    for (const r of rows) {
      assert.ok(!ids.has(r.id))
      ids.add(r.id)
      const url = new URL(sourceLink(source, r))
      assert.equal(url.hostname, r.layer ? 'www.ctcms.nist.gov' : 'alexandria.icams.rub.de')
      assert.ok(url.pathname.includes(r.id))
      const cell = analyzePOSCAR(localPOSCAR(r))
      assert.ok(cell.title.includes(r.id))
      assert.equal(cell.sites.length, r.nsites)
      assert.ok(cell.volume > 0)
      assert.equal(reducedFormula(cell.formula), reducedFormula(r.formula))
      assert.ok(r.group >= 1 && r.group <= 230)
    }
  }
})

test('Library matches formulas in different orders, aliases, unicode subscripts and exact IDs', () => {
  assert.equal(queryLocal('wmd').length, 20)
  assert.equal(queryLocal('wmd', 'CH3NH3PbI3').length, 4)
  assert.deepEqual(queryLocal('wmd', 'MAPbI₃'), queryLocal('wmd', 'CH6NPbI3'))
  assert.equal(queryLocal('jarvis', 'MoS₂').length, 2)
  assert.equal(queryLocal('jarvis', 'jvasp-664')[0].formula, 'MoS2')
  assert.equal(queryLocal('halide', 'Cs2AgBiBr6')[0].formula, 'Cs2AgBiBr6')
  assert.equal(queryLocal('oxide', 'BaO3Ti')[0].formula, 'BaTiO3')
  assert.equal(queryLocal('nitride', 'N6W2La2')[0].formula, 'LaWN3')
  assert.deepEqual(queryLocal('oxide', 'invalid entry'), [])
})

test('Only the pinned index can fetch WMD files and mismatched content is rejected', async () => {
  const row = queryLocal('wmd', 'MAPbI3')[0]
  const get = async (url, options) => {
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/WMD-group\/hybrid-perovskites\/[0-9a-f]{40}\//)
    assert.ok(url.endsWith(row.path))
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    return new Response(examplePOSCAR)
  }
  await assert.rejects(libraryPOSCAR(row, get), /structure/)
  await assert.rejects(libraryPOSCAR({ ...row, path: '../other' }, get), /structure/)
  const cs = queryLocal('wmd', 'CsSnI3').find((r) => r.nsites === 5)
  const text = examplePOSCAR.replaceAll('Pb', 'Sn')
  assert.equal(analyzePOSCAR(await libraryPOSCAR(cs, async () => new Response(text))).formula, 'CsSnI3')
})

test('Slab tiling preserves the vacuum and the source positions while displaying a single contiguous sheet', () => {
  const row = queryLocal('jarvis', 'JVASP-664')[0]
  const cell = { ...analyzePOSCAR(localPOSCAR(row)), layer: true }
  const original = structuredClone(cell)
  const model = buildCrystal(cell, false, 3)
  assert.equal(model.layerAxis, 2)
  assert.equal(model.atoms.length, 27)
  assert.ok(cell.lengths[2] > 30)
  assert.ok(model.atoms.every((atom) => Math.abs(atom.point[2]) < 2))
  assert.deepEqual(cell, original)
  const permuted = {
    ...cell,
    lattice: [cell.lattice[2], ...cell.lattice.slice(0, 2)],
    lengths: [cell.lengths[2], ...cell.lengths.slice(0, 2)],
    sites: cell.sites.map((s) => ({ ...s, frac: [s.frac[2], ...s.frac.slice(0, 2)] })),
  }
  assert.equal(buildCrystal(permuted, false, 2).layerAxis, 0)
})

const si = {
  material_id: 'mp-149',
  formula_pretty: 'Si',
  symmetry: { number: 227 },
  structure: {
    lattice: {
      matrix: [
        [0, 2.73, 2.73],
        [2.73, 0, 2.73],
        [2.73, 2.73, 0],
      ],
    },
    sites: [
      [0, 0, 0],
      [0.25, 0.25, 0.25],
    ].map((abc) => ({ abc, species: [{ element: 'Si', occu: 1 }] })),
  },
}
test('MP query and standalone script use only validated formulas and IDs', () => {
  assert.deepEqual(mpQuery('MAPbI₃'), { formula: 'CH6NPbI3' })
  assert.deepEqual(mpQuery('FAPbI3'), { formula: 'CH5N2PbI3' })
  assert.deepEqual(mpQuery('mp-149'), { material_ids: 'mp-149' })
  assert.deepEqual(mpQuery('mp-aaaaaaft'), { material_ids: 'mp-aaaaaaft' })
  for (const value of ['https://example.org', 'Si&extra=123', 'mp-149"', 'Si\n";exit()', ''])
    assert.throws(() => mpScript(value), /formula/)
  const script = mpScript('mp-149')
  assert.ok(script.includes(mpURL('mp-149')))
  assert.match(script, /getpass\.getpass/)
  assert.match(script, /NoRedirect/)
})
test('MP direct key is limited to the fixed official header, with no redirects or credentials', async () => {
  const token = 'example'.padEnd(32, '0')
  const get = async (url, opts) => {
    const parsed = new URL(url)
    assert.equal(parsed.origin, 'https://api.materialsproject.org')
    assert.equal(parsed.pathname, '/materials/summary/')
    assert.equal(parsed.searchParams.get('material_ids'), 'mp-149')
    assert.equal(parsed.searchParams.get('_fields'), 'material_id,formula_pretty,structure,symmetry')
    assert.equal(opts.headers['X-API-KEY'], token)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.cache, 'no-store')
    assert.equal(opts.referrerPolicy, 'no-referrer')
    assert.ok(!url.includes(token))
    return Response.json({ data: [si] })
  }
  const [row] = await searchMP('mp-149', token, false, get)
  assert.equal(row.group, 227)
  assert.equal(row.id, 'mp-149')
  assert.equal(analyzePOSCAR(row.text).sites.length, 2)
  assert.ok(!row.text.includes(token))
  await assert.rejects(searchMP('Si', '', false, get), /^Error: key$/)
  await assert.rejects(
    searchMP('Si', token, false, () => {
      throw Error(token)
    }),
    /^Error: network$/,
  )
  await assert.rejects(
    searchMP('Si', token, false, () => new Response(token, { status: 401 })),
    /^Error: key$/,
  )
})
test('MP relay is restricted to loopback, and JSON import skips malformed structures', async () => {
  for (const x of ['http://127.0.0.1:8765', 'http://[::1]:8765', 'http://localhost:8765'])
    assert.equal(localMPAvailable(new URL(x)), true)
  for (const x of ['https://localhost.example.org:8765', 'https://example.org', 'http://localhost:9000'])
    assert.equal(localMPAvailable(new URL(x)), false)
  const out = await mpResults([
    si,
    { ...si, material_id: ['mp-149'] },
    { ...si, structure: {} },
    { ...si, material_id: '../other' },
  ])
  assert.equal(out.length, 1)
  assert.deepEqual(await mpResults(si), out)
  assert.deepEqual(await mpResults({ data: [] }), [])
  await assert.rejects(mpResults(new Array(1001).fill(si)), /structure/)
  await assert.rejects(mpResults([{}]), /structure/)
})
test('Palette presets preserve editable element colors and distinct bond styles in SVG', () => {
  assert.equal(palettes.Jmol.O, '#ff0d0d')
  assert.equal(palettes.VESTA.O, '#fe0300')
  const model = buildCrystal(analyzePOSCAR(examplePOSCAR))
  const frame = projectCrystal(model, initialView, 1, 600, 440)
  const render = (palette) =>
    crystalSVG(
      model,
      frame,
      { width: 600, height: 440 },
      { palette, picks: [], colors: { ...palettes[palette], Cs: '#aabbee' }, style: 'sticks' },
    )
  const jmol = render('Jmol'),
    vesta = render('VESTA')
  assert.match(jmol, /#aabbee/)
  assert.match(vesta, /#aabbee/)
  assert.equal(jmol.match(/<line /g).length, vesta.match(/<line /g).length * 2)
})
