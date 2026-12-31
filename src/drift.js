/**
 * 1D illuminated absorber model. Mirrors perovpilot/drift.py, including units,
 * selective boundary conditions, midgap SRH kinetics and convergence tests.
 * See docs/drift.md before interpreting results.
 */
const Q = 1.602176634e-19,
  KB = 1.380649e-23,
  EPS = 8.8541878188e-14 // C, J/K, F/cm
const CONTACT = 1e17,
  DOS = 1e18,
  PIN = 100
export const bernoulli = (x) => (x === 0 ? 1 : x / Math.expm1(x))
export const derivative = (x, value) => (Math.abs(x) < 1e-5 ? -0.5 + x / 6 : value * ((1 - value) / x - 1))

// The Jacobian is block tridiagonal (3 unknowns per node). Store full rows
// for straightforward pivoting, but use only the bands in elimination.
export function solveBanded(A, rhs, block = 3) {
  const count = rhs.length
  for (let i = 0; i < count; ++i) {
    const bottom = Math.min(i + 2 * block - 1, count - 1)
    const right = Math.min(i + 3 * block - 1, count - 1) // account for pivot fill
    let pivot = i
    for (let j = i + 1; j <= bottom; ++j) {
      if (Math.abs(A[j][i]) > Math.abs(A[pivot][i])) pivot = j
    }
    if (pivot !== i) {
      const row = A[i]
      A[i] = A[pivot]
      A[pivot] = row
      const value = rhs[i]
      rhs[i] = rhs[pivot]
      rhs[pivot] = value
    }
    const diag = A[i][i]
    if (!Number.isFinite(diag) || diag === 0) throw new Error('Singular drift-diffusion Jacobian')
    for (let j = i + 1; j <= bottom; ++j) {
      const factor = A[j][i] / diag
      if (!factor) continue
      rhs[j] -= factor * rhs[i]
      for (let k = i + 1; k <= right; ++k) A[j][k] -= factor * A[i][k]
    }
  }
  for (let i = count - 1; i >= 0; --i) {
    const right = Math.min(i + 3 * block - 1, count - 1)
    for (let k = i + 1; k <= right; ++k) rhs[i] -= A[i][k] * rhs[k]
    rhs[i] /= A[i][i]
  }
}

function check(name, value, low, high) {
  if (!Number.isFinite(value) || value < low || value > high) {
    throw new RangeError(name + ' must be a finite number in [' + low + ', ' + high + ']')
  }
}

export function solveDD({
  thickness_nm = 500,
  mobility = 10,
  lifetime_ns = 100,
  generation = 3e21,
  epsilon_r = 25,
  bandgap_ev = 1.55,
  temperature_k = 300,
  cells = 100,
} = {}) {
  check('thickness_nm', thickness_nm, 100, 1200)
  check('mobility', mobility, 0.1, 100)
  check('lifetime_ns', lifetime_ns, 1, 2000)
  check('generation', generation, 1e19, 1e22)
  check('epsilon_r', epsilon_r, 5, 80)
  check('bandgap_ev', bandgap_ev, 1, 2.3)
  check('temperature_k', temperature_k, 250, 350)
  check('cells', cells, 40, 400)
  if (!Number.isInteger(cells)) throw new RangeError('cells must be an integer')
  const L = thickness_nm * 1e-7
  if (generation * L * Q * bandgap_ev > PIN * 1e-3) {
    throw new RangeError(
      'Generation exceeds the 100 mW/cm² incident power budget. Reduce generation or film thickness.',
    )
  }

  const vt = (KB * temperature_k) / Q
  const ni = (DOS / CONTACT) * Math.exp(-bandgap_ev / (2 * vt))
  const built = -2 * Math.log(ni)
  const rate = (mobility * vt) / (L * L)
  const charge = (Q * CONTACT * L * L) / (epsilon_r * EPS * vt)
  const g = generation / CONTACT / rate,
    k = 1 / (rate * lifetime_ns * 1e-9)
  const scale = Q * CONTACT * rate * L * 1e3
  const h = 1 / cells,
    last = 3 * cells,
    size = last + 3
  const tolerance = Math.max(1e-6 * g, (3 * Number.EPSILON * Math.max(1, built)) / h)
  const A = Array.from({ length: size }, () => new Float64Array(size))
  const F = new Float64Array(size)
  const fixed = [0, 2, last, last + 1]
  let currentError = 0,
    balanceError = 0

  function solve(voltage, previous) {
    const target = built - voltage / vt
    const u = previous ? previous.state.slice() : new Float64Array(size)
    const old = previous ? u[last] : built
    for (let i = 0; i <= cells; ++i) {
      const a = 3 * i,
        t = i / cells
      if (!previous) {
        u[a] = t * built
        u[a + 1] = Math.exp(u[a] - built)
        u[a + 2] = Math.exp(-u[a])
      }
      u[a] += t * (target - old)
    }

    for (let iter = 0; iter < 50; ++iter) {
      // Pivoted rows retained from the previous solve must not leak into this one.
      for (let i = 0; i < size; ++i) A[i].fill(0)
      let totalNet = 0,
        minJ = Infinity,
        maxJ = -Infinity,
        sumJ = 0
      for (let a = 0; a <= last; a += 3) {
        const n = u[a + 1],
          p = u[a + 2],
          s = n + p + 2 * ni
        const w = a === 0 || a === last ? h / 2 : h
        const net = w * (g - (k * (n * p - ni * ni)) / s)
        totalNet += net
        F[a + 1] = F[a + 2] = net
        A[a + 1][a + 1] = A[a + 2][a + 1] = -w * k * ((p + ni) / s) ** 2
        A[a + 1][a + 2] = A[a + 2][a + 2] = -w * k * ((n + ni) / s) ** 2
        if (a > 0 && a < last) {
          F[a] = (u[a + 3] - u[a] - (u[a] - u[a - 3])) / h - h * charge * (n - p)
          A[a][a - 3] = A[a][a + 3] = 1 / h
          A[a][a] = -2 / h
          A[a][a + 1] = -charge * h
          A[a][a + 2] = charge * h
        }
      }
      for (let a = 0; a < last; a += 3) {
        const z = a + 3,
          d = u[z] - u[a]
        const f = bernoulli(d),
          b = bernoulli(-d)
        const df = derivative(d, f),
          db = derivative(-d, b)
        const jn = (u[z + 1] * f - u[a + 1] * b) / h
        const jp = (u[a + 2] * f - u[z + 2] * b) / h
        const dn = (u[z + 1] * df + u[a + 1] * db) / h
        const dp = (u[a + 2] * df + u[z + 2] * db) / h
        const j = -(jn + jp)
        minJ = Math.min(minJ, j)
        maxJ = Math.max(maxJ, j)
        sumJ += j
        F[a + 1] += jn
        F[z + 1] -= jn
        F[a + 2] -= jp
        F[z + 2] += jp
        // Each edge contribution enters the two neighboring control volumes
        // with opposite signs. Minority flux through either contact vanishes.
        A[a + 1][a] -= dn
        A[a + 1][z] += dn
        A[z + 1][a] += dn
        A[z + 1][z] -= dn
        A[a + 2][a] += dp
        A[a + 2][z] -= dp
        A[z + 2][a] -= dp
        A[z + 2][z] += dp
        A[a + 1][a + 1] -= b / h
        A[a + 1][z + 1] += f / h
        A[z + 1][a + 1] += b / h
        A[z + 1][z + 1] -= f / h
        A[a + 2][a + 2] -= f / h
        A[a + 2][z + 2] += b / h
        A[z + 2][a + 2] += f / h
        A[z + 2][z + 2] -= b / h
      }
      F[0] = u[0]
      F[2] = u[2] - 1
      F[last] = u[last] - target
      F[last + 1] = u[last + 1] - 1
      for (const row of fixed) {
        A[row].fill(0)
        A[row][row] = 1
      }
      const mean = sumJ / cells,
        spread = maxJ - minJ,
        balance = Math.abs(mean - totalNet)
      let error = 0
      for (let i = 0; i < size; ++i) error = Math.max(error, Math.abs(F[i]))
      if (error < 2e-11 && spread <= tolerance && balance <= Math.max(1e-6 * g, 5e-14)) {
        currentError = Math.max(currentError, spread * scale)
        balanceError = Math.max(balanceError, balance * scale)
        return { state: u, j: mean * scale }
      }
      solveBanded(A, F)
      let damping = 1
      for (let a = 0; a <= last; a += 3) damping = Math.max(damping, Math.abs(F[a]) / 3)
      for (let i = 0; i < size; ++i) {
        u[i] -= F[i] / damping
        if (i % 3 !== 0) u[i] = Math.max(u[i], 1e-65)
      }
    }
    throw new Error('Drift-diffusion solver did not converge at ' + voltage.toPrecision(5) + ' V')
  }

  const points = new Map()
  function current(v) {
    if (!points.has(v)) {
      let nearest,
        distance = Infinity
      for (const [voltage, point] of points) {
        if (Math.abs(v - voltage) < distance) {
          distance = Math.abs(v - voltage)
          nearest = point
        }
      }
      points.set(v, solve(v, nearest))
    }
    return points.get(v).j
  }
  const jsc = current(0)
  if (!(jsc > 0)) throw new Error('No photovoltaic output at short circuit')
  const grid = [0]
  let voc,
    peak = 0,
    maxPower = 0
  for (let i = 1; i <= 80; ++i) {
    const v = (i * bandgap_ev) / 80
    const j = current(v)
    if (j <= 0) {
      let low = grid[grid.length - 1],
        high = v
      while (high - low > 1e-8) {
        const mid = (high + low) / 2
        if (current(mid) > 0) low = mid
        else high = mid
      }
      voc = (low + high) / 2
      break
    }
    if (j * v > maxPower) {
      peak = grid.length
      maxPower = j * v
    }
    grid.push(v)
  }
  if (voc === undefined) throw new Error('No open-circuit crossing below the bandgap voltage')
  grid.push(voc)
  // Refine the maximum near the best grid point using golden-section search.
  let left = grid[Math.max(0, peak - 1)],
    right = grid[peak + 1]
  const ratio = (Math.sqrt(5) - 1) / 2
  let lo = right - ratio * (right - left),
    hi = left + ratio * (right - left)
  while (right - left > 1e-7) {
    if (lo * current(lo) > hi * current(hi)) {
      right = hi
      hi = lo
      lo = right - ratio * (right - left)
    } else {
      left = lo
      lo = hi
      hi = left + ratio * (right - left)
    }
  }
  const vmp = (left + right) / 2,
    jmp = current(vmp),
    power = vmp * jmp
  const u = points.get(0).state
  const profile = Array.from({ length: cells + 1 }, (_, i) => {
    const phi = u[3 * i] * vt,
      ev = -vt * Math.log(DOS / CONTACT) - phi
    return {
      x: (i * thickness_nm) / cells,
      phi,
      n: u[3 * i + 1] * CONTACT,
      p: u[3 * i + 2] * CONTACT,
      ec: ev + bandgap_ev,
      ev,
    }
  })
  const curve = [...new Set([...grid, vmp])]
    .sort((a, b) => a - b)
    .map((v) => ({ v, j: v === voc ? 0 : current(v) }))
  return {
    model: '1D Poisson–drift–diffusion, ideal selective contacts, SRH',
    curve,
    metrics: { voc, jsc, vmp, jmp, ff: (100 * power) / (voc * jsc), pce: (100 * power) / PIN },
    profile,
    profile_voltage: 0,
    built_in_v: built * vt,
    input_power_mw_cm2: PIN,
    j_generation: g * scale,
    current_error: currentError,
    balance_error: balanceError,
  }
}
