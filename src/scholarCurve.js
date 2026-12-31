import { lifetimeHeader, traceBreaks } from './scholarLifetime.js'
import { metrics, parseJV } from './analyst.js'
export { traceColor } from './scholarTracing.js'

export const voltageScale = { V: 1, mV: 0.001 }
const currentScale = { mA: 1, A: 1000, μA: 0.001 }
export const densityScale = { 'mA/cm²': 1, 'A/cm²': 1000, 'A/m²': 0.1, 'mA/m²': 0.0001, 'μA/cm²': 0.001 }
export const currentUnits = [...Object.keys(densityScale), ...Object.keys(currentScale)]
export const needsArea = (unit) => Object.hasOwn(currentScale, unit)

// A strict pair of labelled columns prevents Voc/Jsc summary tables or
// unlabeled numerical columns from being misinterpreted as a scan.
function tableUnits(line) {
  const header = line
    .normalize('NFKC')
    .replace(/[\s\[\]()_/,;·^|−-]/g, '')
    .replace(/uA/g, 'μA')
  const match = header.match(
    /^(?:(?:Voltage|Bias|电压|V)?(m?V))(?:(?:Photocurrentdensity|Currentdensity|Current|电流密度|电流|I|J)?([mμ]?A(?:c?m2)?))$/i,
  )
  if (!match) return null
  const yUnit = currentUnits.find(
    (u) => u.normalize('NFKC').replace('/', '').toLowerCase() === match[2].toLowerCase(),
  )
  if (!yUnit) return null
  return { xUnit: match[1].length === 1 ? 'V' : 'mV', yUnit }
}
export function sweepTables(raw, page) {
  const tables = []
  const lines = raw.split(/\r?\n/).map((s) => s.trim())

  let budget = 2500
  for (let i = 0; i < lines.length && budget > 0 && tables.length < 8; i++) {
    if (lines[i].length > 128) continue
    const units = tableUnits(lines[i]) || lifetimeHeader(lines[i])
    if (!units) continue
    const points = []
    let k = i + 1
    for (; k < lines.length; k++) {
      const pair = lines[k].replace(/[−–]/g, '-').split(/\s*[,;|]\s*|\s+/)
      if (
        pair.length !== 2 ||
        !pair.every((s) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) && Number.isFinite(+s))
      )
        break
      points.push({ x: +pair[0], y: +pair[1] })
    }
    // Never silently truncate an overlong sweep.
    if (points.length >= (units.kind === 'age' ? 2 : 3) && points.length <= budget) {
      tables.push({ method: 'table', header: lines[i], page, ...units, points })
      budget -= points.length
    }
    i = k - 1
  }
  return tables
}

function validNumber(value) {
  return (
    (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
    Number.isFinite(+value)
  )
}
export function calibration(anchors, limits) {
  const [o, x, y] = anchors
  if (!y || ![limits.x0, limits.x1, limits.y0, limits.y1].every(validNumber))
    throw Error('Enter the four axis values. 请填写四个坐标值。')
  const dx = x.x - o.x,
    dy = y.y - o.y
  if (
    Math.abs(dx) < 12 ||
    Math.abs(dy) < 12 ||
    Math.abs(y.x - o.x) > Math.max(8, Math.abs(dx) * 0.08) ||
    Math.abs(x.y - o.y) > Math.max(8, Math.abs(dy) * 0.08)
  )
    throw Error('Mark three corners of a level, rectangular plot. 请在水平矩形图中标出三个角。')
  const sx = (limits.x1 - limits.x0) / dx,
    sy = (limits.y1 - limits.y0) / dy
  if (!sx || !sy || !Number.isFinite(sx) || !Number.isFinite(sy))
    throw Error('Use two different values on each axis. 每轴请使用不同刻度。')
  return { origin: o, sx, sy, x0: +limits.x0, y0: +limits.y0 }
}

export function digitize(pixels, axis, snap = false) {
  const points = pixels.map(({ x, y }) => {
    const vx = axis.x0 + (x - axis.origin.x) * axis.sx,
      jy = axis.y0 + (y - axis.origin.y) * axis.sy
    return { x: vx, y: jy }
  })
  if (snap && points.length) {
    // Snap only the nearest sample per axis. Snapping an entire band creates
    // duplicates on dense plots and would turn a single crossing into many.
    for (const key of ['x', 'y']) {
      const nearest = points.reduce((a, b) => (Math.abs(a[key]) <= Math.abs(b[key]) ? a : b))
      if (Math.abs(nearest[key]) <= Math.abs(axis['s' + key]) * 2) nearest[key] = 0
    }
  }
  return points
}

export function convertSweep({ points, xUnit, yUnit }, area) {
  if (!Object.hasOwn(voltageScale, xUnit) || !currentUnits.includes(yUnit))
    throw Error('Check axis units. 请核对坐标单位。')
  if (needsArea(yUnit) && (!validNumber(area) || +area <= 0))
    throw Error('I–V needs a positive active area in cm². I–V 须填写有效面积（cm²）。')
  const scale = needsArea(yUnit) ? currentScale[yUnit] / area : densityScale[yUnit]
  const converted = points.map(({ x, y }) => ({ v: x * voltageScale[xUnit], j: y * scale }))
  if (converted.some((p) => !Number.isFinite(p.v) || !Number.isFinite(p.j)))
    throw Error('Check all values. 请检查数据。')
  return converted
}

// Delegate axis normalization and all physics to the same routines as Analyst.
export function analyzeSweep(scan, pin, area) {
  const converted = convertSweep(scan, area)
  if (converted.length < 3) throw Error('Use at least three points. 至少需要三个点。')
  const curve = parseJV(converted.map(({ v, j }) => v + ',' + j).join('\n'))
  return { curve, metrics: metrics(curve, +pin) }
}

export function paperStudy(paper, document, scan, pin, area) {
  const result = analyzeSweep(scan, pin, area)
  const gaps = traceBreaks(scan)
  if (gaps.length) {
    const converted = convertSweep(scan, area)
    for (const i of gaps) {
      const [a, b] = [converted[i - 1], converted[i]]
      if (
        a.v * b.v < 0 ||
        a.j * b.j < 0 ||
        (Math.abs(a.v) - result.metrics.vmp) * (Math.abs(b.v) - result.metrics.vmp) < 0
      )
        throw Error(
          'An axis crossing or MPP is in a gap. Check the line and pick visible points manually. 缺口或突变处存在坐标轴交点或最大功率点。请核查原图并手动取点。',
        )
    }
    // Normalizing a negative voltage sweep can reverse the sequence.
    const reverse = result.curve.some(
      (point, i) =>
        Math.abs(point.v) !== Math.abs(converted[i].v) || Math.abs(point.j) !== Math.abs(converted[i].j),
    )
    for (const i of gaps) result.curve[reverse ? result.curve.length - i : i].breakBefore = true
    result.gaps = gaps.length
  }
  const parameters = { pin_mW_cm2: +pin, source: document.source, page: scan.page, doi: paper.doi }
  if (needsArea(scan.yUnit)) parameters.area_cm2 = +area
  return {
    title: document.source + ' · p. ' + scan.page,
    kind: 'jv',
    model: 'Scholar · ' + scan.method + ' · linear interpolation',
    ...result,
    parameters,
    provenance: { ...parameters, ...scan, candidate: true },
  }
}
