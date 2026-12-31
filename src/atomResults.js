// Local, bounded text readers. Never insert markup from a VASP output in the DOM.
import { atomNumber, parseEIGENVAL, analyzePOSCAR } from './atom.js'
import { am15g } from './am15g.js'
const q = 1.602176634e-19,
  h = 6.62607015e-34,
  c = 299792458,
  kb = 1.380649e-23
const hc = ((h * c) / q) * 1e9 // eV nm
function requireData(valid, message) {
  if (!valid) throw Error(message)
}
const columns = (row) => row.trim().split(/\s+/).map(atomNumber)
const ascending = (rows) =>
  rows.length >= 2 && rows.length <= 200000 && rows.every((row, i) => !i || row[0] > rows[i - 1][0])

function density(rows, fermi) {
  const width = rows[0]?.length
  requireData(
    ascending(rows) && [3, 5].includes(width) && rows.every((row) => row.length === width),
    'Check total DOS columns, energy grid and row count.',
  )
  // Retain the physical sign for both spins.
  return { fermi, rows: rows.map((row) => [row[0] - fermi, ...row.slice(1, width === 3 ? 2 : 3)]) }
}

export function parseDOSCAR(text) {
  const lines = text.split(/\r?\n/, 200006)
  const head = columns(lines[5] || '')
  const n = head[2]
  requireData(
    head.length >= 4 && Number.isInteger(n) && n >= 2 && n <= 200000 && lines.length >= 6 + n,
    'Missing or invalid DOSCAR header or total DOS block.',
  )
  const rows = lines.slice(6, 6 + n).map(columns)
  return density(rows, head[3])
}

export function parseAbsorption(text) {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
  if (/^(?:e(?:nergy)?|photon)[^,;\t]*[,;\t ]/i.test(lines[0])) {
    requireData(
      !/nm|(?:^|[^c])m(?:\^?-?1|⁻¹)/i.test(lines[0]),
      'Use energy in eV and absorption coefficient in cm^-1.',
    )
    lines.shift()
  }
  const rows = lines.map((line) => line.split(/\s*[,;\t]\s*|\s+/).map(atomNumber))
  return checkedSpectrum(rows)
}

export function checkedSpectrum(rows) {
  requireData(
    ascending(rows) &&
      rows.every(([e, a]) => Number.isFinite(e) && e >= 0 && Number.isFinite(a) && a >= 0) &&
      rows.every((row) => row.length === 2) &&
      rows.some(([, a]) => a > 0),
    'Use 2–200,000 ascending energy points (eV) and a nonnegative, nonzero absorption spectrum (cm^-1).',
  )
  return rows
}

// Isotropic proxy using the trace of epsilon, then kappa=Im(sqrt(epsilon)).
function opticalTensor(real, imag) {
  requireData(real.length === imag.length && ascending(real), 'The dielectric tensor grids must match.')
  const mean = (row) => (row[1] + row[2] + row[3]) / 3
  const dielectric = real.map((row, i) => {
    const other = imag[i]
    requireData(
      row.length === 7 && other.length === 7 && row[0] === other[0],
      'Expected energy and 6 tensor components at each point.',
    )
    return [row[0], mean(row), mean(other)]
  })
  const rows = dielectric.map(([e, r, s]) => {
    requireData(s >= -1e-5, 'Negative mean imaginary dielectric response. Check optical calculation.')
    const kappa = Math.sqrt(Math.max(0, (Math.hypot(r, Math.max(s, 0)) - r) / 2))
    return [e, (4 * Math.PI * kappa * e * 1e7) / hc]
  })
  return { dielectric, spectrum: checkedSpectrum(rows) }
}

export function parseOUTCAR(text) {
  const energies = [
    ...text.matchAll(
      /FREE ENERGIE OF THE ION-ELECTRON SYSTEM[^\n]*\n\s*-+\s*free\s+energy\s+TOTEN\s*=\s*(\S+)\s+eV/gi,
    ),
  ].map((m) => atomNumber(m[1]))
  const fermi = [...text.matchAll(/E-fermi\s*:\s*(\S+)/gi)].at(-1)?.[1]
  const bands = text.match(/\bNBANDS\s*=\s*(\d+)/)?.[1]
  const sections = [
    ...text.matchAll(/frequency dependent\s+(IMAGINARY|REAL) DIELECTRIC FUNCTION[^\n]*/gi),
  ].filter((m) => !/current-current/i.test(m[0]))
  const result = {
    energies,
    fermi: fermi === undefined ? null : atomNumber(fermi),
    nbands: bands ? +bands : null,
    finished: /General timing and accounting/i.test(text),
  }
  if (sections.length) {
    const read = (type) => {
      const section = sections.find((m) => m[1].toUpperCase() === type)
      requireData(section, 'Incomplete dielectric tensor in OUTCAR.')
      const rows = []
      for (const line of text.slice(section.index).split(/\r?\n/, 200004).slice(3)) {
        if (!line.trim() || /^\s*-{4}/.test(line)) break
        rows.push(columns(line))
      }
      return rows
    }
    Object.assign(result, opticalTensor(read('REAL'), read('IMAGINARY')))
  }
  requireData(
    energies.length || result.spectrum || fermi !== undefined,
    'No ionic total energies, Fermi energy or optical response in OUTCAR.',
  )
  return result
}

const xmlRows = (text) => [...text.matchAll(/<r>([^<>]+)<\/r>/g)].map((m) => columns(m[1]))
const xmlField = (text, field) =>
  text.match(new RegExp('<i\\s+[^>]*name="' + field + '"[^>]*>\\s*([^<\\s]+)'))?.[1]

function xmlBands(xml, section) {
  const parameters = xml.match(/<parameters>([\s\S]*?)<\/parameters>/)?.[1] ?? xml
  requireData(
    xmlField(parameters, 'ISPIN') === '1' &&
      xmlField(parameters, 'LSORBIT') !== 'T' &&
      xmlField(parameters, 'LNONCOLLINEAR') !== 'T',
    'Only spin-degenerate gaps without SOC are supported.',
  )
  const nelect = atomNumber(xmlField(parameters, 'NELECT')),
    nbands = atomNumber(xmlField(parameters, 'NBANDS'))
  const points = xml.match(/<varray name="kpointlist"[^>]*>([\s\S]*?)<\/varray>/)?.[1] || ''
  const coords = [...points.matchAll(/<v>([^<]*)<\/v>/g)].map((m) => columns(m[1]))
  const sets = [...section.matchAll(/<set comment="kpoint\s+\d+"[^>]*>([\s\S]*?)<\/set>/g)]
  requireData(
    sets.length === coords.length && sets.length > 0 && sets.length * nbands <= 1e6,
    'Missing, spin-resolved or oversized eigenvalue set.',
  )
  // Reuse all occupation and gap checks on the EIGENVAL representation.
  const lines = ['1 1 1 1', '', '', '', '', [nelect, sets.length, nbands].join(' ')]
  sets.forEach((m, i) => {
    lines.push(coords[i].join(' ') + ' 0')
    const rows = xmlRows(m[1])
    requireData(rows.length === nbands, 'Incomplete eigenvalues in vasprun.xml.')
    rows.forEach((row, j) => lines.push(j + 1 + ' ' + row.join(' ')))
  })
  return parseEIGENVAL(lines.join('\n'), { includeBands: true })
}

// Plot all bands in file order, even when occupations do not justify a gap.
// Neither spin channel of a collinear run is used as an automatic SLME input.
function eigenPlot(text) {
  requireData(text.length <= 40e6, 'Provide an EIGENVAL under 40 MB.')
  const lines = text.split(/\r?\n/)
  const spin = lines[0].trim().split(/\s+/)[3]
  const [, nk, nb] = columns(lines[5] || '')
  requireData(
    ['1', '2'].includes(spin) &&
      [nk, nb].every((n) => Number.isInteger(n) && n > 0) &&
      nk <= 200000 &&
      nb * Number(spin) <= 4096 &&
      nb * nk * Number(spin) <= 1e6,
    'Incomplete EIGENVAL or oversized eigenvalue set.',
  )
  const rows = [],
    coords = []
  let line = 6
  function next(count) {
    while (line < lines.length && !lines[line].trim()) line++
    const row = columns(lines[line++] || '')
    requireData(row.length === count, 'Incomplete EIGENVAL file.')
    return row
  }
  for (let k = 1; k <= nk; k++) {
    coords.push(next(4).slice(0, 3))
    const row = [k]
    for (let b = 1; b <= nb; b++) {
      const values = next(spin === '2' ? 5 : 3)
      requireData(values[0] === b, 'Incomplete EIGENVAL file.')
      row[b] = values[1]
      if (spin === '2') row[nb + b] = values[2]
    }
    rows.push(row)
  }
  requireData(!lines.slice(line).some((s) => s.trim()), 'Unexpected extra EIGENVAL rows.')
  return { rows, coords, spin: Number(spin), indexed: true }
}

function xmlPlot(xml, section) {
  const klist = xml.match(/<varray name="kpointlist"[^>]*>([\s\S]*?)<\/varray>/)?.[1] || ''
  const coords = [...klist.matchAll(/<v>([^<]*)<\/v>/g)].map((m) => columns(m[1]))
  const nk = coords.length
  const rows = coords.map((_, i) => [i + 1])
  requireData(
    nk > 0 && nk <= 200000 && coords.every((r) => r.length === 3),
    'Missing, spin-resolved or oversized eigenvalue set.',
  )
  let count = 0,
    nb
  for (const set of section.matchAll(/<set comment="kpoint\s+(\d+)"[^>]*>([\s\S]*?)<\/set>/g)) {
    const index = count % nk
    const values = xmlRows(set[2])
    nb ??= values.length
    requireData(
      Number(set[1]) === index + 1 &&
        nb &&
        nb <= 2048 &&
        nb === values.length &&
        nb * (count + 1) <= 1e6 &&
        count < 2 * nk,
      'Incomplete eigenvalues in vasprun.xml.',
    )
    for (const row of values) rows[index].push(row[0])
    count++
  }
  requireData([nk, 2 * nk].includes(count), 'Incomplete eigenvalues in vasprun.xml.')
  return { rows, coords, spin: count / nk, indexed: true }
}

// Only the explicit final structure is eligible. Never substitute the starting cell.
function finalGeometry(xml) {
  const final = xml.match(/<structure\s+name="finalpos"[^>]*>([\s\S]*?)<\/structure>/)?.[1]
  const atoms = xml.match(/<array\s+name="atoms"[^>]*>([\s\S]*?)<\/array>/)?.[1]
  if (!final || !atoms) return null
  const vectors = (block) => [...(block || '').matchAll(/<v>([^<]*)<\/v>/g)].map((v) => columns(v[1]))
  const lattice = vectors(final.match(/<varray\s+name="basis"[^>]*>([\s\S]*?)<\/varray>/)?.[1])
  const positions = vectors(final.match(/<varray\s+name="positions"[^>]*>([\s\S]*?)<\/varray>/)?.[1])
  const names = [],
    counts = []
  let size = 0
  for (const m of atoms.matchAll(/<rc>\s*<c>\s*([A-Z][a-z]?)\s*<\/c>/g)) {
    if (names.at(-1) !== m[1]) {
      names.push(m[1])
      counts.push(0)
    }
    counts[counts.length - 1]++
    size++
  }
  if (!size || size !== positions.length || lattice.length !== 3 || positions.some((p) => p.length !== 3))
    return null
  const poscar = [
    'vasprun.xml finalpos',
    '1',
    ...lattice.map((v) => v.join(' ')),
    names.join(' '),
    counts.join(' '),
    'Direct',
    ...positions.map((v) => v.join(' ')),
    '',
  ].join('\n')
  const cell = analyzePOSCAR(poscar)
  return { poscar, formula: cell.formula }
}

export function parseVasprun(xml, { plot = false } = {}) {
  requireData(/<modeling\s*>/.test(xml) && /<\/modeling>\s*$/.test(xml), 'Expected a complete vasprun.xml.')
  const last = xml.lastIndexOf('<calculation>')
  requireData(
    last >= 0 && xml.indexOf('</calculation>', last) > last,
    'Missing final calculation in vasprun.xml.',
  )
  const calc = xml.slice(last)
  const result = { warnings: [], energies: [] }
  if (plot) {
    try {
      result.structure = finalGeometry(xml)
    } catch {
      // A malformed final cell should not block independent spectra.
      result.structure = null
    }
  }
  for (const step of xml.matchAll(/<calculation>([\s\S]*?)<\/calculation>/g)) {
    const value = xmlField(step[1].slice(Math.max(0, step[1].lastIndexOf('</scstep>'))), 'e_fr_energy')
    if (value !== undefined) result.energies.push(atomNumber(value))
  }
  const tensor = calc.match(
    /<dielectricfunction(?:\s+comment="density-density")?\s*>([\s\S]*?)<\/dielectricfunction>/,
  )?.[1]
  if (tensor) {
    const re = tensor.match(/<real>([\s\S]*?)<\/real>/)?.[1] || ''
    const im = tensor.match(/<imag>([\s\S]*?)<\/imag>/)?.[1] || ''
    Object.assign(result, opticalTensor(xmlRows(re), xmlRows(im)))
  }
  const dos = calc.match(/<dos>([\s\S]*?)<\/dos>/)?.[1]
  if (dos) {
    try {
      const total = dos.match(/<total>([\s\S]*?)<\/total>/)?.[1] || ''
      const sets = [...total.matchAll(/<set comment="spin\s+\d+"[^>]*>([\s\S]*?)<\/set>/g)].map((m) =>
        xmlRows(m[1]),
      )
      requireData([1, 2].includes(sets.length), 'Unsupported DOS channels.')
      const [up, down] = sets
      if (down)
        requireData(
          up.length === down.length && up.every((r, i) => r[0] === down[i][0]),
          'Spin DOS grid mismatch.',
        )
      result.dos = density(
        down ? up.map(([e, d, n], i) => [e, d, down[i][1], n, down[i][2]]) : up,
        atomNumber(xmlField(dos, 'efermi')),
      )
    } catch (e) {
      result.warnings.push('DOS · ' + e.message)
    }
  }
  const eigen = calc.match(/<eigenvalues>([\s\S]*?)<\/eigenvalues>/)?.[1]
  if (eigen) {
    if (plot) {
      try {
        result.dispersion = xmlPlot(xml, eigen)
      } catch (e) {
        result.warnings.push('EIGENVAL · ' + e.message)
      }
    }
    try {
      result.bands = xmlBands(xml, eigen)
    } catch (e) {
      result.warnings.push('EIGENVAL · ' + e.message)
    }
  }
  requireData(
    result.spectrum ||
      result.dos ||
      result.bands ||
      result.dispersion ||
      result.energies.length ||
      result.structure,
    result.warnings.join(' ') || 'No supported data in vasprun.xml.',
  )
  return result
}

// Prefer strong content signatures so renamed exports still open correctly.
// Keep filename fallbacks for short excerpts and incomplete runs.
export function resultFormat(name, text) {
  const head = text.slice(0, 65536)
  if (/<modeling\s*>/.test(head)) return 'vasprun.xml'
  if (
    /^\s*vasp\.\d|FREE ENERGIE OF THE ION-ELECTRON SYSTEM|frequency dependent\s+(?:IMAGINARY|REAL) DIELECTRIC FUNCTION|E-fermi\s*:/im.test(
      head,
    )
  )
    return 'OUTCAR'
  if (/^\s*\d+\s+F=\s*\S+/m.test(head)) return 'OSZICAR'
  const lines = head.split(/\r?\n/, 6)
  if (lines[3]?.trim() === 'CAR' && lines[5]) {
    const fields = lines[5].trim().split(/\s+/)
    if (fields.length === 3 && fields.every((f) => /^\d+$/.test(f))) return 'EIGENVAL'
    if (fields.length >= 4 && /^\d+$/.test(fields[2])) return 'DOSCAR'
  }
  const format = name.match(/eigenval|doscar|outcar|oszicar/i)?.[0]
  if (format) return format.toUpperCase()
  if (/\.xml$/i.test(name)) return 'vasprun.xml'
  if (/\.(?:csv|txt|dat|tsv)$/i.test(name)) return 'spectrum'
  throw Error('Use EIGENVAL, DOSCAR, OUTCAR, OSZICAR or vasprun.xml.')
}

// Keep this API strict. Other file formats are dispatched by parseCalculation.
export function parseVaspOutput(name, text, options) {
  return parseResult(name, text, true, options)
}
export function parseResult(name, text, vaspOnly = false, { plot = false } = {}) {
  requireData(typeof text === 'string' && text.length <= 80000000, 'Use a text file up to 80 MB.')
  const format = resultFormat(name, text)
  if (format === 'EIGENVAL') {
    const result = { format }
    if (plot) result.dispersion = eigenPlot(text)
    try {
      result.bands = parseEIGENVAL(text, { includeBands: true })
    } catch (e) {
      if (!result.dispersion) throw e
      result.warnings = [e.message]
    }
    return result
  }
  if (format === 'DOSCAR') return { format, dos: parseDOSCAR(text) }
  if (format === 'OUTCAR') return { format, ...parseOUTCAR(text) }
  if (format === 'OSZICAR') {
    const energies = [...text.matchAll(/^\s*\d+\s+F=\s*(\S+)/gm)].map((m) => atomNumber(m[1]))
    requireData(energies.length, 'Expected ionic steps with F= in OSZICAR.')
    return { format, energies }
  }
  if (format === 'vasprun.xml') return { format, ...parseVasprun(text, { plot }) }
  requireData(!vaspOnly, 'Use EIGENVAL, DOSCAR, OUTCAR, OSZICAR or vasprun.xml.')
  return { format, spectrum: parseAbsorption(text) }
}

// SLME after Yu & Zunger. Energy in eV, thickness in nm, alpha in cm^-1.
export function slme(spectrum, { gap, allowed, temperature = 300, thickness = 500 }) {
  checkedSpectrum(spectrum)
  const kT = (kb * temperature) / q
  requireData(
    [gap, allowed, temperature, thickness].every(Number.isFinite) &&
      gap > 0 &&
      allowed >= gap &&
      allowed < hc / 280 &&
      temperature >= 100 &&
      temperature <= 600 &&
      thickness > 0 &&
      thickness <= 1e7,
    'Use 0 < Eg ≤ Eda < 4.43 eV, 100–600 K and a positive thickness up to 10 mm.',
  )
  const low = spectrum[0][0],
    high = spectrum.at(-1)[0]
  requireData(low <= allowed && high > allowed, 'Spectrum must cover the direct allowed onset.')
  const absorption = (e) => {
    let l = 0,
      r = spectrum.length - 1
    while (r - l > 1) {
      const i = (l + r) >> 1
      if (spectrum[i][0] > e) r = i
      else l = i
    }
    const [ea, a] = spectrum[l],
      [eb, b] = spectrum[r]
    const alpha = a + (b - a) * ((e - ea) / (eb - ea))
    return -Math.expm1(-2 * alpha * thickness * 1e-7)
  }
  let power = 0,
    current = 0
  // Trapezoids on the original AM1.5G grid, clipped exactly at both energy limits.
  for (let i = 1; i < am15g.length; i++) {
    const [x0, y0] = am15g[i - 1],
      [x1, y1] = am15g[i]
    power += ((y0 + y1) * (x1 - x0)) / 2
    const a = Math.max(x0, hc / high),
      b = Math.min(x1, hc / allowed)
    if (b <= a) continue
    const amps = (nm) => ((y0 + ((y1 - y0) * (nm - x0)) / (x1 - x0)) * absorption(hc / nm) * nm) / hc
    current += ((amps(a) + amps(b)) * (b - a)) / 2
  }
  // Planck hemispherical photon exitance per eV. Integrate the *total* dark
  // current directly (divide by fr in log space) to avoid underflow.
  const upper = Math.min(high, allowed + 60 * kT)
  const n = Math.ceil((upper - allowed) / (kT / 32))
  const de = (upper - allowed) / n
  let dark = 0
  for (let i = 0; i < n; i++) {
    const e = allowed + (i + 0.5) * de
    dark += (absorption(e) * e ** 2 * Math.exp((allowed - gap - e) / kT)) / -Math.expm1(-e / kT)
  }
  dark *= ((2 * Math.PI * q * (q / h) ** 3) / c ** 2) * de
  requireData(
    current > 0 && dark > 0 && Number.isFinite(current / dark),
    'No significant overlap. Check optical onset, spectrum, temperature and units.',
  )
  const voc = kT * Math.log1p(current / dark)
  let left = 0,
    right = voc
  for (let i = 0; i < 64; i++) {
    const mid = (left + right) / 2
    if (current + dark > dark * Math.exp(mid / kT) * (1 + mid / kT)) left = mid
    else right = mid
  }
  const vmp = (left + right) / 2
  const amps = (v) => (current - dark * Math.expm1(v / kT)) / 10 // mA/cm²
  const jmp = amps(vmp),
    pmp = vmp * jmp * 10
  return {
    pce: (100 * pmp) / power,
    power,
    voc,
    jsc: current / 10,
    j0: dark / 1e4,
    ff: (100 * pmp) / (voc * current),
    vmp,
    jmp,
    fr: Math.exp((gap - allowed) / kT),
    limited: high < hc / 280,
    curve: Array.from({ length: 151 }, (_, i) => {
      const v = (voc * i) / 150
      return { v, j: i === 150 ? 0 : amps(v) }
    }),
  }
}
