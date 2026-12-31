// Two optically coupled 1D junctions on the same aperture.
// See docs/drift.md for spectral, interconnect and bias limits.
import { am15g } from './am15g.js'
import { metrics } from './analyst.js'
import { solveStack, stackParameters, stackJsc } from './stack.js'

const hc = 1239.8419843320026 // eV nm
const q = 1.602176634e-19
export const tandemDefaults = {
  connection: '2T',
  top: { architecture: 'pin', bandgap_ev: 1.75, thickness_nm: 400, alpha_cm: 5e4 },
  bottom: { architecture: 'pin', bandgap_ev: 1.2, thickness_nm: 800, alpha_cm: 5e4 },
  area_cm2: 0.1,
  transmission: 0.95,
  series_ohm_cm2: 0.5,
}

function opticalBudget(top, bottom, transmission) {
  const cutoffs = [hc / top.bandgap_ev, hc / bottom.bandgap_ev]
  const absorption = [top, bottom].map((p) => -Math.expm1(-p.alpha_cm * p.thickness_nm * 1e-7))
  let pin = 0,
    interconnect = 0,
    transmitted = 0
  const absorbed = [0, 0],
    generated = [0, 0]
  // Split at both optical edges. Integrate the linearly interpolated
  // irradiance and wavelength × irradiance exactly within each interval.
  for (let i = 1; i < am15g.length; i++) {
    const [a, fa] = am15g[i - 1]
    const [b, fb] = am15g[i]
    let l = a
    for (const r of [...cutoffs.filter((x) => x > a && x < b), b]) {
      const left = fa + ((fb - fa) * (l - a)) / (b - a)
      const right = fa + ((fb - fa) * (r - a)) / (b - a)
      const energy = ((r - l) * (left + right)) / 2
      const current = ((r - l) * ((2 * l + r) * left + (l + 2 * r) * right)) / (6 * hc)
      const first = r <= cutoffs[0] ? absorption[0] : 0
      const pass = (1 - first) * transmission
      const second = r <= cutoffs[1] ? pass * absorption[1] : 0
      pin += energy
      absorbed[0] += energy * first
      absorbed[1] += energy * second
      generated[0] += current * first
      generated[1] += current * second
      interconnect += energy * (1 - first) * (1 - transmission)
      transmitted += energy * (pass - second)
      l = r
    }
  }
  const normalize = (x) => (100 * x) / pin
  return {
    spectrum: 'ASTM G173 AM1.5G · 280–4000 nm',
    incident_mW_cm2: 100,
    absorbed_mW_cm2: absorbed.map(normalize),
    interconnect_loss_mW_cm2: normalize(interconnect),
    transmitted_mW_cm2: normalize(transmitted),
    generated_mA_cm2: generated.map(normalize),
  }
}

// Invert both piecewise-linear J(V) branches. The union of current knots
// gives every slope change of V₁(J)+V₂(J)−RJ, including a reverse-biased cell.
function combineSeries(cells, resistance) {
  const branches = cells.map((cell) => [...cell.reverse_bias, ...cell.curve])
  for (const branch of branches)
    if (branch.some((p, i) => i && p.j >= branch[i - 1].j))
      throw Error('2T needs decreasing subcell J(V). Check the stack, offsets or bias grid.')
  function voltage(branch, j) {
    const i = branch.findIndex((p) => p.j <= j)
    const a = branch[i],
      b = branch[i - 1]
    return i ? a.v + ((b.v - a.v) * (j - a.j)) / (b.j - a.j) : a.v
  }
  function point(j) {
    const [vt, vb] = branches.map((branch) => voltage(branch, j))
    return { v: vt + vb - (resistance * j) / 1000, j, top_v: vt, bottom_v: vb }
  }
  const limit = Math.min(...branches.map((a) => a[0].j))
  const currents = new Set([0])
  for (const { j } of branches.flat()) if (j > 0 && j <= limit) currents.add(j)
  const curve = []
  for (const j of [...currents].sort((a, b) => a - b)) {
    const p = point(j)
    if (p.v <= 0) {
      const prev = curve.at(-1)
      const jsc = prev.j + (prev.v * (j - prev.j)) / (prev.v - p.v)
      curve.push({ ...point(jsc), v: 0 })
      break
    }
    curve.push(p)
  }
  if (curve.at(-1).v !== 0) throw Error('Series current does not bracket short circuit.')
  curve.reverse()
  const m = metrics(curve)
  return { curve, metrics: m, operating_point: point(m.jmp) }
}

function tandemParameters(input) {
  const { connection, area_cm2, transmission, series_ohm_cm2 } = { ...tandemDefaults, ...input }
  if (!['2T', '4T'].includes(connection)) throw RangeError('Choose 2T or 4T.')
  const series = connection === '2T'
  if (!Number.isFinite(transmission) || transmission <= 0 || transmission > 1)
    throw RangeError('Use an interconnect transmission in (0, 1].')
  if (series && (!Number.isFinite(series_ohm_cm2) || series_ohm_cm2 < 0 || series_ohm_cm2 > 100))
    throw RangeError('Interconnect resistance must be in [0, 100] Ω cm².')
  const topArchitecture = input.top?.architecture ?? tandemDefaults.top.architecture
  const [top, bottom] = ['top', 'bottom'].map((key) => {
    // The spectrum sets G. Validate geometry before integrating the spectrum.
    const params = stackParameters({
      ...tandemDefaults[key],
      architecture: topArchitecture,
      ...input[key],
      area_cm2,
      generation: 1e19,
    })
    if (params.alpha_cm <= 0) throw RangeError('Tandem absorbers need positive absorption coefficients.')
    return params
  })
  if (series && top.architecture !== bottom.architecture)
    throw RangeError('Monolithic 2T requires both junctions to face the same way.')
  if (top.bandgap_ev <= bottom.bandgap_ev) throw RangeError('Use a wider bandgap for the top cell.')
  return { connection, series, top, bottom, transmission, series_ohm_cm2, area_cm2 }
}

function illuminate({ top, bottom, transmission }) {
  const optics = opticalBudget(top, bottom, transmission)
  const cells = [top, bottom].map((p, i) => ({
    ...p,
    generation: optics.generated_mA_cm2[i] / (1000 * q * p.thickness_nm * 1e-7),
  }))
  return { optics, cells }
}

// Match the *collected* short-circuit currents, not just incident photons.
// Recompute spectral filtering and both 0 V drift–diffusion solutions at each trial.
export function matchTandem(input = {}) {
  const params = tandemParameters(input)
  if (!params.series) throw RangeError('Current matching is a 2T operation.')
  const trial = (thickness_nm) => {
    const top = { ...params.top, thickness_nm }
    const { cells } = illuminate({ ...params, top })
    return stackJsc(cells[0]) - stackJsc(cells[1])
  }
  let lo = 100,
    hi = 1200
  const left = trial(lo)
  if (left * trial(hi) > 0)
    throw RangeError('No Jsc match bracketed at 100 and 1200 nm. Adjust optical inputs.')
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2
    if (left * trial(mid) > 0) lo = mid
    else hi = mid
  }
  const thickness_nm = +((lo + hi) / 2).toFixed(3)
  const matched = solveTandem({ ...input, top: { ...input.top, thickness_nm } })
  if (matched.mismatch_mA_cm2 > 0.001) throw Error('Jsc matching did not converge.')
  return { ...matched, matched: true }
}

export function solveTandem(input = {}) {
  const params = tandemParameters(input)
  const { connection, series, top, bottom, transmission, series_ohm_cm2, area_cm2 } = params
  const { optics, cells } = illuminate(params)
  const subcells = cells.map((p, i) => {
    const reverse = series ? (i ? top : bottom).bandgap_ev : 0
    const cell = solveStack(p, reverse)
    if (
      cell.j_generation * p.bandgap_ev > optics.absorbed_mW_cm2[i] + 1e-7 ||
      cell.metrics.pmax > cell.j_generation * p.bandgap_ev + 1e-7
    )
      throw Error('Subcell energy budget exceeded.')
    return cell
  })
  const [a, b] = subcells.map((s) => s.metrics)
  const independent = a.pmax + b.pmax
  const electrical = series
    ? combineSeries(subcells, series_ohm_cm2)
    : { metrics: { pce: independent, pin: 100, pmax: independent, warnings: [] } }
  if (electrical.metrics.pmax > independent + 1e-7 || independent > 100)
    throw Error('Tandem energy budget exceeded.')
  return {
    kind: 'tandem',
    connection,
    model:
      connection +
      ' · AM1.5G · ' +
      (series ? 'series-coupled drift–diffusion' : 'independent drift–diffusion subcells'),
    parameters: {
      connection,
      area_cm2,
      transmission,
      ...(series ? { series_ohm_cm2 } : {}),
      top: subcells[0].parameters,
      bottom: subcells[1].parameters,
    },
    input_power_mw_cm2: 100,
    subcells,
    optics,
    mismatch_mA_cm2: Math.abs(a.jsc - b.jsc),
    ...electrical,
  }
}
