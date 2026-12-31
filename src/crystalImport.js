import { analyzePOSCAR, atomElements, atomNumber, directPOSCAR, geometryOnly } from './atom.js'
import { readCif } from './crystalCif.js'

const bohr = 0.529177210903
const numbers = (x) => x.trim().split(/\s+/).map(atomNumber)
function check(ok, msg = 'Incomplete crystal structure.') {
  if (!ok) throw Error(msg)
}
const elements = [...atomElements]
const elementOf = (s) => (/^\d+$/.test(s) ? elements[Number(s) - 1] : s)
const vector = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)
function xyz(text) {
  const [count, comment, ...lines] = text.trimEnd().split('\n')
  check(
    Number.isInteger(+count) && +count > 0 && +count <= 50000 && lines.length === +count,
    'Provide a single XYZ frame with its atom count and comment line.',
  )
  const attributes = comment.match(/\bProperties\s*=\s*"?([^"\s]+)/i)?.[1].split(':')
  let symbol = 0,
    position = 1
  if (attributes) {
    symbol = position = -1
    let col = 0
    for (let i = 0; i < attributes.length; i += 3) {
      const name = attributes[i],
        width = Number(attributes[i + 2])
      check(Number.isInteger(width) && width > 0)
      if (name === 'species' || name === 'Z') symbol = col
      if (name === 'pos' && width === 3) position = col
      col += width
    }
    check(position >= 0 && symbol >= 0, 'Extended XYZ requires species and pos columns.')
  }
  const sites = lines.map((line) => {
    const parts = line.trim().split(/\s+/)
    return { element: elementOf(parts[symbol]), coords: parts.slice(position, position + 3).map(atomNumber) }
  })
  const cell = comment.match(/\bLattice\s*=\s*["']([^"']+)["']/i)
  check(cell || !/\bLattice\s*=/i.test(comment), 'Invalid XYZ lattice.')
  const pbc = comment.match(/\bpbc\s*=\s*["']([^"']+)["']/i)?.[1]
  if (cell && (!pbc || /^(?:T|true|1)\s+(?:T|true|1)\s+(?:T|true|1)$/i.test(pbc.trim()))) {
    const v = numbers(cell[1])
    check(v.length === 9, 'Invalid XYZ lattice.')
    return { format: 'extXYZ', lattice: [v.slice(0, 3), v.slice(3, 6), v.slice(6)], sites }
  }
  // Center a non-periodic point set for the viewer only. No lattice is inferred for calculations.
  const bounds = [0, 1, 2].map((i) => {
    const axis = sites.map((s) => s.coords[i])
    const low = Math.min(...axis),
      high = Math.max(...axis)
    return [low - 2, high - low + 4]
  })
  const offset = bounds.map((b) => b[0])
  const lattice = bounds.map((b, i) => bounds.map((_, j) => (i === j ? b[1] : 0)))
  for (const s of sites) s.coords = s.coords.map((v, i) => v - offset[i])
  return { format: 'XYZ', lattice, sites, nonPeriodic: true, offset }
}
function xsf(text) {
  const lines = text
    .split('\n')
    .map((s) => s.split('#')[0].trim())
    .filter(Boolean)
  const start = lines.findIndex((s) => /^PRIMVEC$/i.test(s))
  const atoms = lines.findIndex((s) => /^PRIMCOORD$/i.test(s))
  check(
    start >= 0 && atoms >= 0 && !lines.some((s) => /^(ANIMSTEPS|SLAB|POLYMER)/i.test(s)),
    'Use a single 3D XSF with PRIMVEC and PRIMCOORD.',
  )
  const lattice = lines.slice(start + 1, start + 4).map(numbers)
  const [count, mode] = numbers(lines[atoms + 1] || '')
  check(Number.isInteger(count) && count > 0 && count <= 50000 && mode === 1)
  const sites = lines.slice(atoms + 2, atoms + 2 + count).map((line) => {
    const [e, ...values] = line.split(/\s+/)
    return { element: elementOf(e), coords: values.slice(0, 3).map(atomNumber) }
  })
  check(sites.length === count)
  return { format: 'XSF', lattice, sites }
}
function espresso(text) {
  const lines = text
    .split('\n')
    .map((s) => s.split('!')[0].trim())
    .filter(Boolean)
  const card = (key) => {
    const matches = lines.flatMap((s, i) =>
      new RegExp('^' + key + '(?:\\s|[({]|$)', 'i').test(s) ? [i] : [],
    )
    check(matches.length === 1, 'Provide one QE CELL_PARAMETERS and ATOMIC_POSITIONS block.')
    const i = matches[0]
    return [
      i,
      lines[i]
        .slice(key.length)
        .replace(/[\s{}()]/g, '')
        .toLowerCase(),
    ]
  }
  const [l, unit] = card('CELL_PARAMETERS'),
    [p, pos] = card('ATOMIC_POSITIONS')
  const input = lines.join('\n')
  const count = Number(input.match(/\bnat\s*=\s*(\d+)/i)?.[1])
  check(
    Number.isInteger(count) && count > 0 && count <= 50000 && !/\bibrav\s*=\s*(?!0\b)[+-]?[1-9]/i.test(input),
    'Use a QE input with ibrav = 0 and nat.',
  )
  const scale = (unit) => {
    if (unit === 'angstrom') return 1
    if (unit === 'bohr') return bohr
    if (unit === 'alat' || !unit) {
      const a = input.match(/(?:^|[,\s])A\s*=\s*([^\s,/]+)/i)?.[1]
      const celldm = input.match(/\bcelldm\s*\(\s*1\s*\)\s*=\s*([^\s,/]+)/i)?.[1]
      if (a && !celldm && atomNumber(a) > 0) return atomNumber(a)
      if (celldm && !a && atomNumber(celldm) > 0) return atomNumber(celldm) * bohr
    }
    throw Error('Use explicit QE units or set alat with A or celldm(1).')
  }
  const direct = pos === 'crystal'
  const unitL = scale(unit),
    unitP = direct ? 1 : scale(pos)
  const lattice = lines.slice(l + 1, l + 4).map((line) => numbers(line).map((x) => x * unitL))
  const sites = lines.slice(p + 1, p + 1 + count).map((line) => {
    const [name, ...values] = line.split(/\s+/)
    check(
      values.length === 3 || (values.length === 6 && values.slice(3).every((x) => x === '1')),
      'Only unconstrained QE atomic coordinates are supported.',
    )
    return {
      element: name.match(/^([A-Z][a-z]?)(?:[_\d].*)?$/)?.[1],
      coords: values.slice(0, 3).map((v) => atomNumber(v) * unitP),
    }
  })
  check(sites.length === count)
  return { format: 'QE', lattice, sites, direct }
}
function jsonCrystal(text) {
  let obj
  try {
    obj = JSON.parse(text)
  } catch {
    throw Error('Invalid structure JSON.')
  }
  const data = obj?.structure ?? obj
  check(Array.isArray(data?.sites) && data.sites.length <= 50000, 'Use a pymatgen Structure JSON.')
  const sites = data.sites.map((s) => {
    check(
      Array.isArray(s?.species) && s.species.length === 1 && s.species[0]?.occu === 1,
      'Partial occupancy is unsupported.',
    )
    check(
      !s.properties?.selective_dynamics?.includes(false),
      'Constrained JSON requires conversion to POSCAR.',
    )
    return { element: s.species[0].element, coords: s.abc }
  })
  check(
    !data.lattice?.pbc ||
      (Array.isArray(data.lattice.pbc) &&
        data.lattice.pbc.length === 3 &&
        data.lattice.pbc.every((x) => x === true)),
  )
  return { format: 'pymatgen', lattice: data.lattice?.matrix, sites, direct: true }
}
function normalize({ format, lattice, sites, direct, offset, nonPeriodic, assumedSetting }) {
  check(
    Array.isArray(lattice) &&
      lattice.length === 3 &&
      lattice.every(vector) &&
      sites?.length &&
      sites.length <= 50000,
  )
  const groups = new Map()
  for (const { element, coords } of sites) {
    check(atomElements.has(element), 'Missing element symbols.')
    check(vector(coords))
    if (!groups.has(element)) groups.set(element, [])
    groups.get(element).push(coords.join(' '))
  }
  const lines = [...groups.values()]
  const geometry = [
    'PerovPilot ' + format,
    '1',
    ...lattice.map((v) => v.join(' ')),
    [...groups.keys()].join(' '),
    lines.map((g) => g.length).join(' '),
    direct ? 'Direct' : 'Cartesian',
    ...lines.flat(),
    '',
  ].join('\n')
  return { text: directPOSCAR(analyzePOSCAR(geometry)), format, offset, nonPeriodic, assumedSetting }
}
export async function importCrystal(name, raw) {
  check(raw.length <= 1e7 && !raw.includes('\0'), 'Use a text structure file up to 10 MB.')
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let parsed
  if (/\.cif$/i.test(name) || /^\s*_cell_length_a\s+/im.test(text)) parsed = await readCif(text)
  else if (/\.(?:ext)?xyz$/i.test(name) || /^\s*\d+\s*\n.*Lattice\s*=/i.test(text)) parsed = xyz(text)
  else if (/\.xsf$/i.test(name) || /^\s*PRIMVEC\s*$/im.test(text)) parsed = xsf(text)
  else if (/\.json$/i.test(name) || /^\s*\{/.test(text)) parsed = jsonCrystal(text)
  else if (/^\s*CELL_PARAMETERS\b/im.test(text) || /\.(?:pwi|pw\.in|qe)$/i.test(name)) parsed = espresso(text)
  else {
    const geometry = /contcar/i.test(name) ? geometryOnly(text) : text
    analyzePOSCAR(geometry)
    return {
      name,
      text: geometry,
      format: /contcar/i.test(name) ? 'CONTCAR' : 'POSCAR',
      stripped: geometry !== text,
    }
  }
  return { name, ...normalize(parsed) }
}
