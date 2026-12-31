// Read only the documented numeric fields. No YAML constructors, HTML or external files.
import { atomNumber } from './atom.js'
import { parseVaspOutput, resultFormat, checkedSpectrum } from './atomResults.js'

const capacity = 1_000_000
const errors = {
  format: [
    'Select a table type or use a supported calculation file.',
    '请指定表格类型，或选择下列计算文件。',
  ],
  grid: [
    'Use at least two points, a consistent number of columns and an increasing path.',
    '至少需要两个采样点，请检查各行列数与路径递增顺序。',
  ],
  size: [
    'Limit the plot to 200,000 rows, 1,024 branches and one million values.',
    '最多支持 20 万行、1,024 条分支及 100 万个数据值。',
  ],
  phonopy: [
    'Incomplete Phonopy band.yaml. Check the q points, segments and frequencies.',
    '请检查 Phonopy band.yaml 中的 q 点、路径分段和频率是否完整。',
  ],
  bandGrid: ['Every band must have the same sampling grid.', '各条能带的路径采样点必须一致。'],
  units: [
    'Check the units. Use eV for energy, cm⁻¹ for absorption and THz for phonons.',
    '请核对单位。能量用 eV，吸收系数用 cm⁻¹，声子频率用 THz。',
  ],
  dos: [
    'Use energy and total DOS, or a dos.x file including integrated DOS.',
    '请提供能量与总态密度两列，或含积分态密度的 dos.x 文件。',
  ],
}

function requireField(ok, code) {
  if (ok) return
  const error = new Error(errors[code][0])
  error.zh = errors[code][1]
  throw error
}
const fields = (s) => {
  requireField(s.length < 500000, 'size')
  return s
    .trim()
    .split(/\s*[,;]\s*|\s+/)
    .map(atomNumber)
}
function checkSize(n, width) {
  requireField(n <= 200000 && width <= 1024 && n * width <= capacity, 'size')
}
function checkGrid(rows) {
  const count = rows[0]?.length
  requireField(
    rows.length > 1 &&
      count >= 2 &&
      rows.at(-1)[0] > rows[0][0] &&
      rows.every(
        (r, i) =>
          r.length === count &&
          (!i || r[0] >= rows[i - 1][0]) &&
          r.every((x) => Number.isFinite(x) && Math.abs(x) < 1e100),
      ),
    'grid',
  )
  checkSize(rows.length, count - 1)
  return rows
}
const symmetryLabel = (s) =>
  s
    .trim()
    .replace(/["'${}]/g, '')
    .replace(/\\*Gamma/gi, 'Γ')
    .replace(/\\*mathrm/g, '')
    .slice(0, 16)

export function parsePhonopy(text) {
  const rows = [],
    labels = [],
    lengths = [],
    coords = []
  let row,
    block = '',
    nq,
    natom,
    npath,
    count = 0
  for (const [raw] of text.matchAll(/[^\r\n]+/g)) {
    const line = raw.split('#', 1)[0].trim()
    if (!line) continue
    const match = line.match(/^(?:-\s*)?([\w-]+)\s*:\s*(.*)$/)
    if (!match) {
      if (block === 'labels') {
        const pair = line.match(/^-\s*\[\s*([^,]+),\s*([^\]]+)\]/)
        if (pair) labels.push([symmetryLabel(pair[1]), symmetryLabel(pair[2])])
      }
      if (block === 'segment_nqpoint' && /^-\s*\d+$/.test(line)) lengths.push(atomNumber(line.slice(1)))
      continue
    }
    const [, key, value] = match
    block = key
    if (key === 'nqpoint') nq = atomNumber(value)
    if (key === 'natom') natom = atomNumber(value)
    if (key === 'npath') npath = atomNumber(value)
    if (key === 'segment_nqpoint' && value) {
      for (const n of fields(value.replace(/[\[\]]/g, ''))) lengths.push(n)
    }
    if (key === 'frequency_unit') requireField(/^["']?THz["']?$/i.test(value), 'units')
    if (key === 'q-position') {
      const point = fields(value.replace(/[\[\]]/g, ''))
      requireField(point.length === 3, 'phonopy')
      coords.push(point)
      row = [NaN]
      rows.push(row)
      checkSize(rows.length, 1)
    } else if (key === 'distance') {
      requireField(row && !Number.isFinite(row[0]), 'phonopy')
      row[0] = atomNumber(value)
    } else if (key === 'frequency') {
      requireField(row, 'phonopy')
      requireField(++count <= capacity && row.length <= 1024, 'size')
      row.push(atomNumber(value))
    }
  }
  requireField(
    rows.length > 1 &&
      (nq == null || nq === rows.length) &&
      (natom == null || rows[0].length === 3 * natom + 1) &&
      (npath == null || !lengths.length || npath === lengths.length) &&
      (!lengths.length ||
        (lengths.every((n) => Number.isInteger(n) && n >= 2) &&
          lengths.reduce((a, b) => a + b, 0) === rows.length)),
    'phonopy',
  )
  checkGrid(rows)
  const breaks = [],
    ticks = []
  let i = 0
  function tick(x, label) {
    if (!label) return
    const last = ticks.at(-1)
    if (last && last[0] === x) {
      if (last[1] !== label) last[1] += '|' + label
    } else ticks.push([x, label])
  }
  lengths.forEach((n, j) => {
    if (i) breaks.push(i)
    tick(rows[i][0], labels[j]?.[0])
    tick(rows[i + n - 1][0], labels[j]?.[1])
    i += n
  })
  return { format: 'Phonopy · band.yaml', phonons: { rows, breaks, ticks, coords } }
}

// Tables are interpreted only with a recognizable signature or an explicit choice.
function tableData(text, kind) {
  const blocks = []
  let block,
    header = '',
    values = 0
  for (const [raw] of text.matchAll(/[^\r\n]+/g)) {
    const line = raw.trim()
    if (!line) continue
    if (/^[#!]/.test(line) || (!values && /^[a-zA-Zα]/.test(line))) {
      if (!values && header.length < 8192) header += line + ' '
      continue
    }
    const r = fields(line.split(/[#!]/, 1)[0])
    requireField(r.length >= 2, 'grid')
    if (!block || (kind === 'bands' && r[0] < block.at(-1)[0])) {
      block = []
      blocks.push(block)
    }
    requireField((values += r.length - 1) <= capacity && blocks.length <= 1024, 'size')
    block.push(r)
    checkSize(block.length, r.length - 1)
  }
  requireField(blocks.length, 'grid')
  if (kind === 'phonons') requireField(!/cm\s*\^?[-⁻]1|cm⁻¹|eV|GHz/i.test(header), 'units')
  else requireField(!/(?:^|[^a-z])(?:Ry|Ha|hartree|meV|keV|GHz|THz)(?:$|[^a-z])/i.test(header), 'units')
  const rows = checkGrid(blocks[0])
  if (blocks.length > 1) {
    requireField(
      rows[0].length === 2 &&
        blocks.every(
          (b) => b.length === rows.length && b.every((r, i) => r.length === 2 && r[0] === rows[i][0]),
        ),
      'bandGrid',
    )
    return { rows: rows.map(([x], i) => [x, ...blocks.map((b) => b[i][1])]), header }
  }
  return { rows, header }
}

function parseTable(text, kind, name) {
  const { rows, header } = tableData(text, kind)
  if (kind === 'absorption') {
    requireField(
      !/(?:^|[^a-z])nm(?:$|[^a-z])|wavelength|(?:^|[^c])m\s*\^?\s*(?:-1|⁻¹)|dos|band|%|absorbance|reflectance|transmittance/i.test(
        header,
      ),
      'units',
    )
    return { format: 'α · cm⁻¹', spectrum: checkedSpectrum(rows) }
  }
  if (kind === 'dos') {
    const qe = /int(?:egrated)?\.?\s*dos/i.test(header) || /\.dos$/i.test(name)
    const width = rows[0].length
    requireField(
      (width === 2 || (qe && [3, 4].includes(width))) && rows.every((r, i) => !i || r[0] > rows[i - 1][0]),
      'dos',
    )
    const ef = header.match(/\bE_?F(?:ermi)?\s*[:=]\s*([-.+\dDEde]+)/i)
    const fermi = ef ? atomNumber(ef[1]) : null
    const relative = /E\s*[-−]\s*E_?F/i.test(header) || /E_minus_EF/i.test(header)
    return {
      format: qe ? 'Quantum ESPRESSO · dos.x' : 'DOS',
      dos: {
        fermi,
        relative: relative || fermi != null,
        rows: rows.map(([x, d, other]) => [
          relative ? x : x - (fermi ?? 0),
          d,
          ...(width === 4 ? [other] : []),
        ]),
      },
    }
  }
  if (kind === 'phonons') return { format: 'THz', phonons: { rows } }
  return { format: /\.gnu$/i.test(name) ? 'Quantum ESPRESSO · bands.x' : 'E · eV', dispersion: { rows } }
}

export function parseCalculation(name, raw, choice = 'auto') {
  requireField(typeof raw === 'string' && raw.length <= 80e6, 'size')
  const text = raw.replace(/^\uFEFF/, '')
  const head = text.slice(0, 65536)
  if (/\.ya?ml$/i.test(name) || (/^\s*nqpoint\s*:/m.test(head) && /q-position\s*:/.test(head)))
    return parsePhonopy(text)
  let native
  try {
    native = resultFormat(name, text)
  } catch {
    /* test other signatures */
  }
  if (native && native !== 'spectrum') return parseVaspOutput(name, text, { plot: true })
  let kind = choice
  if (kind === 'absorption' && /(?:^|[._-])t?dos(?:$|[._-])|phonon|\.gnu$/i.test(name))
    requireField(false, 'units')
  const title = head.trim().split(/\r?\n/, 1)[0]
  if (kind === 'auto') {
    if (/phonon/i.test(name) || /THz/i.test(title)) kind = 'phonons'
    else if (
      /int(?:egrated)?\.?\s*dos|\bdos\s*\(/i.test(title) ||
      /(?:^|[._-])t?dos(?:$|[._-])/i.test(name) ||
      /dos_states/i.test(title)
    )
      kind = 'dos'
    else if (/absorp|alpha/i.test(name) || /alpha|absorp|α/i.test(title)) kind = 'absorption'
    else if (/(?:^|[._-])bands?(?:$|[._-])|\.gnu$/i.test(name) || /^#?\s*k[_ ,\t]/i.test(title))
      kind = 'bands'
    else requireField(false, 'format')
  }
  return parseTable(text, kind, name)
}
