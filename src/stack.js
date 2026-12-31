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
// Keep the legacy three-layer parameters separate from browser-only inputs.
// The local SimSS/ZimT adapter accepts only fields from stackDefaults.
export const geometryDefaults = {
  architecture: 'pin',
  alpha_cm: 0,
  area_cm2: 0.1,
  doping_cm3: 0,
  htl_acceptors: 1e17,
  etl_donors: 1e17,
  interlayers: [],
}
export const layerPresets = {
  hole: {
    side: 'p',
    thickness_nm: 10,
    mobility: 0.3,
    epsilon_r: 10,
    ec_shift: 0.3,
    ev_shift: 0.02,
    doping_cm3: -5e16,
    lifetime_ns: 500,
  },
  spacer: {
    side: 'p',
    thickness_nm: 5,
    mobility: 1,
    epsilon_r: 15,
    ec_shift: 0.03,
    ev_shift: -0.03,
    doping_cm3: 0,
    lifetime_ns: 100,
  },
  electron: {
    side: 'n',
    thickness_nm: 10,
    mobility: 0.6,
    epsilon_r: 10,
    ec_shift: -0.02,
    ev_shift: -0.3,
    doping_cm3: 5e16,
    lifetime_ns: 500,
  },
}
const layerRanges = {
  thickness_nm: [1, 200],
  mobility: [0.001, 100],
  epsilon_r: [2, 80],
  ec_shift: [-0.3, 0.6],
  ev_shift: [-0.6, 0.3],
  doping_cm3: [-5e17, 5e17],
  lifetime_ns: [1, 2000],
}
const ranges = {
  alpha_cm: [0, 5e5],
  area_cm2: [1e-5, 10000],
  doping_cm3: [-5e17, 5e17],
  htl_acceptors: [0, 5e17],
  etl_donors: [0, 5e17],
  thickness_nm: [100, 1200],
  mobility: [0.1, 100],
  lifetime_ns: [1, 2000],
  // Filtered AM1.5G can be much weaker, or concentrated into a thin film.
  generation: [1e16, 5e22],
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

function checkRanges(p, bounds) {
  for (const [k, [lo, hi]] of Object.entries(bounds)) {
    if (
      !Number.isFinite(p[k]) ||
      p[k] < lo ||
      p[k] > hi ||
      (['cells', 'steps'].includes(k) && !Number.isInteger(p[k]))
    )
      throw RangeError(k + ' must be in [' + lo + ', ' + hi + ']')
  }
}
export function stackParameters(input = {}, transient = false) {
  const p = { ...stackDefaults, ...geometryDefaults, ...input }
  checkRanges(p, ranges)
  if (!['pin', 'nip'].includes(p.architecture)) throw RangeError('Choose pin or nip.')
  if (!Array.isArray(p.interlayers) || p.interlayers.length > 6)
    throw RangeError('Use up to six extra layers.')
  p.interlayers = p.interlayers.map((a) => {
    if (!['p', 'n'].includes(a?.side)) throw RangeError('Choose the p or n side for each layer.')
    checkRanges(a, layerRanges)
    if (p.bandgap_ev + a.ec_shift - a.ev_shift < 0.7) throw RangeError('Interlayer gap below 0.7 eV.')
    return { ...a }
  })
  if (p.generation * p.thickness_nm * 1e-7 * q * p.bandgap_ev > 0.1)
    throw RangeError('Generation exceeds 100 mW/cm². Reduce generation or thickness.')
  if (!transient) {
    p.ion_cm3 = 0
    delete p.scan_rate
    delete p.ion_diffusion
  }
  return p
}

// Internally the p contact is always on the left. Inputs are ordered
// from p to n. Displayed positions run from the illuminated face to the rear.
export function layout(p) {
  const extras = (side) =>
    p.interlayers.flatMap((a, i) =>
      a.side === side ? [{ ...a, label: side.toUpperCase() + (i + 1), index: i }] : [],
    )
  const htl = {
    label: 'HTL',
    thickness_nm: p.htl_nm,
    mobility: p.htl_mu,
    ec_shift: 0.5,
    ev_shift: p.htl_offset,
    epsilon_r: 10,
    doping_cm3: -p.htl_acceptors,
    lifetime_ns: 1000,
  }
  const etl = {
    label: 'ETL',
    thickness_nm: p.etl_nm,
    mobility: p.etl_mu,
    ec_shift: -p.etl_offset,
    ev_shift: -0.5,
    epsilon_r: 10,
    doping_cm3: p.etl_donors,
    lifetime_ns: 1000,
  }
  const pvk = {
    label: 'PVK',
    thickness_nm: p.thickness_nm,
    mobility: p.mobility,
    ec_shift: 0,
    ev_shift: 0,
    epsilon_r: p.epsilon_r,
    doping_cm3: p.doping_cm3,
    lifetime_ns: p.lifetime_ns,
  }
  const layers = [htl, ...extras('p'), pvk, ...extras('n'), etl]
  return p.architecture === 'nip' ? layers.reverse() : layers
}

// Positive carrier/ion flux uses minus the electron potential drop in B(x).
// Taking the sign in d makes one flux routine usable for all species.
function junction(input, transient, reverseBias = 0, shortCircuitOnly = false) {
  const p = stackParameters(input, transient)
  const vt = 8.617333262145e-5 * p.temperature_k,
    L = p.thickness_nm * 1e-7,
    rate = (p.mobility * vt) / (L * L),
    scale = q * contact * rate * L * 1000,
    g = p.generation / (contact * rate),
    gap = p.bandgap_ev,
    ionic = p.ion_cm3 / contact
  const tolerance = 1e-4 * Math.min(1, g * scale)
  const built = (gap - p.etl_offset - p.htl_offset) / vt - 2 * Math.log(10)
  const cells = []
  const mirrored = p.architecture === 'nip'
  const opticalDepth = p.alpha_cm * L
  function add(material, n, width = material.thickness_nm) {
    const {
      label: layer,
      mobility: mu,
      epsilon_r: eps,
      lifetime_ns,
      doping_cm3,
      ec_shift,
      ev_shift: ev,
    } = material
    const ec = gap + ec_shift
    const doping = doping_cm3 / contact
    const active = layer === 'PVK'
    for (let i = 0; i < n; i++) {
      const h = width / n / p.thickness_nm
      const traps = active ? (i === 0 ? p.trap_left : i === n - 1 ? p.trap_right : 0) : 0
      const srh = h / (rate * 1e-9 * lifetime_ns) + (capture * traps) / (rate * L)
      const x = cells.length ? cells.at(-1).x + (h + cells.at(-1).h) / 2 : 0
      // Bin-integrated Beer–Lambert fractions conserve the prescribed
      // mean generation, even when the optical skin depth is sub-grid.
      const illuminatedIndex = mirrored ? n - 1 - i : i
      const weight = opticalDepth
        ? (Math.exp((-opticalDepth * illuminatedIndex) / n) * Math.expm1(-opticalDepth / n)) /
          Math.expm1(-opticalDepth)
        : h
      cells.push({
        source: active ? g * weight : 0,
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
  const layers = layout(p)
  const order = mirrored ? layers.slice().reverse() : layers
  add(order[0], 1, 0)
  for (const material of order) add(material, material.label === 'PVK' ? p.cells : nt)
  add(order.at(-1), 1, 0)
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
        const generation = cells[i].source - (srh * (n * b - ni * ni)) / s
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
      if (residual < 1e-8 && span < tolerance && balance < tolerance && ionDeviation < 1e-6) {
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
    const rows = cells.map((c, i) => {
      const phi = u[4 * i] * vt,
        offset = p.htl_offset + Math.log(10) * vt + phi
      return {
        layer: c.layer,
        x: (mirrored ? cells.at(-1).x - c.x : c.x) * p.thickness_nm,
        width_nm: c.h * p.thickness_nm,
        doping_cm3: c.doping * contact,
        generation: c.active ? (c.source * contact * rate) / c.h : 0,
        phi,
        n: u[4 * i + 1] * contact,
        p: u[4 * i + 2] * contact,
        ec: c.ec - offset,
        ev: c.ev - offset,
        ion: u[4 * i + 3] * contact,
      }
    })
    return mirrored ? rows.reverse() : rows
  }
  const step = gap / p.steps,
    dt = transient ? step / p.scan_rate : 0
  const first = solve(0, null, 0),
    curve = [{ v: 0, j: first.j }]
  if (!(first.j > 0)) throw Error('No positive short-circuit current.')
  if (shortCircuitOnly) return first.j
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
      (mirrored ? 'n-i-p' : 'p-i-n') +
      ' · ' +
      layers.map((l) => l.label).join(' / ') +
      ' · ' +
      (transient ? 'quasistatic carriers + ion drift–diffusion' : 'steady-state drift–diffusion'),
    parameters: p,
    layers,
    curve,
    metrics: metrics(curve),
    profile: profile(first.u),
    profile_voltage: 0,
    built_in_v: built * vt,
    input_power_mw_cm2: 100,
    j_generation: g * scale,
  }
  // Keep the generating branch through the interpolated zero crossing.
  // A transient scan must retain its actual turnaround sample.
  if (!transient) curve[curve.length - 1] = { v: result.metrics.voc, j: 0 }
  if (reverseBias) {
    // Separate reverse-bias extension for a current-limiting series cell.
    // This is a static solution, not the return leg of an ion scan.
    let reverse = first
    result.reverse_bias = []
    const steps = Math.ceil(reverseBias / 0.04)
    for (let i = 1; i <= steps; i++) {
      const v = (-i * reverseBias) / steps
      reverse = solve(v, reverse.u, 0)
      result.reverse_bias.unshift({ v, j: reverse.j })
    }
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

export function stackJsc(input) {
  return junction(input, false, 0, true)
}
export function solveStack(input = {}, reverseBias = 0) {
  if (!Number.isFinite(reverseBias) || reverseBias < 0 || reverseBias > 2.3)
    throw RangeError('Use a reverse-bias magnitude in [0, 2.3] V.')
  return junction(input, false, reverseBias)
}
export function scanStack(input = {}) {
  return junction(input, true)
}
