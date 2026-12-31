// Device-scale chart tracing. All image coordinates refer to the rendered
// page. Only columns containing observed ink can contribute a sample.
function region({ width, height }, { x, b, top, bottom }) {
  const left = Math.max(0, Math.round(x)),
    right = Math.min(width - 1, Math.round(b))
  const first = Math.max(0, Math.round(top)),
    last = Math.min(height - 1, Math.round(bottom))
  return { left, right, first, last, w: right - left + 1, h: last - first + 1 }
}
function hue(data, i) {
  const r = data[i],
    g = data[i + 1],
    b = data[i + 2]
  const high = Math.max(r, g, b),
    c = high - Math.min(r, g, b)
  if (c < 16 || data[i + 3] < 128) return -1
  const a = high === r ? (g - b) / c : high === g ? 2 + (b - r) / c : 4 + (r - g) / c
  return Math.round(a * 60 + 360) % 360
}
function chroma(d, i) {
  return Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])
}
function delta(a, b) {
  return Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
}
function palette({ data, width }, box) {
  // Let a column vote only once per hue, using its most saturated pixel.
  // Filled areas and tall legend symbols cannot overwhelm a narrow line.
  const counts = new Float64Array(72),
    col = new Uint8Array(72)
  for (let x = box.left; x <= box.right; x++) {
    col.fill(0)
    for (let y = box.first; y <= box.last; y++) {
      const i = 4 * (y * width + x),
        h = hue(data, i)
      if (h < 0) continue
      const k = Math.round(h / 5) % 72
      col[k] = Math.max(col[k], chroma(data, i))
    }
    for (let i = 0; i < 72; i++) counts[i] += col[i]
  }
  const colors = []
  const sums = counts.map((v, i) => v + 0.65 * (counts[(i + 71) % 72] + counts[(i + 1) % 72]))
  while (colors.length < 8) {
    const k = sums.indexOf(Math.max(...sums))
    if (sums[k] < box.w * 16) break
    colors.push(k * 5)
    for (let j = 0; j < 72; j++) if (delta(k * 5, j * 5) < 20) sums[j] = 0
  }
  return colors
}
function candidates({ data, width }, box, color, tolerance) {
  const columns = []
  for (let x = box.left; x <= box.right; x++) {
    const col = []
    let run
    for (let y = box.first; y <= box.last; y++) {
      const i = 4 * (y * width + x),
        h = hue(data, i)
      if (h < 0 || delta(h, color) > tolerance) continue
      const weight = chroma(data, i)
      if (!run || y - run.end > Math.max(2, Math.min(6, box.h * 0.013))) {
        run = { x, start: y, end: y, sy: 0, total: 0, peak: 0 }
        col.push(run)
      }
      run.end = y
      run.sy += weight * y
      run.total += weight
      run.peak = Math.max(run.peak, weight)
    }
    // Opposite sides of a small hollow marker belong to the same point.
    // Keep separate strokes if their gap is wide or one region is a fill.
    const points = []
    for (let i = 0; i < col.length; i++) {
      const a = col[i],
        b = col[i + 1]
      if (
        b &&
        b.start - a.end <= Math.min(8, box.h * 0.025) &&
        b.end - a.start < 18 &&
        a.end - a.start <= 4 &&
        b.end - b.start <= 4
      ) {
        a.end = b.end
        a.peak = Math.max(a.peak, b.peak)
        a.y = (a.start + a.end) / 2
        i++
      } else a.y = a.sy / a.total
      a.span = a.end - a.start + 1
      if (a.span <= Math.max(16, box.h * 0.32)) points.push(a)
    }
    // Bound the search even for dense noisy heat maps.
    if (points.length > 12) points.sort((a, b) => b.peak - a.peak).length = 12
    columns.push(points)
  }
  return columns
}
// Longest reinforced path on a sparse directed graph of column candidates.
// Retain the best incoming tangent per node to penalize sharp switches
// at crossings. A skipped column never becomes an inferred data point.
function bestPath(columns, box, seed) {
  const density = columns.reduce((n, col) => n + col.length, 0) / box.w
  const window = Math.min(
    86,
    Math.max(9, Math.ceil(box.w * 0.085)),
    Math.max(4, Math.floor(180 / (density * density))),
  )
  let last
  for (let i = 0; i < columns.length; i++) {
    for (const node of columns[i]) {
      if (node.used) continue
      const reward = 0.88 + 0.22 * Math.min(1, node.peak / 84)
      node.score = 0
      node.prev = null
      node.slope = 0
      for (let j = i - 1; j >= 0 && i - j <= window; j--) {
        const dx = i - j
        for (const prev of columns[j]) {
          if (prev.used) continue
          const dy = node.y - prev.y
          const vertical = Math.abs(dy)
          if (vertical > Math.max(9, box.h * 0.105) * Math.sqrt(dx) + (prev.span + node.span) * 0.5) continue
          const slope = dy / dx
          const turn = prev.prev ? Math.abs(Math.atan(slope) - Math.atan(prev.slope)) : 0
          const jump = dx === 1 ? 0 : 0.72 + 0.18 * (dx - 1)
          const cost =
            jump +
            (0.42 * Math.max(0, vertical - 1.5 * dx - 0.5 * (node.span + prev.span))) / Math.sqrt(dx) +
            0.14 * Math.log1p(vertical) +
            0.37 * turn +
            0.009 * Math.abs(node.span - prev.span)
          if (prev.score - cost > node.score) {
            node.score = prev.score - cost
            node.prev = prev
            node.slope = slope
          }
        }
      }
      node.score += reward
      if (seed && seed.x === node.x && seed.y >= node.start && seed.y <= node.end) node.score += box.w * 2
      if (!last || node.score > last.score) last = node
    }
  }
  const path = []
  while (last) {
    path.push(last)
    last.used = true
    last = last.prev
  }
  return path.reverse()
}
function pointsFor(path, box, preferEndpoint) {
  let end = path.length - 1,
    endpoint
  // A wide terminal marker may straddle the frame. Retain an observed
  // contact with the bottom edge only when the trace visibly approaches it.
  if (
    preferEndpoint &&
    end >= 8 &&
    path[end].y > box.last - 0.1 * box.h &&
    path[end].y < box.last - 2 &&
    path[end - 8].y < path[end].y
  ) {
    for (let k = end; k > end - 7; k--)
      if (path[k].end >= box.last - 2) {
        endpoint = path[k].end
        end = k
        break
      }
  }
  return path
    .slice(0, end + 1)
    .map(({ x, y }, i) => ({ x, y: i === end && endpoint !== undefined ? endpoint : y }))
}
export function findSeries(image, frame, preferEndpoint = true) {
  const box = region(image, frame)
  if (box.w < 36 || box.h < 25) return []
  const colors = palette(image, box)
  const series = []
  for (const color of colors) {
    const distance = Math.min(32, ...colors.filter((c) => c !== color).map((c) => delta(c, color)))
    const columns = candidates(image, box, color, distance / 2 - 0.1)
    for (let lane = 0; lane < 5; lane++) {
      const path = bestPath(columns, box)
      if (!path.length || path.at(-1).score < box.w * 0.18) break
      if (path.length < box.w * 0.3 || path.at(-1).x - path[0].x < box.w * 0.44) continue
      // Reject broad patches, but allow near-horizontal aging traces.
      if (
        path.filter((p) => p.peak < 44).length > path.length * 0.8 ||
        // Suppress paths assembled from multiple rows of colored legend text.
        path.filter((p, i) => i && Math.abs(p.y - path[i - 1].y) > Math.max(10, box.h * 0.05)).length >
          Math.max(4, path.length * 0.02) ||
        path.filter((p) => p.span > Math.max(20, box.h * 0.1)).length > path.length * 0.5
      )
        continue
      const points = pointsFor(path, box, preferEndpoint)
      series.push({ color, points })
    }
  }
  return series.sort((a, b) => b.points.length - a.points.length).slice(0, 8)
}
export function traceColor(image, seed, [o, xEnd, yEnd], preferEndpoint = true) {
  const box = region(image, {
    x: Math.min(o.x, xEnd.x),
    b: Math.max(o.x, xEnd.x),
    top: Math.min(o.y, yEnd.y),
    bottom: Math.max(o.y, yEnd.y),
  })
  if (seed.x < box.left || seed.x > box.right || seed.y < box.first || seed.y > box.last)
    throw Error('Select a line inside the axes. 请在坐标轴内选择曲线。')
  const i = 4 * (seed.y * image.width + seed.x),
    color = hue(image.data, i)
  if (color < 0 || chroma(image.data, i) < 35)
    throw Error('Choose a distinct color or pick points manually. 请选择彩色曲线，灰黑曲线请手动取点。')
  const path = bestPath(candidates(image, box, color, 12), box, seed)
  if (path.length < 6 || !path.some((p) => p.x === seed.x && seed.y >= p.start && seed.y <= p.end))
    throw Error(
      'Trace too short. Pick another color or add points manually. 轨迹过短，请重新选色或手动取点。',
    )
  return pointsFor(path, box, preferEndpoint)
}
