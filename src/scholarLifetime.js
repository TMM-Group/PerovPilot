import { analyzeTrace } from './analyst.js'

export const timeUnits = { h: 1, min: 1 / 60, s: 1 / 3600, d: 24 }
export const lifetimeUnits = {
  'retention-fraction': ['PCE/PCE₀', 'PCE/PCE₀'],
  retention: ['Retention (%)', '保持率 (%)'],
  pce: ['PCE (%)', 'PCE (%)'],
  'pce-fraction': ['PCE (0–1)', 'PCE (0–1)'],
}
export function timeUnit(label) {
  const m = label
    .normalize('NFKC')
    .trim()
    .match(
      /^(?:(?:elapsed|aging|ageing|tracking|operation|illumination|test)\s*)?(?:time|duration|时长|时间|老化时间|t)\s*[[(/]?\s*(hrs?|hours?|h|min(?:utes?)?|s|sec(?:onds?)?|days?|d|小时|分钟|秒|天)\s*[)\]]?$/i,
    )
  if (!m) return
  return /^h|小时/i.test(m[1]) ? 'h' : /^m|分钟/i.test(m[1]) ? 'min' : /^s|秒/i.test(m[1]) ? 's' : 'd'
}
export function lifetimeUnit(label) {
  const text = label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_()[\]{}]/g, '')
  if (
    /^(?:normalizedpce|normalisedpce|norm\.?pce|relativepce|pce\/pce0|pce\/pceinitial|归一化(?:pce|效率)|相对效率)(?:fraction|0[–-]1|a\.?u\.?|%)?$/.test(
      text,
    )
  )
    return text.endsWith('%') ? 'retention' : 'retention-fraction'
  const m = text.match(
    /^(pce|efficiency|转换效率|光电转换效率|效率|retention|pceretention|保持率|pce保持率)(%|fraction|0[–-]1)$/,
  )
  if (!m) return
  return (/retention|保持率/.test(m[1]) ? 'retention' : 'pce') + (m[2] === '%' ? '' : '-fraction')
}

export function lifetimeHeader(header) {
  // Require a named time axis and a unit-qualified ordinate, not a summary
  // row containing a single aging duration and its end-point retention.
  for (const sep of header.matchAll(/[,;|\s]+/g)) {
    const xUnit = timeUnit(header.slice(0, sep.index))
    if (!xUnit) continue
    const yUnit = lifetimeUnit(header.slice(sep.index + sep[0].length))
    if (yUnit) return { kind: 'age', xUnit, yUnit }
  }
}

export function lifetimePages(pages) {
  return pages
    .map((raw, i) => {
      const text = raw.replace(/\s+/g, ' ')
      const caption = /(?:\b(?:fig\.?|figure)\s*\d+\s*[.|:]\s+[A-Z]|图\s*\d+\s*[.：、])/i.test(text)
      const units =
        /\b(?:time\s*\((?:h|s|min|d)\)|[0-9]+\s*(?:h|hours?|days?|min|s)\b)|\d+\s*(?:小时|天)/i.test(text)
      const topic =
        /\b(?:MPPT|MPP track\w*|maximum power point|stability|retention|degradation|normalized PCE|aging|ageing)\b|稳定性|保持率|老化|寿命|归一化效率/i.test(
          text,
        )
      const score = topic
        ? 1 +
          (units ? 3 : 0) +
          (caption ? 2 : 0) +
          (/\([A-F]\)\s+[^.]{0,80}(?:stability|tracking|normalized PCE)/i.test(text) ? 4 : 0) +
          (/MPP track|maximum power point track|time\s*\(/i.test(text) ? 3 : 0)
        : 0
      return { page: i + 1, score }
    })
    .filter((p) => p.score)
    .sort((a, b) => b.score - a.score)
    .map((p) => p.page)
}

// Automatic raster traces sample every column. A long hole or an abrupt
// jump in an otherwise dense trace needs an explicit break. Sparse manual,
// table and vector points can have arbitrary spacing and are not pixels.
export function traceBreaks(scan) {
  const p = scan.calibration?.pixels
  if (!p?.length) return []
  const [o, x, y] = scan.calibration.anchors
  const step = Math.max(4, Math.min(12, Math.round(Math.abs(x.x - o.x) * 0.01)))
  const rise = Math.max(10, Math.abs(y.y - o.y) * 0.18)
  const raster = ['image trace', 'color'].includes(scan.method.split(' + ')[0])
  const breaks = []
  for (let i = 1; i < p.length; i++) {
    if (
      p[i].breakBefore ||
      (raster && (Math.abs(p[i].x - p[i - 1].x) > step || Math.abs(p[i].y - p[i - 1].y) > rise))
    )
      breaks.push(i)
  }
  return breaks
}

export function lifetimeStudy(paper, doc, scan) {
  if (!Object.hasOwn(timeUnits, scan.xUnit) || !Object.hasOwn(lifetimeUnits, scan.yUnit))
    throw Error('Invalid curve type or unit.')
  if (scan.points.length < 2) throw Error('Provide at least two samples.')
  const lines = scan.points.map(({ x, y }) => x + ',' + y)
  const a = analyzeTrace(lines.join('\n'), 'age', scan.yUnit, timeUnits[scan.xUnit])
  const reverse = scan.points[0].x > scan.points.at(-1).x
  const gaps = traceBreaks(scan)
    .map((i) => (reverse ? a.curve.length - i : i))
    .sort((i, j) => i - j)
  a.gaps = gaps.map((i) => ({ from: a.curve[i - 1].v, to: a.curve[i].v }))
  for (const i of gaps) a.curve[i].breakBefore = true
  for (const threshold of [80, 90]) {
    const k = a.curve.findIndex((p) => (100 * p.j) / a.initial <= threshold)
    const name = 't' + threshold
    if (gaps.includes(k)) {
      a[name] = null
      a[name + 'Uncertain'] = true
    }
  }
  const { curve, ...stats } = a
  const parameters = { ...stats, source: doc.source, page: scan.page, doi: paper.doi }
  return {
    kind: 'age',
    title: doc.source + ' · p. ' + scan.page,
    analysis: a,
    parameters,
    model: 'Scholar · ' + scan.method + ' · PCE(t)',
    provenance: { source: doc.source, doi: paper.doi, ...scan, candidate: true },
  }
}
export function lifetimeCSV(analysis) {
  const header = analysis.field === 'pce' ? 'Time (h),PCE (%)' : 'Time (h),Retention (%)'
  return [header, ...analysis.curve.map((p) => p.v + ',' + p.j)].join('\n')
}
