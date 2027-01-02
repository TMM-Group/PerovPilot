// Positions and optimization steps in Å. Gradients are Cartesian even for skew cells.
import { atomicMass } from './nepMass.js'

export const modelURL =
  'https://raw.githubusercontent.com/brucefan1983/GPUMD/v4.9/potentials/nep/nep89_20250409/nep89_20250409.txt'
export const modelSHA = '75168ece02e840e4a32644f982b78d43cba697f5b64b4c8134ab66c7a8c28be1'
export const modelBytes = 15622195
export async function checkWeights(buffer) {
  if (buffer.byteLength !== modelBytes) throw Error('weights')
  if (!globalThis.crypto?.subtle) throw Error('secure')
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  if (Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('') !== modelSHA) throw Error('weights')
}
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
const plus = (a, b, scale = 1) => a.map((x, i) => x + scale * b[i])
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
const maxNorm = (x) => {
  let value = 0
  for (let i = 0; i < x.length; i += 3) value = Math.max(value, Math.hypot(x[i], x[i + 1], x[i + 2]))
  return value
}
const range = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
export function checkSettings(cell, p) {
  if (!cell || cell.nonPeriodic || !cell.sites.length || cell.sites.length > 96) return 'cell-size'
  if (!['relax', 'single', 'md'].includes(p.task)) return 'params'
  if (p.task === 'single') return
  if (cell.sites.some((s) => s.flags?.includes('F'))) return 'constraint'
  if (!Number.isInteger(p.steps) || !range(p.steps, 1, p.task === 'md' ? 500 : 200)) return 'steps'
  if (p.task === 'relax' && !range(p.fmax, 0.0001, 1)) return 'fmax'
  if (p.task === 'md') {
    if (cell.sites.length < 2) return 'md-size'
    if (!range(p.dt, 0.1, 2) || !range(p.temperature, 1, 3000)) return 'thermostat'
  }
}

// Two-loop L-BFGS on the negative gradient. Use a steepest descent
// fallback and cap the largest atomic displacement before backtracking.
function direction(force, memory) {
  let q = force.slice()
  const alpha = []
  for (let i = memory.length - 1; i >= 0; i--) {
    const { s, y, sy } = memory[i]
    alpha[i] = dot(s, q) / sy
    q = plus(q, y, -alpha[i])
  }
  const last = memory.at(-1)
  const scale = last ? last.sy / dot(last.y, last.y) : 0.2
  q = q.map((x) => x * scale)
  memory.forEach(({ s, y, sy }, i) => {
    q = plus(q, s, alpha[i] - dot(y, q) / sy)
  })
  return dot(q, force) > 0 ? q : force
}

function relax(evaluate, state, p, emit) {
  const memory = []
  for (let count = 0; count < p.steps; count++) {
    if (state.fmax <= p.fmax) return 'converged'
    const d = direction(state.f, memory)
    let alpha = Math.min(1, 0.12 / maxNorm(d))
    let next
    for (let k = 0; k < 18; k++, alpha *= 0.5) {
      try {
        const candidate = evaluate(plus(state.x, d, alpha))
        if (candidate.energy <= state.energy - 1e-4 * alpha * dot(state.f, d)) {
          next = candidate
          break
        }
      } catch (e) {
        if (e.message !== 'overlap') throw e
      }
    }
    if (!next) return 'stalled'
    const s = plus(next.x, state.x, -1),
      y = plus(state.f, next.f, -1),
      sy = dot(s, y)
    if (sy > 1e-12) {
      memory.push({ s, y, sy })
      if (memory.length > 7) memory.shift()
    }
    emit(next)
    state = next
  }
  return state.fmax <= p.fmax ? 'converged' : 'limit'
}

const kB = 8.617333262145e-5 // eV/K
const amu = (1.6605390666e-27 / 1.602176634e-19) * 1e10 // eV fs² / Å²
function dynamics(evaluate, state, types, p, emit) {
  const m = types.map((t) => atomicMass[t] * amu)
  const totalMass = m.reduce((a, b) => a + b)
  const dof = 3 * (types.length - 1)
  // Fixed seed for repeatable, zero center-of-mass velocity initial conditions.
  let seed = 20250409
  const uniform = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) + 0.5) / 4294967296
  let v = state.x.map(
    (_, i) =>
      Math.sqrt((-2 * Math.log(uniform())) / m[Math.floor(i / 3)]) * Math.cos(2 * Math.PI * uniform()),
  )
  for (let k = 0; k < 3; k++) {
    const mean = m.reduce((s, mj, j) => s + mj * v[j * 3 + k], 0) / totalMass
    for (let j = k; j < v.length; j += 3) v[j] -= mean
  }
  const kinetic = () => v.reduce((s, u, i) => s + 0.5 * m[Math.floor(i / 3)] * u * u, 0)
  const factor = Math.sqrt((0.5 * dof * kB * p.temperature) / kinetic())
  v = v.map((u) => u * factor)
  const kick = () => {
    v = v.map((u, i) => u + (0.5 * p.dt * state.f[i]) / m[Math.floor(i / 3)])
  }
  for (let n = 0; n <= p.steps; n++) {
    if (n) {
      kick()
      if (maxNorm(v) * p.dt > 0.35) throw Error('unstable')
      state = evaluate(plus(state.x, v, p.dt))
      kick()
    }
    const ke = kinetic()
    if (!Number.isFinite(ke)) throw Error('unstable')
    emit(state, { time: n * p.dt, kinetic: ke, temperature: (2 * ke) / (dof * kB), total: state.energy + ke })
  }
  return 'complete'
}

export function runStudy(model, cell, p, progress = () => {}) {
  const error = checkSettings(cell, p)
  if (error) throw Error(error)
  const { lattice, sites } = cell,
    types = sites.map((s) => s.element)
  const reciprocal = lattice.map((_, i) =>
    cross(lattice[(i + 1) % 3], lattice[(i + 2) % 3]).map((x) => x / cell.volume),
  )
  const toFrac = (x) => sites.map((_, i) => reciprocal.map((r) => dot(r, x.slice(3 * i, 3 * i + 3))))
  function evaluate(x) {
    const { energy, forces } = model.evaluate(lattice, types, toFrac(x))
    const f = forces.flat()
    return { energy, f, x, fmax: maxNorm(f) }
  }
  const frames = []
  let final
  function emit(state, extras = {}) {
    final = state
    const frame = { step: frames.length, energy: state.energy, fmax: state.fmax, ...extras }
    frames.push({ ...frame, x: state.x })
    progress(frame)
  }
  const initial = evaluate(sites.flatMap((s) => s.cart))
  let status = 'single'
  if (p.task === 'md') status = dynamics(evaluate, initial, types, p, emit)
  else {
    emit(initial)
    if (p.task === 'relax') status = relax(evaluate, initial, p, emit)
  }
  const forces = sites.map((_, i) => final.f.slice(3 * i, 3 * i + 3))
  return { frames, status, forces, positions: toFrac(final.x), settings: p }
}

export function exportPotential(cell, r) {
  return JSON.stringify(
    {
      engine: 'nep',
      model: 'NEP89 (20250409)',
      model_sha256: modelSHA,
      reference: '10.1038/s43588-026-01009-6',
      natoms: cell.sites.length,
      formula: cell.formula,
      energy_eV: r.frames.at(-1).energy,
      forces_eV_A: r.forces,
      lattice_A: cell.lattice,
      symbols: cell.sites.map((s) => s.element),
      fractional_positions: r.positions,
      status: r.status,
      steps: r.frames.length - 1,
      settings: r.settings,
    },
    null,
    2,
  )
}
export function trajectory(cell, r) {
  const lattice = cell.lattice.flat().join(' ')
  return (
    r.frames
      .map(({ x, energy, step, time }) =>
        [
          cell.sites.length,
          'Lattice="' +
            lattice +
            '" Properties=species:S:1:pos:R:3 pbc="T T T" energy=' +
            energy +
            ' step=' +
            step +
            (time == null ? '' : ' time_fs=' + time),
          ...cell.sites.map(({ element }, i) => element + ' ' + x.slice(3 * i, 3 * i + 3).join(' ')),
        ].join('\n'),
      )
      .join('\n') + '\n'
  )
}
export function historyCSV(r) {
  const md = r.settings.task === 'md'
  return (
    [
      'step,potential_eV,Fmax_eV_A' + (md ? ',time_fs,kinetic_eV,total_eV,T_K' : ''),
      ...r.frames.map((f) =>
        [f.step, f.energy, f.fmax, ...(md ? [f.time, f.kinetic, f.total, f.temperature] : [])].join(','),
      ),
    ].join('\n') + '\n'
  )
}
