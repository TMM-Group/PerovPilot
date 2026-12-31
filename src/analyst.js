// PerovPilot local analysis. No network access.
import { ensemble, explain } from './ensembles.js'
import { am15g } from './am15g.js'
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

// Interpret explicit physical headers first. Numeric-only files use the units shown in the import form.
function traceHeaders(row, kind, mode, hours) {
  const header = columnNames(row).map((s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s_()\[\]{}·]/gu, ''),
  )
  const eqe = kind === 'eqe'
  const re = eqe
    ? /^(?:wavelength|λ|wl|波长|nm)(nm)?$/
    : /^(?:(?:time|elapsedtime|elapsed|duration|时间|时长|t)(?=h|min|s|d|小时|秒|分钟|天|$))?(hours?|h|hrs?|minutes?|min|s|seconds?|sec|d|days?|小时|秒|分钟|天)?$/
  const x = header.map((h, i) => (re.test(h) ? i : -1)).filter((i) => i >= 0)
  if (x.length !== 1)
    throw Error(eqe ? 'Use one wavelength column in nm.' : 'Use one time column in h, min, s or days.')
  const xunit = re.exec(header[x[0]])[1]
  if (!eqe && xunit)
    hours = /^s|秒/.test(xunit) ? 1 / 3600 : /^m|分钟/.test(xunit) ? 1 / 60 : /^d|天/.test(xunit) ? 24 : 1
  const choices = []
  for (const [i, h] of header.entries()) {
    const match = eqe
      ? /^(?:eqe|externalquantumefficiency|外量子效率)(%|fraction|0[-–]1|1)?$/.exec(h)
      : /^(pce|efficiency|效率|转换效率|光电转换效率|retention|保持率|pce保持率|normalizedpce|pceretention|归一化效率|pce\/pce0)(%|fraction|0[-–]1|1)?$/.exec(
          h,
        )
    if (!match) continue
    const unit = match.at(-1)
    const field = eqe
      ? 'eqe'
      : /^(pce|efficiency|效率|转换效率|光电转换效率)$/.test(match[1])
        ? 'pce'
        : 'retention'
    const scale = unit ? (unit === '%' ? 1 : 100) : mode.endsWith('-fraction') ? 100 : 1
    choices.push({ field, scale, i })
  }
  const options = choices.length > 1 ? choices.filter((c) => c.field === mode.split('-')[0]) : choices
  if (options.length !== 1) throw Error(eqe ? 'Use one EQE column.' : 'Use one PCE or retention column.')
  return { ix: x[0], iy: options[0].i, hours, field: options[0].field, scale: options[0].scale }
}

// Jsc in mA/cm² over measured wavelengths only. Split at both sets of knots and
// apply Simpson's rule to the cubic λ × irradiance × EQE on each interval.
export function integratedEQE(curve, spectrum = am15g) {
  const hc = 1239.8419843320026 // eV nm
  let current = 0,
    first = null,
    last = null
  for (let i = 1, k = 1; i < curve.length && k < spectrum.length; ) {
    const a = curve[i - 1],
      b = curve[i],
      [l, p] = spectrum[k - 1],
      [r, q] = spectrum[k]
    const lo = Math.max(a.v, l),
      hi = Math.min(b.v, r)
    if (lo < hi) {
      first ??= lo
      last = hi
      const value = (nm) =>
        nm * (p + ((q - p) * (nm - l)) / (r - l)) * (a.j + ((b.j - a.j) * (nm - a.v)) / (b.v - a.v))
      current += ((hi - lo) * (value(lo) + 4 * value((lo + hi) / 2) + value(hi))) / 6
    }
    if (b.v <= r) i++
    if (b.v >= r) k++
  }
  return { jsc: first === null ? null : current / (1000 * hc), first, last }
}

export function analyzeTrace(text, kind, mode = kind === 'eqe' ? 'eqe' : 'pce', hours = 1) {
  const eqe = kind === 'eqe'
  if (
    !['age', 'eqe'].includes(kind) ||
    !(eqe ? /^eqe(-fraction)?$/ : /^(pce|retention)(-fraction)?$/).test(mode) ||
    ![1, 24, 1 / 60, 1 / 3600].includes(hours)
  )
    throw Error('Invalid curve type or unit.')
  const rows = tableRows(text)
  const numeric = rows[0].every(numericField)
  if (numeric && rows[0].length !== 2) throw Error('Headerless data must have exactly two columns.')
  const spec = numeric
    ? { ix: 0, iy: 1, hours, field: mode.split('-')[0], scale: mode.endsWith('-fraction') ? 100 : 1 }
    : traceHeaders(rows.shift(), kind, mode, hours)
  if (rows.length < 2) throw Error('Provide at least two samples.')
  const curve = rows.map((row, i) => {
    const v =
      readNumber(row[spec.ix], i + (numeric ? 1 : 2), eqe ? 'wavelength' : 'time') * (eqe ? 1 : spec.hours)
    const j = readNumber(row[spec.iy], i + (numeric ? 1 : 2), spec.field) * spec.scale
    if (
      !Number.isFinite(v) ||
      !Number.isFinite(j) ||
      v < 0 ||
      (eqe && v === 0) ||
      j < 0 ||
      (spec.field !== 'retention' && j > 100)
    )
      throw Error('Check the range and units of both columns.')
    return { v, j }
  })
  if (curve[0].v > curve.at(-1).v) curve.reverse()
  if (curve.some((p, i) => i > 0 && p.v <= curve[i - 1].v))
    throw Error('Use a single monotonic scan without duplicate coordinates.')
  const peak = curve.reduce((a, b) => (b.j > a.j ? b : a))
  const common = {
    curve,
    field: spec.field,
    count: curve.length,
    peak,
    start: curve[0].v,
    end: curve.at(-1).v,
    scale: spec.scale,
  }
  if (eqe) return { ...common, ...integratedEQE(curve) }
  const initial = curve[0].j
  if (!initial) throw Error('Initial efficiency or retention must be positive.')
  const relative = curve.map(({ v, j }) => ({ v, j: (100 * j) / initial }))
  if (!relative.every((p) => Number.isFinite(p.j))) throw Error('Check the range and units of both columns.')
  const at = (value) => {
    const k = relative.findIndex((p) => p.j <= value)
    if (k < 1) return null
    const p = relative[k - 1],
      q = relative[k]
    return p.v - common.start + (q.v - p.v) * ((p.j - value) / (p.j - q.j))
  }
  return { ...common, initial, final: curve.at(-1).j, retention: relative.at(-1).j, t80: at(80), t90: at(90) }
}

export function analysisError(text, t) {
  const errors = [
    [/Sparse sweep/, '采样点较少，最大功率点依赖插值结果。'],
    [/FF or PCE exceeds/, 'FF 或 PCE 超过 100%，请检查单位、光照与扫描质量。'],
    [/under 8 MB/, '请选择小于 8 MB 的 CSV 或 TSV 文件。'],
    [/Unclosed quote/, '存在未闭合的引号，请检查数据行。'],
    [/at most 50,000/, '数据至少两行，最多 50,000 条。'],
    [/Expected 2–256/, '需要 2 到 256 列数据。'],
    [/Inconsistent column/, '各行列数不一致，请检查分隔符。'],
    [/nonempty name/, '列名不能重复或为空。'],
    [/Missing or invalid/, '存在缺失值或非数值，请检查数据和小数点。'],
    [/Use one voltage/, '请提供电压和电流密度两列，例如 V,J。'],
    [/Headerless/, '无表头时仅允许两列数据。'],
    [/monotonic/, '请将正反扫描分开，确保横坐标严格单调且无重复。'],
    [/at least two/, '至少需要两个有效数据点。'],
    [/nonzero Jsc/, '扫描须覆盖 0 V，且短路电流非零。'],
    [/nonzero Voc/, '扫描须覆盖唯一的非零开路电压。'],
    [/Incident power/, '入射功率须大于零，单位为 mW/cm²。'],
    [/Invalid power/, '请检查电压和电流密度单位。'],
    [/wavelength column/, '请提供波长列，单位为 nm。'],
    [/time column/, '请提供时间列，支持小时、分钟、秒或天。'],
    [/EQE column/, '请提供一列 EQE 数据。'],
    [/one PCE or/, '请提供 PCE 或保持率列。'],
    [/range and units/, '请检查坐标和单位。波长须为正，时间和数据须非负，EQE 与 PCE 不超过 100%。'],
    [/Initial efficiency/, '起始效率或保持率须为正数。'],
    [/Ill-conditioned/, '回归矩阵病态。请增大正则化系数或减少相关特征。'],
    [/Numerical overflow/, '计算溢出，请核对数据量级。'],
    [/at least four/, '至少需要 4 行含目标值的数据。'],
    [/distinct numeric/, '请选择 1–24 个不同的数值特征。'],
    [/separate columns/, '目标列、分组列与特征列不能重复。'],
    [/Missing group/, '存在空的分组编号。'],
    [/two distinct groups/, '至少需要两个不同的分组。'],
  ]
  return t(text, errors.find(([re]) => re.test(text))?.[1] || text)
}
