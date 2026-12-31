// Keep each observation tied to exactly one sentence or table row. Never fill
// missing fields using another sentence, or generate a curve from a summary.
export const metricUnits = { Voc: 'V', Jsc: 'mA/cm²', FF: '%', PCE: '%' }
export function normalized(text) {
  return text
    .normalize('NFKC')
    .replace(/[\u0002−–‐‑‒⁻]/g, '-')
    .replace(/\u00ad/g, '')
    .replace(/([a-z])-\s*\n\s*([a-z])/g, '$1$2')
    .replace(/(\d)\s*°\s*C\b/gi, '$1 °C')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([,.])/g, '$1')
}

export function sentences(text) {
  return normalized(text)
    .split(
      /\n\s*\n|(?<=[。！？;；])|(?<!\b(?:figs?|eqs?|dr|al|ref|no|ca|vs|e\.g|i\.e|r\.p\.m)\.)(?<=\.)\s+(?=[A-Z\u4e00-\u9fff(])/i,
    )
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}
export function excerpt(text, start, end) {
  const from = Math.max(0, start - 150)
  const to = Math.min(text.length, end + 160)
  return (from ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '')
}

const fields = [
  ['Band gap', /\bE[ _-]?g\b|band[- ]?gap|禁带宽度|带隙/giu, /ev(?![a-z])/i, 'eV'],
  [
    'PCE',
    /\bpce(?:\s*(?:max|ave|avg))?\b|power\s+conversion\s+efficiency|光电?转化效率|光电?转换效率/giu,
    /%/,
    '%',
  ],
  ['Voc', /\bv[ _-]*oc\b|open[- ]circuit voltage|开路电压/giu, /m?v(?![a-z])/i, 'V'],
  [
    'Jsc',
    /\bj[ _-]*sc\b|short[- ]circuit current density|短路电流密度/giu,
    /[mμu]?a\s*(?:\/|·|\*)?\s*c?m\s*\^?\s*-?\s*2(?!\d)/i,
    'mA/cm²',
  ],
  ['FF', /\bff\b|fill factor|填充因子/giu, /%/, '%'],
  ['T80', /\bt[ _-]*80\b/giu, /(?:hours?|hrs?|h|days?|d|minutes?|min)(?![a-z])|小时|时|天|分钟/i, 'h'],
]
const link =
  '(?:[\\s:：=><~≈≃≥≤,()（）-]|的|为|达|到|超过|约|是|高|至|可|了|of|is|was|reached|reaches|achieved|obtained|exceeded|approximately|up to|as high as|over|at|about|a maximum of){0,24}'
const number = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)(?:\\s*±\\s*(\\d+(?:\\.\\d+)?))?'
const patterns = fields.map(([field, label, unit, standard]) => ({
  field,
  label,
  standard,
  after: new RegExp('^' + link + number + '\\s*(' + unit.source + ')', 'iu'),
  before: new RegExp('(?:^|[^\\d.,])' + number + '\\s*(' + unit.source + ')[\\s(（]*$', 'iu'),
}))

function scale(field, unit) {
  if (field === 'Voc' && /^mv$/i.test(unit)) return 0.001
  if (field === 'Jsc') {
    const prefix = unit.toLowerCase()[0]
    return (prefix === 'm' ? 1 : prefix === 'a' ? 1000 : 0.001) * (/cm/i.test(unit) ? 1 : 0.0001)
  }
  if (field === 'T80') return /^d|天/i.test(unit) ? 24 : /^m|分钟/i.test(unit) ? 1 / 60 : 1
  return 1
}
function convert(value, multiplier) {
  return +(Number(value.replaceAll(',', '')) * multiplier).toPrecision(10)
}

export function sampleName(text) {
  const id =
    text.match(
      /\b([A-Z][A-Za-z\d.:+()-]*\d[A-Za-z\d.:+()-]*|[A-Z][A-Z0-9:-]{1,22}|control|reference|pristine|untreated|treated|target|modified|optimized|champion|best|baseline|[24]-T)\s+(?:devices?|cells?|samples?|PSCs?)\b/,
    ) ||
    text.match(/\b(sample|device|cell)\s+([A-Z]\d{0,3})(?!\w)/) ||
    text.match(/(对照组?|参照|未处理|处理后|最佳|最优|改性|目标|样品\s*[A-Z\d]+)(?:器件|电池|样品)?/)
  if (id) return id[0]
  return text.match(/^With ([A-Za-zα-ω][\w:().+\-α-ω]{1,25}), (?:the |a )?(?:device|cell|PSC)/)?.[1]
}

function reportedAs(text) {
  if (/certified|certification|认证/i.test(text)) return 'certified'
  if (/stabili[sz]ed|steady[- ]state|稳态/i.test(text)) return 'stabilized'
  if (/average|mean\b|pce\s*(?:ave|avg)|平均/i.test(text)) return 'average'
  if (/champion|peak|maximum|highest|best|pce\s*max|最佳|最高|最优/i.test(text)) return 'best'
  if (/reverse scan|反向扫描|反扫/i.test(text)) return 'reverse'
  if (/forward scan|正向扫描|正扫/i.test(text)) return 'forward'
}

function isComparison(text, field) {
  return (
    field === 'PCE' &&
    /(?:retention|retained|retain(?:ing|s)?|relative (?:change|increase)|(?:pce|efficiency) (?:loss|drop|reduction)|initial (?:value|pce)|保持|衰减|初始|提升率)/i.test(
      text,
    )
  )
}
export function paperEvidence(raw, page) {
  const hits = []
  let seq = 0
  for (const sentence of sentences(raw)) {
    if (hits.length >= 100) break
    const matches = []
    for (const { field, label, standard, after, before } of patterns) {
      for (const m of sentence.matchAll(label)) {
        const start = m.index,
          end = start + m[0].length
        const forward = after.exec(sentence.slice(end, end + 85))
        const result = forward || before.exec(sentence.slice(Math.max(0, start - 42), start))
        if (!result) continue
        const local = sentence.slice(Math.max(0, start - 52), end + result[0].length + 26)
        if (
          /\b(?:loss|deficit|deviation|discrepancy|difference|drop|improvement|increase|decrease)\b/i.test(
            sentence.slice(Math.max(0, start - 30), end),
          )
        )
          continue
        if (
          /\b(?:previously|reported by|for example|prior work|recent record|have now reached|up to date)\b/i.test(
            sentence,
          ) &&
          !/\b(?:we|our)\b/i.test(sentence) &&
          /\)\s*\.?$|%\.\d+|\[\d+\]/.test(sentence)
        )
          continue
        if (
          isComparison(local, field) ||
          /\b(?:normalized|relative|initial)\s*$/i.test(sentence.slice(Math.max(0, start - 16), start))
        )
          continue
        if (
          field === 'PCE' &&
          /\b(?:FF|fill factor|Jsc|Voc)\b.{0,8}\band\s+(?:power conversion efficiency\s*\()?(?:PCE)?$/i.test(
            sentence.slice(Math.max(0, start - 55), start),
          )
        )
          continue
        const multiplier = scale(field, result[3])
        const value = convert(result[1], multiplier)
        if (
          !(value > 0) ||
          !Number.isFinite(value) ||
          (standard === '%' && value > 100) ||
          (field === 'Voc' && value > 10)
        )
          continue
        const context = sentence
          .slice(Math.max(0, start - 60), end)
          .split(/[,;]|\b(?:and|with)\b/i)
          .at(-1)
        const qualifier = reportedAs(context)
        const extra = result[2] ? { uncertainty: convert(result[2], multiplier) } : {}
        const bound = forward?.[0].match(/[<>≤≥≈~]/)?.[0]
        if (bound) extra.bound = bound
        if (matches.some((v) => v.field === field && v.value === value && Math.abs(v.pos - start) < 45))
          continue
        matches.push({ field, value, unit: standard, pos: start, qualifier, ...extra })
      }
    }
    if (!matches.length) continue
    matches.sort((a, b) => a.pos - b.pos)
    const group = ++seq
    const sample = sampleName(sentence)

    const multi = /respectively|compared with|versus|\bwhereas\b|分别|相比/i.test(sentence)
    const keys = new Set()
    let row = 0
    for (const { pos, ...m } of matches) {
      if (
        multi ||
        keys.has(m.field) ||
        (m.qualifier && matches.some((e) => e.pos < pos && e.qualifier && e.qualifier !== m.qualifier))
      ) {
        keys.clear()
        row++
      }
      keys.add(m.field)
      const snippet = excerpt(sentence, pos, pos + 25)
      const area =
        m.field === 'PCE' &&
        sentence
          .slice(pos, pos + 90)
          .match(/(?:area (?:of |was |为)?|over |on )(\d+(?:\.\d+)?)\s*(mm|cm)\s*2\b/i)
      const areaLabel = area ? area[1] + ' ' + area[2] + '²' : undefined
      if (m.field === 'PCE' && !m.qualifier && /certification/i.test(sentence)) m.qualifier = 'certified'
      const metric = m.field in metricUnits
      hits.push({
        ...m,
        page,
        snippet,
        candidate: true,
        ...(metric
          ? {
              group: 'text-' + group + '-' + row,
              sample: multi ? undefined : sample,
              area: !multi ? areaLabel : undefined,
            }
          : {}),
        ...(m.field === 'T80' ? { category: 'test' } : {}),
      })
    }
  }
  return hits
}

const columnLabel = /\b(?:v[ _-]*oc|j[ _-]*sc|ff|pce|η)\b|开路电压|短路电流密度|填充因子|光电转换效率|η/gi
const columnNames = {
  voc: 'Voc',
  jsc: 'Jsc',
  ff: 'FF',
  pce: 'PCE',
  η: 'PCE',
  开路电压: 'Voc',
  短路电流密度: 'Jsc',
  填充因子: 'FF',
  光电转换效率: 'PCE',
}

function columnsIn(line) {
  const labels = [...line.matchAll(columnLabel)]
  if (labels.length !== 4) return
  const names = labels.map((m) => columnNames[m[0].toLowerCase().replace(/[ _-]/g, '')])
  if (new Set(names).size !== 4) return
  const tail = line
    .replace(columnLabel, '')
    .slice(labels[0].index)
    .replace(/[\s_,:()[\]·^/|;-]/g, '')
  const units = tail.match(/(?:[mμu]?Ac?m2|m?V|%)/gi) || []
  if (![3, 4].includes(units.length) || units.join('') !== tail) return
  const result = []
  for (const name of names) {
    const unit = name === 'FF' && tail.split('%').length === 2 ? '' : units.shift()
    if (
      name === 'Voc'
        ? !/^m?V$/i.test(unit)
        : name === 'Jsc'
          ? !/Ac?m2$/i.test(unit)
          : unit !== '%' && name !== 'FF'
    )
      return
    result.push({ name, unit })
  }
  return result
}

const dataValue = /^(?:\d+(?:\.\d+)?|\.\d+)(?:±\d+(?:\.\d+)?)?%?$/
function readSummaryRow(line, columns) {
  const parts = line
    .trim()
    .replace(/\s*±\s*/g, '±')
    .replace(/\s+%/g, '%')
    .split(/[\s,;|]+/)
    .filter(Boolean)
  if (parts.length < 5) return
  const cells = parts.splice(-4)
  const sample = parts.join(' ')
  if (
    sample.length > 95 ||
    /\d,\s/.test(line) ||
    !/[a-z\u4e00-\u9fff]/i.test(sample) ||
    !cells.every((x) => dataValue.test(x) || /^(?:-|—|n\/?a)$/i.test(x))
  )
    return
  const row = []
  for (const [i, { name, unit }] of columns.entries()) {
    if (!dataValue.test(cells[i])) continue
    const [value, err] = cells[i].replace('%', '').split('±')
    let multiplier = scale(name, unit)
    if (name === 'FF' && !unit && !cells[i].endsWith('%')) {
      if (+value > 1) return
      multiplier = 100
    }
    const v = convert(value, multiplier)
    if (!(v > 0) || v > (name === 'Voc' ? 10 : 100)) return
    row.push({
      field: name,
      value: v,
      unit: metricUnits[name],
      sample,
      ...(err ? { uncertainty: convert(err, multiplier) } : {}),
    })
  }
  return row.length >= 2 ? row : undefined
}

export function deviceTableEvidence(raw, page) {
  const lines = normalized(raw)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const hits = []
  for (let i = 0; i < lines.length && hits.length < 100; i++) {
    if (lines[i].length > 220 || !lines[i].match(columnLabel)) continue
    let header = '',
      columns
    let k = i
    for (; k < Math.min(i + 6, lines.length); k++) {
      header = (header + ' ' + lines[k]).trim()
      if (header.length > 240) break
      columns = columnsIn(header)
      if (columns) break
    }
    if (!columns) continue
    for (k++; k < lines.length && hits.length < 100; k++) {
      const row = readSummaryRow(lines[k], columns)
      if (!row) break
      for (const entry of row)
        hits.push({
          ...entry,
          category: 'device',
          group: 'table-' + k,
          page,
          snippet: header + ' | ' + lines[k],
          candidate: true,
        })
    }
    i = k - 1
  }
  return hits
}
