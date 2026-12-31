import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractPaper, mergePapers, pdfFile } from '../src/scholar.js'
import {
  calibration,
  digitize,
  convertSweep,
  traceColor,
  paperStudy,
  sweepTables,
} from '../src/scholarCurve.js'

test('page-addressed device, stack and processing candidates are kept separate', () => {
  const paper = extractPaper(
    [
      'Synthetic device series\nDOI: 10.1234/synthetic\nThe p–i–n device was glass/ITO/NiOx/FA0.8Cs0.2PbI3/C60/Ag. The band gap is 1.6 eV.',
      '旋涂转速 4,000 rpm，随后在 115 °C 下退火 10 分钟。吸收层厚度为 0.52 μm。光强 1000 W/m²。扫描 0.1 V/s。',
    ],
    'fixture.pdf',
  )
  const get = (key) => paper.evidence.find((x) => x.field === key)
  assert.deepEqual(get('Stack').layers, ['glass', 'ITO', 'NiOx', 'FA0.8Cs0.2PbI3', 'C60', 'Ag'])
  assert.equal(get('Architecture').value, 'p-i-n')
  assert.equal(get('Band gap').value, 1.6)
  assert.deepEqual(
    ['Rotation', 'Temperature', 'Duration', 'Thickness', 'Illumination', 'Scan rate'].map((f) => [
      get(f).value,
      get(f).unit,
      get(f).page,
    ]),
    [
      [4000, 'rpm', 2],
      [115, '°C', 2],
      [600, 's', 2],
      [520, 'nm', 2],
      [100, 'mW/cm²', 2],
      [100, 'mV/s', 2],
    ],
  )
  assert.ok(paper.evidence.every((e) => e.candidate && e.snippet && e.source === 'fixture.pdf'))
  assert.equal(get('Stack').category, 'stack')
  assert.equal(get('Duration').category, 'process')
  assert.equal(get('Thickness').category, 'device')
})

test('photovoltaic summary rows preserve sample IDs and do not generate scans', () => {
  const p = extractPaper([
    'Synthetic table\nSample Jsc (mA cm−2) Voc (mV) FF PCE (%)\nControl A 20 1100 0.8 17.6\nControl B 22 1000 0.75 16.5',
  ])
  assert.equal(p.documents[0].tables.length, 0)
  assert.deepEqual(
    p.evidence.filter((e) => e.sample === 'Control A').map((e) => [e.field, e.value]),
    [
      ['Jsc', 20],
      ['Voc', 1.1],
      ['FF', 80],
      ['PCE', 17.6],
    ],
  )
  assert.equal(p.evidence.filter((e) => e.sample === 'Control B').length, 4)
  const no = extractPaper(['No device here. 75% humidity, 300 nm probe wavelength, 85 °C.\n1 2\n2 3\n3 4'])
  assert.equal(no.documents[0].tables.length, 0)
  assert.equal(no.evidence.length, 0)
})

test('a labelled J–V table is normalized and validated by Analyst with raw provenance', () => {
  const p = extractPaper([
    'Solar study\nDOI: 10.1234/fixture',
    'J–V data\nVoltage [mV] Current density [A/m²]\n0 −210\n800 −180\n1000 0\n\n0 1',
  ])
  const doc = p.documents[0],
    scan = doc.tables[0]
  assert.deepEqual(doc.figurePages, [2])
  assert.equal(scan.points.length, 3)
  const result = paperStudy(p, doc, scan, 100)
  assert.equal(result.kind, 'jv')
  assert.equal(result.metrics.voc, 1)
  assert.equal(result.metrics.jsc, 21)
  assert.ok(Math.abs(result.metrics.pce - 14.4) < 1e-7)
  assert.equal(result.provenance.points[0].y, -210)
  assert.equal(result.provenance.page, 2)
  assert.equal(result.provenance.doi, '10.1234/fixture')
  assert.equal(result.provenance.candidate, true)
  assert.throws(
    () => paperStudy(p, doc, { ...scan, points: [...scan.points, ...scan.points] }, 100),
    /monotonic/,
  )
})

test('raw current requires a positive area and a valid sweep crossing both axes', () => {
  const [scan] = sweepTables('电压 (V),电流 (mA)\n0,2.4\n0.5,2.1\n1,0', 3)
  assert.throws(() => convertSweep(scan), /area/)
  assert.throws(() => convertSweep(scan, -2), /area/)
  assert.equal(paperStudy({}, {}, scan, 100, 0.2).metrics.voc, 1)
  assert.ok(Math.abs(convertSweep(scan, 0.2)[0].j - 12) < 1e-8)
  assert.throws(
    () => paperStudy({}, {}, { ...scan, points: scan.points.map((p) => ({ ...p, y: p.y + 1 })) }, 100, 0.2),
    /Voc/,
  )
})

test('calibration supports nonzero limits, inverts image y, rejects skew and only snaps on request', () => {
  const corners = [
    { x: 10, y: 130 },
    { x: 110, y: 130 },
    { x: 10, y: 10 },
  ]
  const limits = { x0: 0, x1: 1, y0: -5, y1: 25 }
  const scale = calibration(corners, limits)
  const pixels = [
    { x: 11, y: 30 },
    { x: 12, y: 30 },
    { x: 110, y: 109 },
  ]
  assert.deepEqual(digitize(pixels, scale), [
    { x: 0.01, y: 20 },
    { x: 0.02, y: 20 },
    { x: 1, y: 0.25 },
  ])
  assert.deepEqual(digitize(pixels, scale, true), [
    { x: 0, y: 20 },
    { x: 0.02, y: 20 },
    { x: 1, y: 0 },
  ])
  assert.throws(() => calibration(corners, { ...limits, x0: '' }))
  assert.throws(() => calibration(corners, { ...limits, x1: 0 }))
  assert.throws(() => calibration([...corners.slice(0, 2), { x: 42, y: 10 }], limits))
})

test('color trace uses observed pixels only and rejects gray selects', () => {
  const width = 40,
    height = 30,
    data = new Uint8ClampedArray(width * height * 4).fill(255)
  const anchors = [
    { x: 0, y: 29 },
    { x: 39, y: 29 },
    { x: 0, y: 0 },
  ]
  for (let x = 1; x < 25; x++) if (x !== 12) data.set([210, 10, 40, 255], 4 * ((x + 2) * width + x))
  const traced = traceColor({ data, width, height }, { x: 10, y: 12 }, anchors)
  assert.equal(traced.length, 23)
  assert.ok(traced.every((p) => p.y === p.x + 2 && p.x !== 12))
  assert.throws(() => traceColor({ data, width, height }, { x: 0, y: 0 }, anchors), /color/)
})

test('scans without text remain digitizable, merge retains file in memory only', () => {
  const p = extractPaper([''], 'scan.pdf', { allowScans: true })
  assert.equal(p.documents[0].textPages, 0)
  p.documents[0][pdfFile] = { raw: 'private bytes' }
  const saved = JSON.stringify(p)
  assert.ok(!saved.includes('private bytes'))
  const merged = mergePapers([JSON.parse(saved)], [p])
  assert.equal(merged.length, 1)
  assert.equal(merged[0].documents[0][pdfFile].raw, 'private bytes')
})

test('candidate CSV escapes delimiters, quotes and formula prefixes', async () => {
  const { evidenceCSV } = await import('../src/scholarEvidence.js')
  const csv = evidenceCSV({
    source: '=formula.pdf',
    evidence: [{ field: 'Temperature', value: -5, snippet: ' a,b "cold"' }],
  })
  assert.ok(csv.includes(`"'=formula.pdf"`))
  assert.ok(csv.includes(',-5,'))
  assert.ok(csv.includes('" a,b ""cold"""'))
})

test('solvent, atmosphere and spectrum mentions require context', () => {
  const paper = extractPaper([
    'Synthetic protocol\nA precursor solution in DMF and DMSO was kept in a nitrogen atmosphere. MPPT at 65 °C under AM 1.5G.',
    'References to DMF alone.',
  ])
  const fields = paper.evidence.map((e) => e.field)
  assert.equal(fields.filter((f) => f === 'Solvent').length, 2)
  for (const f of ['Atmosphere', 'Spectrum', 'Temperature']) assert.ok(fields.includes(f))
  assert.ok(paper.evidence.every((e) => e.page === 1))
})
