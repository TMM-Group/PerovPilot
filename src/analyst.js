// PerovPilot local analysis. No network access.
import { ensemble, explain } from './ensembles.js'
function splitRow(line, delimiter, rowNumber) {
  if (!delimiter) return line.trim().split(/\s+/)
  let quoted = false,
    field = ''
  const row = []
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (c === delimiter && !quoted) {
      row.push(field.trim())
      field = ''
    } else field += c
  }
  if (quoted) throw Error('Unclosed quote at row ' + rowNumber + '. Use one record per line.')
  row.push(field.trim())
  return row
}

function tableRows(text) {
  if (typeof text !== 'string' || text.length > 8_000_000) throw Error('Provide a CSV under 8 MB.')
  const lines = text
    .trim()
    .split(/\r\n?|\n/)
    .filter((s) => s.trim() && !/^\s*#/.test(s))
  if (lines.length < 2 || lines.length > 50001)
    throw Error('Expected at least two lines and at most 50,000 data rows.')
  const sep = ['\t', ';', ','].find((d) => splitRow(lines[0], d, 1).length > 1)
  const width = splitRow(lines[0], sep, 1).length
  if (width < 2 || width > 256) throw Error('Expected 2–256 columns.')
  return lines.map((s, i) => {
    const row = splitRow(s, sep, i + 1)
    if (row.length !== width) throw Error('Inconsistent column count at row ' + (i + 1) + '.')
    return row
  })
}

function columnNames(row) {
  if (row.some((x) => !x) || new Set(row.map((x) => x.toLowerCase())).size !== row.length)
    throw Error('Every CSV column needs a unique, nonempty name.')
  return row
}

export function csvHeaders(text) {
  return columnNames(tableRows(text)[0])
}

function numericField(s) {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(Number(s))
}

function readNumber(s, row, name) {
  if (!numericField(s))
    throw Error('Missing or invalid ' + name + ' at row ' + row + '. Use a decimal point.')
  return Number(s)
}

function jvColumn(name) {
  const key = name
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s_\-−()\[\]{}^/·.]/gu, '')
  const v = key.replace(/^(voltage|bias|电压|v)/, '')
  if (key !== v && ['', 'v', 'mv'].includes(v)) return { axis: 'v', scale: v === 'mv' ? 0.001 : 1 }
  if (key === 'mv') return { axis: 'v', scale: 0.001 }
  const j = key.replace(/^(currentdensity|photocurrentdensity|电流密度|j|current|电流|i)/, '')
  const units = { macm2: 1, acm2: 1000, μacm2: 0.001, uacm2: 0.001, am2: 0.1, mam2: 0.0001 }
  if (!j && /^(currentdensity|photocurrentdensity|电流密度|j)$/.test(key)) return { axis: 'j', scale: 1 }
  if (Object.hasOwn(units, j)) return { axis: 'j', scale: units[j] }
  return null
}

/** Read one ordered illuminated sweep. Return V and output-positive mA/cm². */
export function parseJV(text) {
  const rows = tableRows(text)
  let iv = 0,
    ij = 1,
    sv = 1,
    sj = 1,
    offset = 1
  if (!rows[0].every(numericField)) {
    const cols = columnNames(rows.shift()).map(jvColumn)
    if (['v', 'j'].some((a) => cols.filter((c) => c?.axis === a).length !== 1))
      throw Error(
        'Use one voltage and one current-density column, e.g. Voltage (V),Current density (mA/cm²).',
      )
    iv = cols.findIndex((c) => c?.axis === 'v')
    ij = cols.findIndex((c) => c?.axis === 'j')
    sv = cols[iv].scale
    sj = cols[ij].scale
    offset = 2
  } else if (rows[0].length !== 2) throw Error('Headerless J–V data must have exactly two columns.')
  return normalizedSweep(
    rows.map((r, i) => ({
      v: readNumber(r[iv], i + offset, 'voltage') * sv,
      j: readNumber(r[ij], i + offset, 'current density') * sj,
    })),
  ).curve
}

function normalizedSweep(points) {
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.some((p) => !Number.isFinite(p?.v) || !Number.isFinite(p?.j))
  )
    throw Error('Expected at least two finite J–V pairs.')
  const ordered = points.slice()
  if (ordered[0].v > ordered.at(-1).v) ordered.reverse()
  let jsc
  const roots = []
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i - 1],
      b = ordered[i]
    if (a && a.v >= b.v)
      throw Error(
        'Provide one monotonic sweep. Separate forward and reverse scans and remove duplicate voltages.',
      )
    if (b.v === 0) jsc = b.j
    if (b.j === 0) roots.push(b.v)
    if (a && a.v < 0 && b.v > 0) jsc = a.j - (a.v * (b.j - a.j)) / (b.v - a.v)
    if (a && a.j * b.j < 0) roots.push(a.v - (a.j * (b.v - a.v)) / (b.j - a.j))
  }
  if (!Number.isFinite(jsc) || !jsc) throw Error('The sweep must include or bracket V = 0 with nonzero Jsc.')
  if (roots.length !== 1 || !Number.isFinite(roots[0]) || !roots[0])
    throw Error('The sweep must include or bracket a single nonzero Voc (J = 0).')
  const sv = Math.sign(roots[0]),
    sj = Math.sign(jsc)
  if (sv < 0) ordered.reverse()
  const curve = ordered.map(({ v, j }) => ({ v: v * sv || 0, j: j * sj || 0 }))
  return { curve, jsc: Math.abs(jsc), voc: Math.abs(roots[0]) }
}

/** Piecewise-linear J(V) with exact maximization of each quadratic power segment. */
export function metrics(points, pin = 100) {
  if (!Number.isFinite(pin) || pin <= 0) throw Error('Incident power must be positive, in mW/cm².')
  const { curve, jsc, voc } = normalizedSweep(points)
  const active = [{ v: 0, j: jsc }, ...curve.filter((p) => p.v > 0 && p.v < voc), { v: voc, j: 0 }]
  let pmax = 0,
    vmp = 0,
    jmp = 0
  for (let i = 1; i < active.length; i++) {
    const a = active[i - 1],
      b = active[i],
      m = (b.j - a.j) / (b.v - a.v)
    const v = m < 0 ? Math.max(a.v, Math.min(b.v, (a.v - a.j / m) / 2)) : b.v
    const j = a.j + m * (v - a.v)
    if (v * j > pmax) {
      pmax = v * j
      vmp = v
      jmp = j
    }
  }
  const ff = (100 * pmax) / (voc * jsc),
    pce = (100 * pmax) / pin
  if (![ff, pce].every(Number.isFinite))
    throw Error('Invalid power response. Check voltage and current units.')
  const warnings = []
  if (active.length < 10) warnings.push('Sparse sweep. MPP depends on interpolation.')
  if (ff > 100 || pce > 100)
    warnings.push('FF or PCE exceeds 100%. Verify units, illumination and scan quality.')
  return { voc, jsc, ff, pce, vmp, jmp, pmax, pin, warnings }
}

/** Area-normalized single-diode cell. jph in mA/cm², j0 in A/cm², Rs/Rsh in Ω cm². */
export function simulateDiode({ jph = 24, j0 = 1e-12, n = 1.4, rs = 2, rsh = 3000, temp = 300 } = {}) {
  if (
    ![jph, j0, n, rs, rsh, temp].every(Number.isFinite) ||
    jph <= 0 ||
    j0 <= 0 ||
    n <= 0 ||
    rs < 0 ||
    rsh <= 0 ||
    temp <= 0
  )
    throw Error('Use finite positive diode parameters. Series resistance may also be zero.')
  const light = jph / 1000,
    vt = n * temp * 8.617333262145e-5
  const output = (x) => light - j0 * Math.expm1(x / vt) - x / rsh
  const ideal = vt * Math.log1p(light / j0)
  if (!(ideal > 0) || !Number.isFinite(ideal)) throw Error('Diode parameters exceed the numerical range.')
  // Both residuals decrease with internal junction voltage x. Bisection avoids
  // unstable Newton steps near the exponential knee and includes the ideal Rs=0 case.
  const root = (lo, hi, f) => {
    for (let k = 0; k < 64; k++) {
      const mid = (lo + hi) / 2
      if (f(mid) > 0) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  const voc = root(0, Math.min(ideal, rsh * light), output)
  return Array.from({ length: 201 }, (_, i) => {
    const v = voc * (i / 200)
    if (i === 200) return { v, j: 0 }
    const x = rs === 0 ? v : root(v, voc, (u) => v - u + rs * output(u))
    const j = 1000 * output(x)
    if (!Number.isFinite(j) || j <= 0)
      throw Error('Could not resolve the diode current for these parameters.')
    return { v, j }
  })
}

function seededAnalystRng(seed) {
  let state = seed
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Artificial benchmark only. Deliberately includes within-batch correlation. */
export function demoCSV() {
  const rnd = seededAnalystRng(283)
  const rows = ['batch,thickness_nm,temperature_K,Rs_ohm_cm2,lifetime_ns,PCE']
  for (let batch = 1; batch <= 12; batch++) {
    const offset = 0.9 * (rnd() - 0.5)
    for (let i = 0; i < 6; i++) {
      const d = 380 + Math.round(260 * rnd()),
        t = 290 + Math.round(35 * rnd())
      const rs = Math.round((0.6 + 3 * rnd()) * 100) / 100,
        tau = 35 + Math.round(185 * rnd())
      const y =
        20 +
        0.006 * (d - 500) -
        0.055 * (t - 300) -
        0.85 * (rs - 2) +
        0.012 * (tau - 120) +
        offset +
        0.5 * (rnd() - 0.5)
      rows.push(['B' + batch, d, t, rs, tau, y.toFixed(3)].join(','))
    }
  }
  return rows.join('\n')
}

function makeFolds(groups, count) {
  const unique = [...groups.values()]
  const random = seededAnalystRng(37)
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor((i + 1) * random())
    ;[unique[i], unique[j]] = [unique[j], unique[i]]
  }
  const folds = Array.from({ length: count }, () => [])
  for (const group of unique.sort((a, b) => b.length - a.length)) {
    const smallest = folds.reduce((a, b) => (a.length <= b.length ? a : b))
    for (const row of group) smallest.push(row)
  }
  return folds
}

// Positive lambda gives a positive definite system even for collinear inputs.
// Cholesky factorization, followed by forward and backward substitution.
function solveRidge(matrix, rhs) {
  const p = rhs.length
  for (let i = 0; i < p; i++) {
    for (let j = 0; j <= i; j++) {
      let v = matrix[i][j]
      for (let k = 0; k < j; k++) v -= matrix[i][k] * matrix[j][k]
      if (j === i && !(v > 0))
        throw Error('Ill-conditioned regression. Increase lambda or reduce correlated features.')
      matrix[i][j] = i === j ? Math.sqrt(v) : v / matrix[j][j]
    }
    for (let j = 0; j < i; j++) rhs[i] -= matrix[i][j] * rhs[j]
    rhs[i] /= matrix[i][i]
  }
  for (let i = p - 1; i >= 0; i--) {
    for (let j = i + 1; j < p; j++) rhs[i] -= matrix[j][i] * rhs[j]
    rhs[i] /= matrix[i][i]
  }
  return rhs
}

function fitRidge(x, y, rows, lambda) {
  const d = x[0].length,
    means = Array(d).fill(0),
    scales = Array(d).fill(0)
  const ymean = rows.reduce((sum, k) => sum + y[k], 0) / rows.length
  let count = 0
  for (const k of rows) {
    count++
    for (let a = 0; a < d; a++) means[a] += (x[k][a] - means[a]) / count
  }
  for (const k of rows) for (let a = 0; a < d; a++) scales[a] += (x[k][a] - means[a]) ** 2
  for (let a = 0; a < d; a++) scales[a] = Math.sqrt(scales[a] / rows.length)
  const gram = Array.from({ length: d }, () => Array(d).fill(0)),
    rhs = Array(d).fill(0)
  for (const k of rows) {
    const z = x[k].map((v, j) => (scales[j] ? (v - means[j]) / scales[j] : 0))
    for (let i = 0; i < d; i++) {
      rhs[i] += z[i] * (y[k] - ymean)
      for (let j = 0; j <= i; j++) gram[i][j] += z[i] * z[j]
    }
  }
  for (let i = 0; i < d; i++) gram[i][i] += lambda
  const weights = solveRidge(gram, rhs)
  const slopes = weights.map((w, i) => (scales[i] ? w / scales[i] : 0))
  const intercept = slopes.reduce((a, w, i) => a - w * means[i], ymean)
  if (![...slopes, intercept].every(Number.isFinite)) throw Error('Numerical overflow. Check the data scale.')
  return {
    intercept,
    weights,
    slopes,
    scales,
    predict: (row) => row.reduce((y, v, i) => y + (v - means[i]) * slopes[i], ymean),
  }
}

const defaultGroup = /^(?:batch|study|paper|publication|source|doi|group|批次|文献|来源)(?:[ _-]?id|编号)?$/i
const identifier =
  /^(?:id|index|sample|device|name|material|formula|date|样品|器件|组分|材料|日期)(?:[ _-]?id|编号)?$/i

export function trainingDefaults(text) {
  const headers = csvHeaders(text)
  const target = headers.find((h) => /^(?:pce\b|pce_|efficiency|转换效率|效率)/i.test(h)) || headers.at(-1)
  const group = headers.length > 2 ? headers.find((h) => h !== target && defaultGroup.test(h)) || '' : ''
  const features = headers
    .filter(
      (h) =>
        h !== target &&
        h !== group &&
        !identifier.test(h) &&
        !defaultGroup.test(h) &&
        !/^(?:v_?oc|j_?sc|ff|p_?max|fill.?factor)(?:\b|_)/i.test(h),
    )
    .slice(0, 24)
  return { headers, target, group, features, folds: 5, lambda: 1 }
}

export function compareCSV(text, target, features, options = {}) {
  return ['ridge', 'forest', 'boost']
    .map((method) => trainCSV(text, target, features, { ...options, method }))
    .sort((a, b) => a.mae - b.mae)
}

/** OOF errors are on unseen rows. Reported coefficients come from a final fit on all rows. */
export function trainCSV(text, target, features, options = {}) {
  const { lambda = 1, folds = 5, group = '', method = 'ridge' } = options
  if (!['ridge', 'forest', 'boost'].includes(method)) throw Error('Unknown regression method.')
  const data = tableRows(text),
    headers = columnNames(data.shift())
  if (!Number.isFinite(lambda) || lambda <= 0) throw Error('Use a positive ridge penalty.')
  if (!Number.isInteger(folds) || folds < 2 || folds > 10) throw Error('Choose 2–10 folds.')
  if (data.length < 4) throw Error('Provide at least four labeled rows.')
  if (
    !Array.isArray(features) ||
    !features.length ||
    features.length > 24 ||
    new Set(features).size !== features.length
  )
    throw Error('Choose 1–24 distinct numeric features.')
  if (features.includes(target) || (group && (features.includes(group) || group === target)))
    throw Error('Target, group and predictors must be separate columns.')
  if ([target, ...features, ...(group ? [group] : [])].some((c) => !headers.includes(c)))
    throw Error('Unknown CSV column.')
  const columns = features.map((s) => headers.indexOf(s)),
    yi = headers.indexOf(target),
    gi = headers.indexOf(group)
  const n = data.length,
    groups = new Map(),
    actual = [],
    x = []
  data.forEach((row, i) => {
    const key = group ? row[gi] : i
    if (key === '') throw Error('Missing group ID at row ' + (i + 2) + '.')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
    actual.push(readNumber(row[yi], i + 2, target))
    x.push(columns.map((j) => readNumber(row[j], i + 2, headers[j])))
  })
  if (groups.size < 2) throw Error('At least two distinct groups are required.')
  const splits = makeFolds(groups, Math.min(folds, groups.size)),
    predicted = Array(n)
  const indices = actual.map((_, i) => i)
  const fit = (rows) =>
    method === 'ridge'
      ? fitRidge(x, actual, rows, lambda)
      : ensemble(x, actual, rows, method, seededAnalystRng(173))
  for (const heldOut of splits) {
    const excluded = new Set(heldOut)
    const model = fit(indices.filter((i) => !excluded.has(i)))
    for (const i of heldOut) predicted[i] = model.predict(x[i])
  }
  const mu = actual.reduce((a, b) => a + b, 0) / n
  const total = actual.reduce((s, v) => s + (v - mu) ** 2, 0)
  const rss = actual.reduce((s, v, i) => s + (v - predicted[i]) ** 2, 0)
  const mae = actual.reduce((s, v, i) => s + Math.abs(v - predicted[i]), 0) / n
  if (![total, rss, mae].every(Number.isFinite)) throw Error('Numerical overflow. Rescale extreme inputs.')
  const r2 = total > 0 && actual.some((v) => v !== actual[0]) ? 1 - rss / total : null
  const model = fit(indices)
  const coefficients =
    model.slopes &&
    features.map((feature, i) => ({
      feature,
      value: model.slopes[i],
      standardized: model.weights[i],
    }))
  const warnings = []
  if (!group) warnings.push('Row-wise validation. Group related devices by study or batch to avoid leakage.')
  if (r2 === null) warnings.push('Constant target. R² is undefined.')
  if (model.scales?.includes(0)) warnings.push('Constant features receive zero weight.')
  if (
    /pce|efficiency|效率/i.test(target) &&
    features.some((s) => /v_?oc|j_?sc|\bff\b|fill.?factor|p_?max|pce|efficiency|效率/i.test(s))
  )
    warnings.push('Measured outputs may reveal the target directly. Review features for leakage.')
  return {
    n,
    features,
    target,
    group: group || null,
    folds: splits.length,
    method,
    shap: explain(model, x, features, seededAnalystRng(317)),
    lambda: method === 'ridge' ? lambda : undefined,
    r2,
    rmse: Math.sqrt(rss / n),
    mae,
    actual,
    predicted,
    coefficients,
    intercept: model.intercept,
    warnings,
  }
}
