// Deterministic RGBA fixtures. No canvas/fonts, external data or rendering engine needed.
// Run with node tests/scholar-benchmark.mjs [path-to-old-scholarRaster.mjs].
import { pathToFileURL } from 'node:url'
import { findSeries } from '../src/scholarTracing.js'

const red = [210, 31, 31]
const orange = [210, 92, 31]
const blue = [24, 113, 225]
function draw(width, height, plots, extras) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const frame = { x: 0, b: width - 1, top: 0, bottom: height - 1 }
  function paint(x, y, color, a = 1) {
    const i = 4 * (x + y * width)
    for (let k = 0; k < 3; k++) data[i + k] = a * color[k] + (1 - a) * data[i + k]
  }
  const targets = plots.map(([color, fn, angle]) => {
    const points = []
    for (let x = 0; x < width; x++) {
      const y = fn(x / (width - 1), x)
      if (y == null) continue
      points.push({ x, y })
      // A 2-pixel line, intersected with each pixel's vertical support.
      for (let j = Math.floor(y - 1.5); j <= y + 1.5; j++)
        paint(x, j, color, Math.max(0, Math.min(1, 1.5 - Math.abs(j - y))))
    }
    return { points, angle }
  })
  extras?.(paint)
  return { image: { width, height, data }, frame, targets }
}

export function fixtures() {
  return {
    'JV knee': draw(501, 250, [[red, (t) => 21.4 + 218 * t ** 14, 0]]),
    'Slow decay': draw(1201, 145, [[blue, (t) => 18.2 + 14 * Math.sqrt(t) + 0.8 * Math.cos(15 * t), 210]]),
    '60 missing columns': draw(1001, 200, [
      [red, (t, x) => (x >= 470 && x < 530 ? null : 20.5 + 137 * t * t), 0],
    ]),
    Crossing: draw(501, 200, [
      [red, (t) => 24 + 145 * t, 0],
      [blue, (t) => 164 - 125 * t, 210],
    ]),
    'Nearby hues': draw(501, 200, [
      [red, (t) => 24 + 30 * t, 0],
      [orange, (t) => 38 + 71 * t * t, 20],
    ]),
    'Legend and noise': draw(501, 220, [[red, (t) => 18 + 154 * t + 4 * Math.sin(12 * t), 0]], (p) => {
      for (let x = 40; x < 183; x++) for (let y = 62; y <= 64; y++) p(x, y, red)
      for (let x = 0; x < 501; x += 3) p(x, (x * 37) % 211, red)
      for (let x = 284; x < 411; x += 12)
        for (let y = 144; y < 154; y++) {
          p(x, y, red)
          p(x + 5, y, red)
        }
    }),
    'Same color crossing': draw(501, 200, [
      [blue, (t) => 24 + 145 * t, 210],
      [blue, (t) => 164 - 125 * t, 210],
    ]),
    'No lines': draw(501, 220, [], (p) => {
      for (let x = 70; x < 430; x++) for (let y = 73; y < 161; y++) p(x, y, red)
      for (let x = 220; x < 320; x++) p(x, 53, blue)
    }),
  }
}

function angularDistance(a, b) {
  return Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
}
// One-to-one assignment, closest first visible endpoint within 12° hue match.
// Report matched columns even with large errors. Don't silently remove outliers.
export function score(fixture, detector = findSeries) {
  const { image, frame, targets } = fixture
  const lines = detector(image, frame)
  let abs = 0,
    hits = 0,
    count = 0,
    padding = 0
  for (const { points, angle } of targets) {
    count += points.length
    const candidates = lines.filter((l) => angularDistance(angle, l.color) <= 12)
    const start = (l) => Math.hypot(l.points[0].x - points[0].x, l.points[0].y - points[0].y)
    const match = candidates.sort((a, b) => start(a) - start(b))[0]
    if (!match) continue
    lines.splice(lines.indexOf(match), 1)
    const truth = new Map(points.map((p) => [p.x, p.y]))
    for (const p of match.points) {
      if (!truth.has(p.x)) {
        padding++
        continue
      }
      hits++
      abs += Math.abs(p.y - truth.get(p.x))
    }
  }
  return { hits, count, mae: hits ? abs / hits : null, padding, extras: lines.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const methods = []
  if (process.argv[2]) methods.push(['baseline', (await import(pathToFileURL(process.argv[2]))).findSeries])
  methods.push(['current', findSeries])
  const rows = []
  for (const [name, fixture] of Object.entries(fixtures())) {
    for (const [version, fn] of methods) {
      const { mae, ...t } = score(fixture, fn)
      rows.push({ name, version, ...t, mae: mae?.toFixed(4) ?? '—' })
    }
  }
  console.table(rows)
}
