import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseJV, metrics, simulateDiode, trainCSV, csvHeaders, demoCSV } from '../src/analyst.js'

function close(actual, expected, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) < eps, `${actual} != ${expected}`)
}

test('JV converts mV and A/cm², reverses scan and output current sign', () => {
  const c = parseJV('\uFEFFVoltage [mV];Current density (A cm⁻²)\r\n1000;0\r\n500;-0.010\r\n0;-0.020\r\n')
  assert.deepEqual(c, [
    { v: 0, j: 20 },
    { v: 0.5, j: 10 },
    { v: 1, j: 0 },
  ])
})
test('JV handles Chinese labels, column order, delimiters and reversed voltage', () => {
  const c = parseJV('电流密度 (mA/cm²)\t电压 (V)\tScan\n20\t0\t1\n0\t-1\t2')
  assert.deepEqual(c, [
    { v: 0, j: 20 },
    { v: 1, j: 0 },
  ])
  close(metrics(parseJV('# Test curve\n0 20\n1 0')).ff, 25)
  close(metrics(parseJV('V,J_A_m2\n0,200\n1,0')).jsc, 20)
})
test('metrics interpolates both crossings and locates MPP inside a segment', () => {
  const m = metrics(
    [
      { v: -0.1, j: -22 },
      { v: 0.3, j: -14 },
      { v: 1.1, j: 2 },
    ],
    50,
  )
  for (const [key, value] of Object.entries({ voc: 1, jsc: 20, vmp: 0.5, jmp: 10, pmax: 5, pce: 10, ff: 25 }))
    close(m[key], value)
})
test('invalid physical input, malformed data and mixed sweeps fail explicitly', () => {
  for (const text of [
    'V,J\n0,\n1,0',
    '0,20\n1,0\n0,20',
    'V,I (mA)\n0,20\n1,0',
    '0,20\n1,10',
    '0,20\n0.5,-1\n0.6,1\n1,0',
    '0,20\n0,19\n1,0',
    'V [kV], J\n0,20\n1,0',
    'V,J\n0,x\n1,0',
    '0.1,20\n1,0',
  ])
    assert.throws(() => parseJV(text))
  assert.throws(() =>
    metrics(
      [
        { v: 0, j: 10 },
        { v: 1, j: 0 },
      ],
      0,
    ),
  )
  for (const opts of [{ j0: 0 }, { jph: NaN }, { rs: -1 }, { rsh: 0 }, { temp: 0 }, { n: -1 }])
    assert.throws(() => simulateDiode(opts))
})
test('finite series and shunt curve satisfies implicit single diode equation', () => {
  const c = simulateDiode()
  assert.equal(c.length, 201)
  for (const { v, j } of c) {
    const x = v + (j / 1000) * 2
    close(j / 1000, 0.024 - 1e-12 * Math.expm1(x / (1.4 * 300 * 8.617333262145e-5)) - x / 3000, 1e-11)
  }
  const m = metrics(c)
  assert.ok(m.pce > 14 && m.pce < 23)
  assert.ok(metrics(simulateDiode({ rs: 6 })).ff < m.ff)
  assert.ok(metrics(simulateDiode({ rsh: 500 })).ff < m.ff)
})
test('ideal device agrees with analytical Voc and Jsc', () => {
  const m = metrics(simulateDiode({ rs: 0, rsh: 1e14, n: 1, temp: 300, j0: 1e-14 }))
  close(m.voc, 300 * 8.617333262145e-5 * Math.log1p(0.024 / 1e-14))
  close(m.jsc, 24)
})
test('ridge regression produces deterministic held-out predictions and a separate refit', () => {
  const data = demoCSV(),
    headers = csvHeaders(data)
  assert.deepEqual(headers, ['batch', 'thickness_nm', 'temperature_K', 'Rs_ohm_cm2', 'lifetime_ns', 'PCE'])
  const run = () => trainCSV(data, 'PCE', headers.slice(1, -1), { group: 'batch' })
  const out = run()
  assert.deepEqual(out, run())
  assert.equal(out.actual.length, out.n)
  assert.equal(out.predicted.length, out.n)
  assert.equal(out.coefficients.length, 4)
  assert.ok(out.r2 > 0.5 && out.r2 < 1)
  assert.ok(out.rmse >= out.mae)
  assert.ok(out.coefficients[2].value < 0)
})
test('group split prevents leakage of held-out labels and standardizes within each fold', () => {
  const d = 'batch,x,y\na,0,0\na,2,2\nb,4,101\nb,100,101'
  const fit = trainCSV(d, 'y', ['x'], { group: 'batch', folds: 2, lambda: 1 })
  close(fit.predicted[0], 101)
  close(fit.predicted[1], 101)
  // Train x=(0,2), y=(0,2), standardized x=(-1,+1). Slope = 2/(2+1).
  close(fit.predicted[2], 3)
  close(fit.predicted[3], 67)
})
test('ML rejects invalid headers, duplicate target, grouped ID leakage and missing values', () => {
  const d = 'x,id,y\n1,1,1\n2,1,2\n3,2,3\n4,3,4'
  assert.throws(() => csvHeaders('x,x\n1,2'))
  for (const args of [
    ['y', ['y']],
    ['y', ['x', 'x']],
    ['y', ['id'], { group: 'id' }],
    ['y', ['z']],
    ['y', ['x'], { lambda: 0 }],
  ])
    assert.throws(() => trainCSV(d, ...args))
  assert.throws(() => trainCSV(d.replace('1,1,1', ',1,1'), 'y', ['x']))
})
