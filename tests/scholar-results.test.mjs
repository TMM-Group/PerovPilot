import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractPaper } from '../src/scholar.js'
import { paperResults, paperSummary, shownValue } from '../src/paperSummary.js'
import { bibliography, geometricRows, plotAxes } from '../src/scholarPDF.js'
import { deviceCSV } from '../src/scholarEvidence.js'

test('prose is grouped by sample and sentence, including a column wrap; no metric borrowed', () => {
  const p = extractPaper([
    'Synthetic cells\nThe control device delivered a PCE of 16.7%, with short-circuit current den-\n\nsity (Jsc) of 19.5 mA/cm2, Voc of 1.10 V and FF of 78%. With X-123, the device delivered a Voc of 1.15 V, a Jsc of 21 mA/cm² and FF of 80% for a PCE of 19.3%. A certified PCE of 18.9% over 0.6 cm².',
    'A certified PCE of 18.9% over 0.6 cm².',
  ])
  const { rows } = paperResults(p)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].metrics.Jsc.value, 19.5)
  assert.equal(rows[1].sample, 'X-123')
  assert.equal(rows[1].metrics.Voc.value, 1.15)
  assert.equal(rows[2].qualifier, 'certified')
  assert.equal(rows[2].area, '0.6 cm²')
  assert.equal(rows[2].metrics.FF, undefined)
  assert.ok(paperSummary(p, 'zh').includes('认证'))
  assert.equal(deviceCSV(p, rows).split('\r\n').length, 4)
})

test('processing and test exposure are separate; retention is not efficiency', () => {
  const p = extractPaper([
    'Synthetic p-i-n cell\nFilms were spin-coated at 2000 rpm for 25 s and then annealed at 105 °C for 15 min. The aged device retained 90% of its initial PCE during MPPT at 70°C in N2 atmosphere for 200 hours. After heating the device to 60°C, 85% PCE was retained. Thermal cycling between −30° and +95°C was performed.',
  ])
  const { rows, process, tests } = paperResults(p)
  assert.equal(rows.length, 0)
  assert.deepEqual(
    process.flatMap((r) => r.entries.filter((e) => e.field === 'Temperature').map((e) => e.value)),
    [105],
  )
  assert.ok(tests.flatMap((r) => r.entries).some((e) => e.field === 'Atmosphere'))
  assert.ok(tests.flatMap((r) => r.entries).some((e) => e.field === 'Retention' && e.value === '85'))
  assert.deepEqual(
    tests.find((e) => e.operation === 'Thermal cycling').entries.map((e) => e.value),
    [-30, 95],
  )
  assert.match(paperSummary(p), /200 h/)
})

test('paired retention is linked to its own temperature', () => {
  const p = extractPaper([
    'Synthetic studies\nDevices retained 95 and 89% of their efficiency after 300 hours of MPPT at 30° and 65°C, respectively.',
  ])
  assert.deepEqual(
    paperResults(p).tests.map((r) => r.entries.map((e) => e.value)),
    [
      ['95', 30, 1080000],
      ['89', 65, 1080000],
    ],
  )
})

test('table layout supports permuted columns, split units, uncertainties and missing values', () => {
  const p = extractPaper([
    'Sample PCE FF Voc Jsc\n(%) (%) (mV) (A/m²)\nFilm A 16.2 ± 0.1 80 1000 203\nFilm B 15.8 79 — 200',
  ])
  const { rows } = paperResults(p)
  assert.equal(rows.length, 2)
  assert.equal(shownValue(rows[0].metrics.PCE), '16.2 ± 0.1%')
  assert.equal(rows[0].metrics.Voc.value, 1)
  assert.equal(rows[0].metrics.Jsc.value, 20.3)
  assert.equal(shownValue(rows[1].metrics.Voc), '—')
  assert.equal(p.documents[0].tables.length, 0)
})

test('expanded layer names retain explicit abbreviations only', () => {
  const p = extractPaper([
    'Glass/indium tin oxide (ITO)/self-assembled phosphonic acid (SAM)/perovskite/transport layer (ETL)/silver (Ag) (Fig. 1).',
  ])
  assert.deepEqual(paperResults(p).stacks[0].layers, ['Glass', 'ITO', 'SAM', 'perovskite', 'ETL', 'Ag'])
})

const item = (str, x, y, width = 8, height = 6, rot = false) => ({
  str,
  width,
  height,
  transform: rot ? [0, height, -height, 0, x, y] : [height, 0, 0, height, x, y],
})
test('first-page byline uses print order; publication date takes precedence over download date', () => {
  const rows = [
    item('Synthetic study of devices', 5, 400, 300, 18),
    item('Jamie Baker1*, Lina Lee2', 5, 380, 150, 9),
    item('A research institute', 5, 355, 120, 9),
  ]
  const info = {
    Subject: 'Science 2019.10:20-30',
    CreationDate: 'D:20240101000000',
    Title: 'Science Journals',
  }
  const meta = bibliography(info, () => null, rows, [
    'Downloaded from a publisher in 2024',
    'Science 10 (100), . DOI: 10.1234/example',
  ])
  assert.equal(meta.year, '2019')
  assert.deepEqual(meta.authors, ['Jamie Baker', 'Lina Lee'])
  assert.equal(meta.doi, '10.1234/example')
  assert.equal(meta.title, 'Synthetic study of devices')
})

test('PDF column order is rebuilt from spatially aligned cells', () => {
  const cells = [item('A', 5, 210), item('B', 5, 190), item('0.9', 55, 210), item('1.1', 55, 190)]
  assert.deepEqual(
    geometricRows(cells).map((r) => r.text),
    ['A 0.9', 'B 1.1'],
  )
})

test('axis assistance requires linear scales in both directions and explicit units', () => {
  const box = [0, 0, 500, 500]
  const items = [item('Voltage (V)', 110, 100, 40), item('Current density (mA cm−2)', 90, 112, 60, 6, true)]
  for (let n = 0; n < 4; n++)
    items.push(item(String(n / 3), 96 + n * 20, 107), item(String(n * 5), 90, 112 + n * 20))
  assert.deepEqual(plotAxes(items, box)[0].limits, { x0: 0, x1: 1, y0: 0, y1: 15 })
  items.at(-1).str = '30'
  assert.equal(plotAxes(items, box).length, 0)
  items.at(-1).str = '15'
  items[0].str = 'Time (s)'
  assert.equal(plotAxes(items, box).length, 0)
})

test('selected formulation preserves an explicit material and dosage without inventing a process temperature', () => {
  const p = extractPaper([
    'Synthetic film\nAfter screening several additives, 0.35 mg/mL q-AB4 of 25,000 molecular weight was used. The specification listed 5 mg/mL. A 2 mg/mL solution was used. The film was tested in a 1 mg/mL environment at 65°C.',
  ])
  const { process } = paperResults(p)
  assert.equal(process.length, 1)
  assert.equal(process[0].material, 'q-AB4')
  assert.equal(process[0].field, 'Concentration')
  assert.equal(process[0].page, 1)
  assert.equal(shownValue(process[0]), '0.35 mg/mL q-AB4')
  assert.match(paperSummary(p, 'zh'), /配方 · 0.35 mg\/mL q-AB4/)
  assert.ok(!process.flatMap((r) => r.entries).some((e) => e.field === 'Temperature'))
})

test('the compact stability summary includes a complete cycling range and paired retention', () => {
  const p = extractPaper([
    'Synthetic film\nThe device retained 92 and 80% of its performance after 200 hours of MPPT at 28° and 62°C, respectively. It underwent thermal cycling (70 cycles, from −35° through +95°C). The target cell retained 90% at 95°C and 80% at −35°C of its initial value after 70 thermal cycles.',
  ])
  assert.match(paperSummary(p), /Thermal cycling · Cycles 70 · -35 °C to \+95 °C/)
  assert.match(paperSummary(p, 'zh'), /热循环 · 循环次数 70 · -35 °C 至 \+95 °C/)
  assert.equal(paperResults(p).process.length, 0)
})
