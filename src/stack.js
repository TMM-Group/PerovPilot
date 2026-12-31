// Quasistatic electrons and holes with an optional time-dependent positive ion.
// Cell-centred volumes exactly partition each material. See docs/drift.md.
import { solveBanded, bernoulli, derivative } from './drift.js'
import { metrics } from './analyst.js'

const q = 1.602176634e-19
const eps0 = 8.8541878188e-14 // F/cm
const contact = 1e17 // cm⁻³
const capture = 1e-8 // cm³/s
export const stackDefaults = {
  thickness_nm: 500,
  mobility: 10,
  lifetime_ns: 100,
  generation: 3e21,
  epsilon_r: 25,
  bandgap_ev: 1.55,
  temperature_k: 300,
  htl_nm: 25,
  etl_nm: 30,
  htl_mu: 0.5,
  etl_mu: 1,
  htl_offset: 0.05,
  etl_offset: 0.05,
  trap_left: 1e10,
  trap_right: 1e10,
  ion_cm3: 5e15,
  ion_diffusion: 1e-12,
  scan_rate: 0.1,
  cells: 80,
  steps: 96,
}
const ranges = {
  thickness_nm: [100, 1200],
  mobility: [0.1, 100],
  lifetime_ns: [1, 2000],
  generation: [1e19, 1e22],
  epsilon_r: [5, 80],
  bandgap_ev: [1, 2.3],
  temperature_k: [250, 350],
  htl_nm: [5, 200],
  etl_nm: [5, 200],
  htl_mu: [0.001, 100],
  etl_mu: [0.001, 100],
  htl_offset: [-0.2, 0.3],
  etl_offset: [-0.2, 0.3],
  trap_left: [0, 1e13],
  trap_right: [0, 1e13],
  ion_cm3: [0, 1e17],
  ion_diffusion: [1e-15, 1e-8],
  scan_rate: [0.001, 10],
  cells: [40, 200],
  steps: [60, 400],
}

export function stackParameters(input = {}, transient = false) {
  const p = { ...stackDefaults, ...input }
  for (const [k, [lo, hi]] of Object.entries(ranges)) {
    if (
      !Number.isFinite(p[k]) ||
      p[k] < lo ||
      p[k] > hi ||
      (['cells', 'steps'].includes(k) && !Number.isInteger(p[k]))
    )
      throw RangeError(k + ' must be in [' + lo + ', ' + hi + ']')
  }
  if (p.generation * p.thickness_nm * 1e-7 * q * p.bandgap_ev > 0.1)
    throw RangeError('Generation exceeds 100 mW/cm². Reduce generation or thickness.')
  if (!transient) {
    p.ion_cm3 = 0
    delete p.scan_rate
    delete p.ion_diffusion
  }
  return p
}

// Positive carrier/ion flux uses minus the electron potential drop in B(x).
// Taking the sign in d makes one flux routine usable for all species.
function junction(input, transient) {
  const p = stackParameters(input, transient)
  const vt = 8.617333262145e-5 * p.temperature_k,
    L = p.thickness_nm * 1e-7,
    rate = (p.mobility * vt) / (L * L),
    scale = q * contact * rate * L * 1000,
    g = p.generation / (contact * rate),
    gap = p.bandgap_ev,
    ionic = p.ion_cm3 / contact
  const built = (gap - p.etl_offset - p.htl_offset) / vt - 2 * Math.log(10)
  const cells = []
  function add(layer, n, width, ec, ev, mu, eps, doping) {
    const active = layer === 'PVK'
    for (let i = 0; i < n; i++) {
      const h = width / n / p.thickness_nm
      const traps = active ? (i === 0 ? p.trap_left : i === n - 1 ? p.trap_right : 0) : 0
      const srh = h / (rate * 1e-9 * (active ? p.lifetime_ns : 1000)) + (capture * traps) / (rate * L)
      const x = cells.length ? cells.at(-1).x + (h + cells.at(-1).h) / 2 : 0
      cells.push({
        layer,
        active,
        h,
        x,
        ec,
        ev,
        mu: mu / p.mobility,
        eps,
        doping,
        srh,
        ni: 10 * Math.exp((ev - ec) / (2 * vt)),
      })
    }
  }
  const nt = Math.ceil(p.cells / 8)
  add('HTL', 1, 0, gap + 0.5, p.htl_offset, p.htl_mu, 10, -1)
  add('HTL', nt, p.htl_nm, gap + 0.5, p.htl_offset, p.htl_mu, 10, -1)
  add('PVK', p.cells, p.thickness_nm, gap, 0, p.mobility, p.epsilon_r, 0)
  add('ETL', nt, p.etl_nm, gap - p.etl_offset, -0.5, p.etl_mu, 10, 1)
  add('ETL', 1, 0, gap - p.etl_offset, -0.5, p.etl_mu, 10, 1)
  const edges = cells.slice(1).map((z, i) => {
    const a = cells[i]
    return {
      c: 2 / (z.h / z.eps + a.h / a.eps),
      conduct: 2 / (z.h / z.mu + a.h / a.mu),
      dc: (z.ec - a.ec) / vt,
      dv: (z.ev - a.ev) / vt,
      mobile: a.active && z.active,
    }
  })
  const charge = (q * contact * L * L) / (eps0 * vt)
  const size = 4 * cells.length,
    last = size - 4
  const A = Array.from({ length: size }, () => new Float64Array(size)),
    F = new Float64Array(size)
  let currentError = 0,
    balanceError = 0,
    ionError = 0
  function solve(v, previous, dt) {
    const target = built - v / vt
    const u = previous ? previous.slice() : new Float64Array(size)
    const old = previous ? u[last] : built
    // Scale ion rows to avoid ill conditioning at slow scans.
    const lambda = dt ? (dt * p.ion_diffusion) / (L * L) : 0,
      norm = 1 / (1 + lambda)
    for (let i = 0; i < cells.length; i++) {
      const a = 4 * i,
        x = cells[i].x / cells.at(-1).x
      if (!previous) {
        u[a] = x * built
        u[a + 1] = Math.exp(u[a] - built + (cells.at(-1).ec - cells[i].ec) / vt)
        u[a + 2] = Math.exp(-u[a] + (cells[i].ev - p.htl_offset) / vt)
        u[a + 3] = cells[i].active ? ionic : 0
      }
      u[a] += x * (target - old)
    }
    for (let iter = 0; iter < 75; iter++) {
      for (let i = 0; i < size; i++) A[i].fill(0)
      let net = 0,
        min = Infinity,
        max = -Infinity,
        sum = 0,
        ions = 0
      for (let i = 0; i < cells.length; i++) {
        const a = i * 4,
          { h, active, doping, ni, srh } = cells[i]
        const n = u[a + 1],
          b = u[a + 2],
          s = n + b + 2 * ni
        const generation = (active ? g * h : 0) - (srh * (n * b - ni * ni)) / s
        F[a + 1] = F[a + 2] = generation
        net += generation
        A[a + 1][a + 1] = A[a + 2][a + 1] = -srh * ((b + ni) / s) ** 2
        A[a + 1][a + 2] = A[a + 2][a + 2] = -srh * ((n + ni) / s) ** 2
        F[a] = charge * h * (b - n + doping + (active ? u[a + 3] - ionic : 0))
        A[a][a + 1] = -charge * h
        A[a][a + 2] = charge * h
        A[a][a + 3] = active ? charge * h : 0
        const mass = active ? h * norm : 1
        F[a + 3] = mass * ((active ? (previous ? previous[a + 3] : ionic) : 0) - u[a + 3])
        A[a + 3][a + 3] = -mass
        ions += h * u[a + 3]
      }
      for (let i = 0; i < edges.length; i++) {
        const a = i * 4,
          z = a + 4,
          { c, conduct, dc, dv, mobile } = edges[i]
        const delta = u[z] - u[a]
        F[a] += c * delta
        F[z] -= c * delta
        A[a][a] -= c
        A[a][z] = A[z][a] = c
        A[z][z] -= c
        let total = 0
        for (let k = 1; k <= (mobile && lambda && ionic ? 3 : 2); k++) {
          const sign = k === 1 ? 1 : -1
          const d = sign * (delta - (k === 1 ? dc : k === 2 ? dv : 0))
          const factor = k === 3 ? lambda * norm * p.cells : conduct
          const f = bernoulli(d),
            b = bernoulli(-d),
            l = a + k,
            r = z + k
          const flux = factor * (u[r] * f - u[l] * b)
          const slope = sign * factor * (u[r] * derivative(d, f) + u[l] * derivative(-d, b))
          F[l] += flux
          F[r] -= flux
          A[l][a] -= slope
          A[l][z] += slope
          A[r][a] += slope
          A[r][z] -= slope
          A[l][l] -= factor * b
          A[l][r] = factor * f
          A[r][l] = factor * b
          A[r][r] -= factor * f
          if (k < 3) total -= sign * flux
        }
        sum += total
        min = Math.min(min, total)
        max = Math.max(max, total)
      }
      F[0] = u[0]
      F[2] = u[2] - 1
      F[last] = u[last] - target
      F[last + 1] = u[last + 1] - 1
      for (const r of [0, 2, last, last + 1]) {
        A[r].fill(0)
        A[r][r] = 1
      }
      let residual = 0
      for (const x of F) residual = Math.max(residual, Math.abs(x))
      const mean = sum / edges.length,
        span = (max - min) * scale,
        balance = Math.abs(mean - net) * scale
      const ionDeviation = ionic ? Math.abs(ions / ionic - 1) : 0
      if (residual < 1e-8 && span < 1e-4 && balance < 1e-4 && ionDeviation < 1e-6) {
        currentError = Math.max(currentError, span)
        balanceError = Math.max(balanceError, balance)
        ionError = Math.max(ionError, ionDeviation)
        return { u, j: mean * scale }
      }
      solveBanded(A, F, 4)
      let damping = 1
      for (let a = 0; a < size; a += 4) damping = Math.max(damping, Math.abs(F[a]) / 2)
      for (let a = 0; a < size; a++) {
        u[a] -= F[a] / damping
        if (a % 4 !== 0) u[a] = Math.max(u[a], a % 4 === 3 ? 0 : 1e-65)
      }
    }
    throw Error(
      'Stack did not converge at ' + v.toPrecision(5) + ' V. Try a smaller bias step or milder offsets.',
    )
  }
  function profile(u) {
    return cells.map((c, i) => {
      const phi = u[4 * i] * vt,
        offset = p.htl_offset + Math.log(10) * vt + phi
      return {
        layer: c.layer,
        x: c.x * p.thickness_nm,
        phi,
        n: u[4 * i + 1] * contact,
        p: u[4 * i + 2] * contact,
        ec: c.ec - offset,
        ev: c.ev - offset,
        ion: u[4 * i + 3] * contact,
      }
    })
  }
  const step = gap / p.steps,
    dt = transient ? step / p.scan_rate : 0
  const first = solve(0, null, 0),
    curve = [{ v: 0, j: first.j }]
  if (!(first.j > 0)) throw Error('No positive short-circuit current.')
  let point = first
  for (let i = 1; i <= p.steps; i++) {
    point = solve(i * step, point.u, dt)
    curve.push({ v: i * step, j: point.j })
    if (point.j <= 0) break
  }
  if (point.j > 0) throw Error('No open-circuit crossing below the gap voltage.')
  const result = {
    kind: transient ? 'hysteresis' : 'stack',
    model:
      'HTL / PVK / ETL · ' +
      (transient ? 'quasistatic carriers + ion drift–diffusion' : 'steady-state drift–diffusion'),
    parameters: p,
    curve,
    metrics: metrics(curve),
    profile: profile(first.u),
    profile_voltage: 0,
    built_in_v: built * vt,
    input_power_mw_cm2: 100,
    j_generation: g * scale,
  }
  if (transient) {
    const backward = [curve.at(-1)]
    result.ion_turn = profile(point.u).map((c) => c.ion)
    for (let i = curve.length - 2; i >= 0; i--) {
      point = solve(curve[i].v, point.u, dt)
      backward.push({ v: curve[i].v, j: point.j })
    }
    result.ion_end = profile(point.u).map((c) => c.ion)
    result.ion_error = ionError
    result.reverse = { curve: backward, metrics: metrics(backward) }
    result.hysteresis = 100 * (1 - result.metrics.pce / result.reverse.metrics.pce)
  }
  return { ...result, current_error: currentError, balance_error: balanceError }
}

export function solveStack(input = {}) {
  return junction(input, false)
}
export function scanStack(input = {}) {
  return junction(input, true)
}
