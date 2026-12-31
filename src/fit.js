// Five-parameter single-diode fit in output-positive mA cm⁻². See docs/drift.md.
import { metrics, simulateDiode } from './analyst.js'
import { solveBanded } from './drift.js'

const bounds = [
  [Math.log(0.01), Math.log(200)],
  [Math.log(1e-40), Math.log(1e-3)],
  [0.5, 4],
  [0, 100],
  [Math.log(0.1), Math.log(1e9)],
]
const project = (x) => x.map((v, i) => Math.max(bounds[i][0], Math.min(bounds[i][1], v)))
function decode(x, temp) {
  return { jph: Math.exp(x[0]), j0: Math.exp(x[1]), n: x[2], rs: x[3], rsh: Math.exp(x[4]), temp }
}

// Solve for the internal voltage, including post-Voc and reverse bias points.
// Implicit differentiation gives dJ/dθ at fixed measured terminal voltage.
function current(v, { jph, j0, n, rs, rsh, temp }) {
  const a = n * temp * 8.617333262145e-5
  const dark = j0 * 1000
  const flux = (x) => jph - dark * Math.expm1(x / a) - (1000 * x) / rsh
  let lo = Math.min(0, v),
    hi = Math.max(v, a * Math.log1p(jph / dark))
  if (rs > 0) {
    for (let k = 0; k < 48; k++) {
      const x = (lo + hi) / 2
      if (v + (rs * flux(x)) / 1000 > x) lo = x
      else hi = x
    }
  }
  const x = rs ? (lo + hi) / 2 : v
  const j = flux(x),
    diode = dark * Math.exp(x / a)
  const slope = -(diode / a + 1000 / rsh)
  const divisor = 1 - (rs * slope) / 1000
  return {
    j,
    d: [jph, dark - diode, (diode * x) / (n * a), (slope * j) / 1000, (1000 * x) / rsh].map(
      (z) => z / divisor,
    ),
  }
}
function evaluate(samples, x, temp) {
  const p = decode(x, temp)
  const normal = Array.from({ length: 5 }, () => new Float64Array(5))
  const grad = new Float64Array(5)
  let loss = 0
  for (const point of samples) {
    const { j, d } = current(point.v, p),
      error = j - point.j
    loss += error * error
    for (let i = 0; i < 5; i++) {
      grad[i] += d[i] * error
      for (let k = 0; k < 5; k++) normal[i][k] += d[i] * d[k]
    }
  }
  return { x, normal, grad, loss }
}
function optimize(samples, temp) {
  const { voc, jsc } = metrics(samples)
  const shoulder = samples.find((r) => r.v >= 0.25 * voc)
  const rsh = Math.min(1e7, (1000 * shoulder.v) / Math.max(0.0001, jsc - shoulder.j))
  let best = null
  for (const n of [1.1, 1.6, 2.4]) {
    const j0 = jsc / 1000 / Math.expm1(voc / (n * temp * 8.617333262145e-5))
    const initial = project([Math.log(jsc), Math.log(j0), n, 1, Math.log(rsh)])
    let state = evaluate(samples, initial, temp),
      lambda = 0.001
    for (let iter = 0; iter < 90; iter++) {
      const A = state.normal.map((row) => row.slice()),
        step = state.grad.slice()
      for (let i = 0; i < 5; i++) A[i][i] += lambda * Math.max(1e-12, A[i][i])
      solveBanded(A, step, 5)
      const next = evaluate(samples, project(state.x.map((v, i) => v - step[i])), temp)
      if (next.loss < state.loss) {
        const improved = state.loss - next.loss
        state = next
        lambda = Math.max(1e-12, lambda / 3)
        if (improved < 1e-12 * Math.max(1, next.loss)) break
      } else if ((lambda *= 10) > 1e11) break
    }
    if (!best || state.loss < best.loss) best = state
  }
  if (!Number.isFinite(best.loss)) throw Error('Could not fit a finite current. Check the curve units.')
  const at_bounds = best.x.flatMap((v, i) =>
    bounds[i].some((b) => Math.abs(b - v) < 1e-5) ? [['Jph', 'J0', 'n', 'Rs', 'Rsh'][i]] : [],
  )
  return { params: decode(best.x, temp), at_bounds }
}

export function fitJV(curve, { temp = 300, pin = 100 } = {}) {
  if (!Number.isFinite(temp) || temp < 250 || temp > 350) throw RangeError('Temperature must be 250–350 K.')
  if (!Array.isArray(curve) || curve.length < 15 || curve.length > 2500)
    throw RangeError('Use 15–2500 points per illuminated J–V scan.')
  const observed = metrics(curve, pin)
  if (
    curve.some(({ v, j }, i) => Math.abs(v) > 4 || Math.abs(j) > 2000 || (i && v <= curve[i - 1].v)) ||
    curve[0].v > 0 ||
    curve.at(-1).v < observed.voc - 1e-9 ||
    curve.find((r) => r.v >= 0).j <= 0
  )
    throw Error('Expected a normalized ascending solar-cell sweep. Check V and mA/cm² units.')
  const train = [],
    test = []
  curve.forEach((r, i) => (i % 5 === 2 && i < curve.length - 1 ? test : train).push(r))
  const validation = optimize(train, temp)
  const holdout_rmse = Math.sqrt(
    test.reduce((sum, r) => sum + (current(r.v, validation.params).j - r.j) ** 2, 0) / test.length,
  )
  const { params, at_bounds } = optimize(curve, temp)
  const fitted = simulateDiode(params),
    mean = curve.reduce((s, r) => s + r.j, 0) / curve.length
  let sse = 0,
    mae = 0,
    sst = 0
  const residuals = curve.map(({ v, j }) => {
    const predicted = current(v, params).j
    const residual = j - predicted
    sse += residual ** 2
    mae += Math.abs(residual)
    sst += (j - mean) ** 2
    return { v, j, predicted, residual }
  })
  return {
    kind: 'jvfit',
    model: 'Single diode · bounded nonlinear least squares',
    curve: fitted,
    metrics: metrics(fitted, pin),
    parameters: { ...params, pin },
    observed,
    residuals,
    diagnostics: {
      r2: 1 - sse / sst,
      rmse: Math.sqrt(sse / curve.length),
      mae: mae / curve.length,
      holdout_rmse,
      holdout_n: test.length,
      at_bounds,
    },
  }
}
