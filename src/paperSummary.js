import { metricUnits } from './scholarMetrics.js'

const names = {
  Annealing: '退火',
  'Spin coating': '旋涂',
  Preheating: '预热',
  Drying: '干燥',
  Solution: '溶液配制',
  Formulation: '配方',
  'Hot casting': '热浇铸',
  Preparation: '制备',
  Deposition: '沉积',
  'Thermal cycling': '热循环',
  Stability: '稳定性',
  Measurement: '测试',
  Retention: '保持率',
  Humidity: '湿度',
  'Ramp rate': '温变速率',
  Cycles: '循环次数',
  Temperature: '温度',
  Duration: '时间',
  Rotation: '转速',
  Concentration: '浓度',
  Method: '方法',
  'Scan rate': '扫描速率',
  Illumination: '光强',
  Thickness: '厚度',
  Area: '面积',
  'Band gap': '带隙',
  Atmosphere: '气氛',
  Spectrum: '光谱',
  Solvent: '溶剂',
  certified: '认证',
  stabilized: '稳态',
  average: '平均',
  best: '最优',
  forward: '正扫',
  reverse: '反扫',
}
export function term(name, lang) {
  return lang === 'zh' ? names[name] || name : name
}
export function shownValue(entry, units = true) {
  if (!entry) return '—'
  let { value, unit, field } = entry
  if (field === 'Duration' && unit === 's' && value >= 60 && value % 60 === 0) {
    unit = value % 3600 === 0 ? 'h' : 'min'
    value /= unit === 'h' ? 3600 : 60
  }
  return (
    (entry.bound || '') +
    value +
    (entry.uncertainty != null ? ' ± ' + entry.uncertainty : '') +
    (units && unit ? (unit === '%' ? '' : ' ') + unit : '') +
    (entry.material ? ' ' + entry.material : '')
  )
}
export function rowLabel(row, lang) {
  const label = [row.sample, row.area, term(row.qualifier, lang)].filter(Boolean).join(' · ')
  return label || (lang === 'zh' ? '正文报告' : 'Reported')
}
export function conditionLabel(row, lang) {
  const grouped = new Map()
  for (const e of row.entries) {
    if (e.field === 'Method') continue
    if (!grouped.has(e.field)) grouped.set(e.field, new Set())
    grouped.get(e.field).add(shownValue(e))
  }
  const parts = []
  for (const [field, values] of grouped) {
    if (field === 'Temperature' && row.operation === 'Thermal cycling' && values.size === 2) {
      const [low, high] = row.entries
        .filter((e) => e.field === 'Temperature')
        .map((e) => e.value)
        .sort((a, b) => a - b)
      parts.push(
        low + ' °C' + (lang === 'zh' ? ' 至 ' : ' to ') + (high > 0 && low < 0 ? '+' : '') + high + ' °C',
      )
      continue
    }
    const name = ['Retention', 'Humidity', 'Cycles', 'T80'].includes(field) ? term(field, lang) + ' ' : ''
    parts.push(name + [...values].join(' / '))
  }
  return parts.join(' · ')
}

function devices(evidence) {
  const rows = new Map()
  evidence.forEach((e, i) => {
    if (!Object.hasOwn(metricUnits, e.field)) return
    const id = JSON.stringify([e.source, e.page, e.group || e.sample || i])
    if (!rows.has(id)) rows.set(id, { ...e, entries: [], metrics: {} })
    const row = rows.get(id)
    row.entries.push(e)
    row.metrics[e.field] = e
    row.qualifier ||= e.qualifier
    row.area ||= e.area
  })
  const score = (r) =>
    r.entries.length * 10 +
    (r.qualifier === 'certified' ? (String(r.metrics.PCE?.value).split('.')[1] || '').length / 10 : 0) +
    (r.group?.startsWith('table-') ? 5 : 0) +
    (r.sample ? 3 : 0) +
    (r.qualifier ? 2 : 0) +
    (r.area ? 1 : 0)
  const selected = []
  for (const row of [...rows.values()].sort((a, b) => score(b) - score(a))) {
    const duplicated = selected.some((prior) => {
      if (prior.source !== row.source || (row.sample && row.sample !== prior.sample)) return false
      if (row.qualifier && prior.qualifier !== row.qualifier) return false
      if (row.area && prior.area && prior.area !== row.area) return false
      if (
        row.qualifier === 'certified' &&
        row.area &&
        prior.area === row.area &&
        row.entries.length === 1 &&
        row.metrics.PCE &&
        prior.metrics.PCE &&
        prior.metrics.PCE.value.toFixed((String(row.metrics.PCE.value).split('.')[1] || '').length) ===
          String(row.metrics.PCE.value)
      )
        return true
      return row.entries.every((e) => shownValue(prior.metrics[e.field]) === shownValue(e))
    })
    if (!duplicated) selected.push(row)
  }
  return selected
}
function conditions(evidence, category) {
  const groups = new Map()
  evidence.forEach((e, i) => {
    if (e.category !== category || (!e.group && category === 'process')) return
    const key = JSON.stringify([e.source, e.page, e.group || i, e.operation])
    if (!groups.has(key)) groups.set(key, { ...e, entries: [] })
    const row = groups.get(key)
    if (!row.entries.some((other) => other.field === e.field && other.value === e.value)) row.entries.push(e)
  })
  const rows = []
  const score = (r) =>
    (r.operation === 'Thermal cycling' &&
    r.entries.filter((e) => e.field === 'Temperature').length === 2 &&
    r.entries.some((e) => e.field === 'Cycles')
      ? 15
      : 0) +
    (r.entries.some((e) => e.field === 'Retention') ? 12 : 0) +
    (r.entries.some((e) => e.field === 'Temperature') && r.entries.some((e) => e.field === 'Duration')
      ? 6
      : 0) +
    (r.sample ? 2 : 0) +
    r.entries.length
  for (const row of [...groups.values()].sort((a, b) => score(b) - score(a))) {
    if (
      rows.some(
        (other) =>
          other.source === row.source &&
          other.operation === row.operation &&
          row.entries.every((e) =>
            other.entries.some(
              (o) =>
                (o.field === e.field && o.value === e.value && o.material === e.material) ||
                e.field === 'Method',
            ),
          ),
      )
    )
      continue
    if (category === 'test' && row.entries.length === 1 && row.field === 'Duration' && !row.sample) continue
    rows.push(row)
  }
  return rows
}
export function paperResults(paper) {
  const evidence = paper.evidence || []
  const unique = (field) =>
    evidence.filter(
      (e, i) =>
        e.field === field && evidence.findIndex((m) => m.field === field && m.value === e.value) === i,
    )
  const stacks = unique('Stack').sort((a, b) => b.layers.length - a.layers.length)
  const architectures = unique('Architecture')
  const primary = architectures.find((e) =>
    paper.title?.toLowerCase().replace(/[–−‐]/g, '-').includes(e.value),
  )
  return {
    rows: devices(evidence),
    stacks,
    architectures: primary ? [primary] : architectures,
    process: conditions(evidence, 'process'),
    tests: conditions(evidence, 'test'),
    properties: ['Area', 'Thickness', 'Band gap'].flatMap(unique),
  }
}

export function paperSummary(paper, lang = 'en', question = '') {
  const zh = lang === 'zh'
  const { rows, stacks, architectures, process, tests } = paperResults(paper)
  const wantsTest = /测试|稳定性|热循环|保持率|寿命|mppt|testing|cycling|stability|retention/i.test(question)
  const wantsProcess = /制备|工艺|退火|配方|旋涂|溶剂|fabrication|preparation|anneal|spin coat|solvent/i.test(
    question,
  )
  const focused =
    ((wantsTest && tests.length) || (wantsProcess && process.length)) &&
    !/效率|器件参数|器件结构|性能|pce|voc|jsc|efficiency|stack|architecture|device (performance|parameters)/i.test(
      question,
    )
  const lines = [
    paper.title,
    [paper.authors?.[0], paper.journal, paper.year, paper.doi].filter(Boolean).join(' · '),
  ]
  const source = (row) => (row.page ? ' (p. ' + row.page + ')' : '')
  for (const row of focused ? [] : rows.slice(0, 5)) {
    const values = ['PCE', 'Voc', 'Jsc', 'FF']
      .filter((f) => row.metrics[f])
      .map((f) => f + ' ' + shownValue(row.metrics[f]))
    lines.push(rowLabel(row, lang) + ' · ' + values.join(' · ') + source(row))
  }
  if (!focused && !rows.length)
    lines.push(zh ? '未识别到明确的器件性能数值。' : 'No explicit device metrics identified.')
  if (!focused && (stacks.length || architectures.length))
    lines.push(
      [architectures.map((e) => e.value).join(', '), stacks[0]?.value].filter(Boolean).join(' · ') +
        source(stacks[0] || architectures[0]),
    )
  for (const [label, conditions] of [
    [zh ? '制备' : 'Fabrication', focused && !wantsProcess ? [] : process],
    [zh ? '测试' : 'Testing', focused && !wantsTest ? [] : tests],
  ])
    for (const row of conditions.slice(0, focused ? 6 : 3))
      lines.push(
        [label, row.sample, term(row.operation, lang), conditionLabel(row, lang)]
          .filter(Boolean)
          .join(' · ') + source(row),
      )
  return lines.filter(Boolean).join('\n')
}
