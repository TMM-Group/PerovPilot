import { atomNumber } from './atom.js'

// CIF 1.x data blocks, with quoted values, row wrapping and multiline fields.
// Only cell parameters, ordered atom sites and symmetry operations are consumed.
const fail = (reason) => {
  throw Error(reason)
}
function tokenize(input) {
  let multi = false
  const tokens = []
  for (const line of input.split(/\r?\n/)) {
    if (line.startsWith(';')) {
      multi = !multi
      if (multi) tokens.push('?')
      continue
    }
    if (multi) continue
    const re = /\s*(?:"([^"]*)"(?=\s|$)|'([^']*)'(?=\s|$)|(\S+))/gy
    let part
    while ((part = re.exec(line))) {
      if (part[3]?.startsWith('#')) break
      tokens.push(part[1] ?? part[2] ?? part[3])
      if (tokens.length > 1_000_000) fail('CIF exceeds the reader limit.')
    }
  }
  if (multi) fail('Incomplete CIF data.')
  return tokens
}
const tag = (x) => x.toLowerCase().replaceAll('.', '_')
function value(x) {
  const token = String(x).replace(/\(\d+\)(?=[eE]|$)/, '')
  const ratio = token.match(/^([+-]?\d+)\/(\d+)$/)
  return ratio && Number(ratio[2]) > 0 ? atomNumber(ratio[1]) / atomNumber(ratio[2]) : atomNumber(token)
}
const symTags = ['_space_group_symop_operation_xyz', '_symmetry_equiv_pos_as_xyz']
function readTags(input) {
  const tokens = tokenize(input)
  const scalar = new Map(),
    ops = [],
    sites = []
  let blocks = 0
  for (let i = 0; i < tokens.length; ) {
    const key = tag(tokens[i++])
    if (key.startsWith('data_') && ++blocks > 1) fail('Use one CIF data block at a time.')
    if (key.startsWith('_')) {
      scalar.set(key, tokens[i++])
      if (symTags.includes(key)) ops.push(scalar.get(key))
    } else if (key === 'loop_') {
      const headers = []
      while (tokens[i]?.startsWith('_')) headers.push(tag(tokens[i++]))
      if (!headers.length) fail('Incomplete CIF data.')
      const sym = headers.findIndex((h) => symTags.includes(h))
      const index = (h) => headers.indexOf('_atom_site_' + h)
      const xyz = ['x', 'y', 'z'].map((k) => index('fract_' + k))
      const elem = index('type_symbol') >= 0 ? index('type_symbol') : index('label')
      while (i < tokens.length && !/^(?:_|loop_|stop_|data_|save_)/i.test(tokens[i])) {
        if (i + headers.length > tokens.length) fail('Incomplete CIF data.')
        if (sym >= 0) ops.push(tokens[i + sym])
        if (xyz.every((j) => j >= 0)) {
          if (elem < 0) fail('Missing element symbols.')
          const occupancy = index('occupancy'),
            mult = index('symmetry_multiplicity')
          if (occupancy >= 0 && value(tokens[i + occupancy]) !== 1) fail('Partial occupancy is unsupported.')
          const element = tokens[i + elem].match(/^([A-Z][a-z]?)(?=[^a-zA-Z]|$)/)?.[1]
          sites.push({
            element,
            coords: xyz.map((j) => value(tokens[i + j])),
            multiplicity: mult >= 0 && !/^[?.]$/.test(tokens[i + mult]) ? value(tokens[i + mult]) : null,
          })
          if (sites.length > 50000) fail('CIF exceeds the reader limit.')
        }
        i += headers.length
      }
    }
  }
  return { scalar, ops, sites }
}

function latticeFromTags(tags) {
  const [a, b, c] = ['a', 'b', 'c'].map((k) => value(tags.get('_cell_length_' + k)))
  const [alpha, beta, gamma] = ['alpha', 'beta', 'gamma'].map(
    (k) => (value(tags.get('_cell_angle_' + k)) * Math.PI) / 180,
  )
  if (Math.min(a, b, c) <= 0 || [alpha, beta, gamma].some((v) => v <= 0 || v >= Math.PI))
    fail('Invalid CIF cell.')
  const x = Math.cos(beta),
    y = (Math.cos(alpha) - x * Math.cos(gamma)) / Math.sin(gamma)
  if (1 - x * x - y * y <= 1e-12) fail('Invalid CIF cell.')
  return [
    [a, 0, 0],
    [b * Math.cos(gamma), b * Math.sin(gamma), 0],
    [c * x, c * y, c * Math.sqrt(1 - x * x - y * y)],
  ]
}

// Parse only signed axes and decimal / rational translations. Never evaluate input.
function explicitOp(expression) {
  const parts = expression.toLowerCase().replace(/\s/g, '').split(',')
  if (parts.length !== 3) fail('Invalid CIF symmetry operation.')
  const rows = parts.map((part) => {
    const terms = part.match(/[+-]?[^+-]+/g)
    if (!terms || terms.join('') !== part) fail('Invalid CIF symmetry operation.')
    const row = [0, 0, 0, 0]
    for (const term of terms) {
      const m = term.match(/^([+-]?)(?:([xyz])|((?:\d+\.?\d*|\.\d+))(?:\/(\d+))?)$/)
      if (!m || Number(m[4]) === 0) fail('Invalid CIF symmetry operation.')
      const sign = m[1] === '-' ? -1 : 1
      if (m[2]) row['xyz'.indexOf(m[2])] += sign
      else row[3] += (sign * Number(m[3])) / Number(m[4] ?? 1)
    }
    return row
  })
  const [[a, b, c], [d, e, f], [g, h, i]] = rows
  if (Math.abs(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)) !== 1)
    fail('Invalid CIF symmetry operation.')
  return ([x, y, z]) => rows.map(([u, v, w, t]) => u * x + v * y + w * z + t)
}
async function resolveOps(scalar) {
  const first = (...names) => names.map((k) => scalar.get(k)).find((x) => x && !/^[?.]$/.test(x))
  const num = first('_space_group_it_number', '_symmetry_int_tables_number')
  const symbol = first(
    '_space_group_name_h-m_alt',
    '_symmetry_space_group_name_h-m',
    '_space_group_name_h-m_ref',
  )
  const hall = first('_space_group_name_hall', '_symmetry_space_group_name_hall')
  const setting = first('_space_group_it_coordinate_system_code')
  if (!hall && (!num || +num === 1) && (!symbol || /^P\s*1$/i.test(symbol))) return [(xyz) => xyz]
  const { groupOperations } = await import('./atomMoyo.js')
  const operations = await groupOperations({ number: num && value(num), symbol, hall, setting })
  // moyo uses column-major rotation matrices.
  return operations.map(
    ({ rotation: r, translation: t }) =>
      ([x, y, z]) =>
        t.map((offset, j) => offset + r[j] * x + r[j + 3] * y + r[j + 6] * z),
  )
}

export async function readCif(input) {
  const { scalar, ops, sites } = readTags(input)
  if (!sites.length) fail('CIF requires fractional atom sites.')
  const lattice = latticeFromTags(scalar)
  if (ops.length > 384) fail('CIF exceeds the reader limit.')
  const transforms = ops.length ? ops.map(explicitOp) : await resolveOps(scalar)
  if (!transforms.length || transforms.length * sites.length > 1_000_000)
    fail('CIF exceeds the reader limit.')
  const expanded = []
  for (const site of sites) {
    const orbit = new Set()
    for (const transform of transforms) {
      const coords = transform(site.coords).map((v) => v - Math.floor(v))
      const key = coords.map((v) => Math.round(v * 1e6) % 1e6).join(',')
      if (orbit.has(key)) continue
      orbit.add(key)
      expanded.push({ element: site.element, coords })
      if (expanded.length > 50000) fail('CIF exceeds the reader limit.')
    }
    if (site.multiplicity != null && orbit.size !== site.multiplicity)
      fail('CIF multiplicity disagrees with symmetry.')
  }
  return {
    format: 'CIF',
    lattice,
    sites: expanded,
    direct: true,
    assumedSetting: !ops.length && transforms.length > 1,
  }
}
