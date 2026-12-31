import { vaspModes, presetLines, lineKpoints } from './vaspModes.js'
// Local geometry inspection + VASP draft generator. No solver or potentials bundled.
export const examplePOSCAR = `CsPbI3 ideal cubic demo, unrelaxed
1.0
6.30 0 0
0 6.30 0
0 0 6.30
Cs Pb I
1 1 3
Direct
0 0 0
0.5 0.5 0.5
0.5 0.5 0
0.5 0 0.5
0 0.5 0.5
`

export const atomElements = new Set(
  (
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
    'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm ' +
    'Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
    'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
  ).split(' '),
)

function atomVerify(allowed, message) {
  if (!allowed) throw new Error(message)
}

export function atomNumber(token) {
  const s = String(token).trim().replace(/[Dd]/, 'e')
  const n = Number(s)
  atomVerify(
    /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(s) && Number.isFinite(n),
    'Expected a finite decimal number. Check the input and its units.',
  )
  return n
}

const atomDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const atomCross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
const atomNorm = (vector) => Math.hypot(...vector)
const atomTriple = ([a, b, c]) => atomDot(a, atomCross(b, c))
const atomReciprocal = ([a, b, c], volume) =>
  [atomCross(b, c), atomCross(c, a), atomCross(a, b)].map((vec) => vec.map((v) => v / volume))

/** Right-handed VASP 5+ cell. Row vectors in Å, angles α β γ in degrees. */
export function analyzePOSCAR(text) {
  atomVerify(typeof text === 'string' && text.length <= 10_000_000, 'Provide a POSCAR under 10 MB.')
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  const title = lines[0].trim()
  let index = 1
  function read() {
    const line = (lines[index++] ?? '').split(/[!#]/, 1)[0].trim()
    atomVerify(line, `Missing data at POSCAR line ${index}.`)
    return line.split(/\s+/)
  }
  const scale = read().map(atomNumber)
  atomVerify(
    (scale.length === 1 && scale[0] !== 0) || (scale.length === 3 && scale.every((s) => s > 0)),
    'Use one nonzero scale or three positive Cartesian scales.',
  )
  const raw = Array.from({ length: 3 }, () => {
    const row = read()
    atomVerify(row.length === 3, 'Expected three lattice components per row.')
    return row.map(atomNumber)
  })
  const rawVolume = atomTriple(raw)
  atomVerify(Number.isFinite(rawVolume) && rawVolume > 0, 'Use a nonsingular right-handed lattice.')
  const s = scale[0] < 0 ? Math.cbrt(-scale[0] / rawVolume) : scale[0]
  const scaled = (vec) => vec.map((v, i) => v * (scale.length === 1 ? s : scale[i]))
  const lattice = raw.map(scaled)
  const volume = atomTriple(lattice)
  const lengths = lattice.map(atomNorm)
  atomVerify(
    Number.isFinite(volume) && volume > 0 && volume > 1e-10 * lengths[0] * lengths[1] * lengths[2],
    'Invalid or nearly singular lattice.',
  )
  const reciprocal = atomReciprocal(lattice, volume)
  const angles = [
    [1, 2],
    [2, 0],
    [0, 1],
  ].map(([i, j]) => {
    const cos = atomDot(lattice[i], lattice[j]) / (lengths[i] * lengths[j])
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
  })
  const species = read()
  atomVerify(
    species.every((e) => atomElements.has(e)),
    'Use VASP 5+ element symbols such as Cs Pb I on line 6. Potential labels and anonymous species are unsupported.',
  )
  const counts = read().map(atomNumber)
  const total = counts.reduce((a, b) => a + b, 0)
  atomVerify(
    species.length === counts.length && counts.every((n) => Number.isSafeInteger(n) && n > 0),
    'Provide one positive integer count per element.',
  )
  atomVerify(total <= 50_000, 'POSCAR exceeds the 50,000-site browser limit.')
  const grouped = new Map()
  species.forEach((e, i) => grouped.set(e, (grouped.get(e) || 0) + counts[i]))
  const formula = [...grouped].map(([e, n]) => e + (n === 1 ? '' : n)).join('')
  let mode = read()[0]
  const selective = /^s/i.test(mode)
  if (selective) mode = read()[0]
  atomVerify(/^(?:d|direct|c|cartesian|k|kartesian)$/i.test(mode), 'Select Direct or Cartesian coordinates.')
  const direct = /^d/i.test(mode)
  const sites = []
  const occupied = new Set()
  for (const [i, element] of species.entries()) {
    for (let j = 0; j < counts[i]; j++) {
      const row = read()
      atomVerify(row.length >= 3, `Incomplete position on line ${index}.`)
      const xyz = row.slice(0, 3).map(atomNumber)
      const flags = selective ? row.slice(3, 6).map((f) => f.toUpperCase()) : null
      atomVerify(
        !selective || (flags.length === 3 && flags.every((f) => f === 'T' || f === 'F')),
        `Selective dynamics requires three T/F flags on line ${index}.`,
      )
      const cart = direct
        ? xyz.map((_, axis) => xyz.reduce((sum, w, k) => sum + w * lattice[k][axis], 0))
        : scaled(xyz)
      const frac = direct ? xyz : reciprocal.map((b) => atomDot(b, cart))
      atomVerify([...cart, ...frac].every(Number.isFinite), 'Non-finite atomic position.')
      // Catch obvious duplicate positions without an O(N²) distance search.
      const key = frac.map((f) => Math.round(((f % 1) + 1) * 1e8) % 1e8).join(',')
      atomVerify(!occupied.has(key), `Duplicate periodic site on line ${index}.`)
      occupied.add(key)
      sites.push({ element, frac, cart, flags })
    }
  }
  atomVerify(
    !lines.slice(index).some((line) => line.split(/[!#]/, 1)[0].trim()),
    'Unexpected trailing data. Check the ion counts or remove MD velocities and restart blocks.',
  )
  return {
    title,
    formula,
    species,
    counts,
    volume,
    lengths,
    angles,
    lattice,
    sites,
    selective,
    coordinates: direct ? 'Direct' : 'Cartesian',
  }
}

export function directPOSCAR(x) {
  const format = (vector) => vector.map((v) => v.toPrecision(16)).join(' ')
  return [
    (x.title || x.formula).slice(0, 40),
    '1.0',
    ...x.lattice.map(format),
    x.species.join(' '),
    x.counts.join(' '),
    ...(x.selective ? ['Selective dynamics'] : []),
    'Direct',
    ...x.sites.map(({ frac, flags }) => format(frac) + (flags ? ' ' + flags.join(' ') : '')),
    '',
  ].join('\n')
}

/** Draft bulk settings. Confirm convergence and supply licensed POTCAR separately. */
export function vaspInputs(text, settings = {}) {
  const x = analyzePOSCAR(text)
  const encut = atomNumber(settings.encut ?? 520)
  const spacing = settings.mode === 'bands' ? 0.2 : atomNumber(settings.kspacing ?? 0.2)
  const mode = settings.mode ?? 'static'
  atomVerify(encut > 0 && spacing > 0, 'ENCUT and reciprocal spacing must both be positive.')
  const sampling = mode === 'bands' ? 'line' : (settings.sampling ?? 'mesh')
  atomVerify(Object.hasOwn(vaspModes, mode), 'Select a calculation type.')
  atomVerify(mode === 'bands' || ['mesh', 'spacing'].includes(sampling), 'Use an explicit mesh or KSPACING.')
  const nbands = mode === 'optics' ? atomNumber(settings.nbands) : null
  atomVerify(
    nbands === null || (Number.isSafeInteger(nbands) && nbands > 0),
    'Set a positive integer NBANDS for optics.',
  )
  const grid = atomReciprocal(x.lattice, x.volume).map((v) =>
    Math.max(1, Math.ceil((2 * Math.PI * atomNorm(v)) / spacing)),
  )
  atomVerify(
    mode === 'bands' || grid.every((n) => Number.isSafeInteger(n) && n <= 1000),
    'Unreasonable k mesh. Check spacing and cell units.',
  )
  const POSCAR = directPOSCAR(x)
  const INCAR = [
    `SYSTEM = ${x.formula} ${mode === 'hse' ? 'HSE06' : 'PBE'} ${mode}`,
    '# Draft bulk settings. Check POTCAR order, ENMAX, k mesh, spin and SOC.',
    'GGA = PE',
    ...(mode === 'soc' ? [] : ['ISPIN = 1']),
    'PREC = Accurate',
    `ENCUT = ${encut}`,
    ['forces', 'phonon', 'piezo', 'elastic'].includes(mode) ? 'EDIFF = 1E-8' : 'EDIFF = 1E-7',
    'ISMEAR = 0',
    'SIGMA = 0.05',
    'LASPH = .TRUE.',
    'LREAL = .FALSE.',
    ...(sampling === 'spacing' ? [`KSPACING = ${spacing}`, 'KGAMMA = .TRUE.'] : []),
    ...presetLines(mode, nbands, x.sites.length),
    'LWAVE = .FALSE.',
    mode === 'static' ? 'LCHARG = .TRUE.' : 'LCHARG = .FALSE.',
    '',
  ].join('\n')
  if (mode === 'bands') return { POSCAR, INCAR, KPOINTS: lineKpoints(settings.path, settings.points) }
  const KPOINTS = ['PerovPilot bulk mesh', '0', 'Gamma', grid.join(' '), '0 0 0', ''].join('\n')
  return sampling === 'spacing' ? { POSCAR, INCAR } : { POSCAR, INCAR, KPOINTS }
}

/** Kohn–Sham gap from sampled points in a nonmagnetic, spin-degenerate band insulator. */
export function parseEIGENVAL(text, { includeBands = false } = {}) {
  atomVerify(typeof text === 'string' && text.length <= 40_000_000, 'Provide an EIGENVAL under 40 MB.')
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  const header = lines[0].trim().split(/\s+/)
  atomVerify(header.length === 4 && header[3] === '1', 'Expected a VASP EIGENVAL file with ISPIN=1.')
  let index = 5
  function numbers(count) {
    while (index < lines.length && !lines[index].trim()) index++
    atomVerify(index < lines.length, 'Incomplete EIGENVAL file.')
    const fields = lines[index++].trim().split(/\s+/)
    atomVerify(
      fields.length === count,
      `Unexpected EIGENVAL columns on line ${index}. Use a non-spin-polarized calculation with occupations.`,
    )
    return fields.map(atomNumber)
  }
  const [nelect, nkpoints, nbands] = numbers(3)
  atomVerify(
    [nelect, nkpoints, nbands].every((n) => Number.isSafeInteger(n) && n > 0) &&
      nelect % 2 === 0 &&
      nbands > nelect / 2,
    'An even electron count, occupied bands and empty bands are required.',
  )
  let vbm = -Infinity,
    cbm = Infinity,
    directGap = Infinity
  let kVbm, kCbm, kDirect, filled
  const bandRows = []
  const startBand = Math.max(1, nelect / 2 - 1)
  const endBand = Math.min(nbands, nelect / 2 + 2)
  for (let k = 0; k < nkpoints; k++) {
    const coord = numbers(4).slice(0, 3)
    const energies = []
    let valence = -Infinity,
      conduction = Infinity
    for (let b = 1; b <= nbands; b++) {
      const [id, energy, occupation] = numbers(3)
      atomVerify(id === b, `Wrong band index at EIGENVAL line ${index}.`)
      // VASP versions use either unit or double occupation in spin-degenerate files.
      if (filled === undefined) filled = occupation < 1.5 ? 1 : 2
      if (includeBands && b >= startBand && b <= endBand) energies.push(energy)
      const occupied = b <= nelect / 2
      atomVerify(
        Math.abs(occupation - (occupied ? filled : 0)) <= 1e-3,
        'Partial or inconsistent occupations. Use a spin-degenerate insulator without SOC.',
      )
      if (occupied) valence = Math.max(valence, energy)
      else conduction = Math.min(conduction, energy)
    }
    if (includeBands) bandRows.push({ coord, energies })
    if (valence > vbm) {
      vbm = valence
      kVbm = coord
    }
    if (conduction < cbm) {
      cbm = conduction
      kCbm = coord
    }
    if (conduction - valence < directGap) {
      directGap = conduction - valence
      kDirect = coord
    }
  }
  atomVerify(!lines.slice(index).some((line) => line.trim()), 'Unexpected extra EIGENVAL rows.')
  const gap = cbm - vbm
  atomVerify(
    Number.isFinite(gap) && gap > 0 && Number.isFinite(directGap),
    'No positive sampled gap. Check occupations and band overlap.',
  )
  const direct = Math.abs(gap - directGap) < 1e-6
  if (direct) kVbm = kCbm = kDirect // Use a common representative in a degenerate valley.
  return {
    gap,
    directGap,
    direct,
    vbm,
    cbm,
    kVbm,
    kCbm,
    kDirect,
    nkpoints,
    nbands,
    nelect,
    ...(includeBands ? { bandRows, startBand } : {}),
  }
}

// Relaxed CONTCAR commonly ends in a separate velocities block.
// Strip only an unambiguous, complete block. Leave other trailing data for strict validation.
export function geometryOnly(text) {
  const pieces = text.trimEnd().split(/\r?\n[ \t]*\r?\n/)
  if (pieces.length !== 2) return text
  try {
    const geometry = pieces[0] + '\n'
    const cell = analyzePOSCAR(geometry)
    const velocities = pieces[1].trim().split(/\r?\n/)
    if (
      velocities.length === cell.sites.length &&
      velocities.every((row) => row.trim().split(/\s+/).map(atomNumber).length === 3)
    )
      return geometry
  } catch {
    /* Preserve editable input if geometry validation failed. */
  }
  return text
}
