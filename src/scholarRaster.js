// For figures embedded as bitmaps, find rectangular frames and independently
// verify equally spaced numeric labels on each axis. Never infer the units.
function darkAt({ data, width, height }) {
  return (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    const i = (width * y + x) * 4
    return data[i + 3] > 120 && data[i] < 166 && data[i + 1] < 166 && data[i + 2] < 166
  }
}
function runs(start, end, test) {
  const out = []
  let lo = null
  for (let i = start; i <= end; i++) {
    if (i < end && test(i)) lo ??= i
    else if (lo !== null) {
      out.push([lo, i])
      lo = null
    }
  }
  return out
}
function frames(dark, w, h) {
  const bars = []
  for (let y = 0; y < h; y++) {
    for (const [x, b] of runs(0, w, (i) => dark(i, y))) {
      if (b - x < Math.max(118, w * 0.06)) continue
      const last = bars
        .slice(-10)
        .find((r) => Math.abs(r.x - x) < 14 && Math.abs(r.b - b) < 14 && y - r.end < 3)
      if (last) last.end = y
      else bars.push({ x, b, y, end: y })
    }
    if (bars.length > 500) return []
  }
  const found = []
  let remaining = 400
  for (const r of bars) {
    const top = Math.round((r.y + r.end) / 2)
    for (const s of bars) {
      const bottom = Math.round((s.y + s.end) / 2)
      if (
        bottom - top < (r.b - r.x) * 0.09 ||
        bottom - top < 72 ||
        bottom - top > (r.b - r.x) * 1.6 ||
        Math.abs(r.x - s.x) > 15 ||
        Math.abs(r.b - s.b) > 15
      )
        continue
      if (--remaining < 0) return found
      function side(start) {
        let best = 0,
          at
        for (let x = start - 12; x <= start + 12; x++) {
          let n = 0
          for (let y = top; y <= bottom; y++) n += dark(x, y)
          if (n > best) {
            best = n
            at = x
          }
        }
        return best > (bottom - top) * 0.76 ? at : null
      }
      const x = side(r.x),
        b = side(r.b)
      if (x !== null && b !== null) found.push({ x, b, top, bottom })
      if (found.length >= 24) return found
    }
  }
  return found
}
function raster(dark, x, y, w, h) {
  const bits = []
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 12; i++)
      bits.push(dark(x + Math.floor(((i + 0.5) * w) / 12), y + Math.floor(((j + 0.5) * h) / 16)))
  return bits
}
function glyphs() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 52
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const templates = []
  for (const family of ['Arial', 'Times New Roman', 'sans-serif'])
    for (const char of '0123456789') {
      ctx.clearRect(0, 0, 52, 52)
      ctx.font = '38px ' + family
      ctx.fillText(char, 4, 42)
      const dark = darkAt(ctx.getImageData(0, 0, 52, 52))
      const box = segments(dark, 0, 0, 52, 52)[0]
      if (box) templates.push({ char, bits: box.bits })
    }
  return templates
}
// Segmented glyphs. Ignore the inter-label whitespace and preserve decimal dots.
function segments(dark, x, y, w, h) {
  return runs(x, x + w, (i) => {
    for (let j = y; j < y + h; j++) if (dark(i, j)) return true
    return false
  }).map(([l, r]) => {
    let t = y + h,
      b = y
    for (let i = l; i < r; i++)
      for (let j = y; j < y + h; j++)
        if (dark(i, j)) {
          t = Math.min(t, j)
          b = Math.max(b, j + 1)
        }
    return { x: l, y: t, w: r - l, h: b - t, bits: raster(dark, l, t, r - l, b - t) }
  })
}
function number(parts, templates) {
  const h = Math.max(...parts.map((p) => p.h))
  if (h < 7 || parts.length > 6) return
  let str = ''
  for (const p of parts) {
    if (p.h < 0.34 * h) {
      str += p.w > p.h * 1.6 ? '-' : '.'
      continue
    }
    if (p.w < h * 0.54 && p.h > h * 0.75) {
      str += '1'
      continue
    }
    if (p.w > h * 1.1 || p.h < 0.68 * h) return
    let best = 0.39 * p.bits.length,
      val
    for (const { char, bits } of templates) {
      const d = bits.reduce((n, b, i) => n + (b !== p.bits[i]), 0)
      if (d < best) {
        val = char
        best = d
      }
    }
    if (!val) return
    str += val
  }
  if (/^-?\d+(\.\d+)?$/.test(str)) return +str
}
export function linearScale(labels) {
  if (labels.length > 40) return
  // A model must explain nearly all recognized labels, with at least four
  // observations. Reject ambiguous decimal placement and non-linear scales.
  let best = []
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i],
        b = labels[j]
      if (a.v >= b.v) continue
      const fit = labels.filter((c) => Math.abs(c.p - a.p - ((c.v - a.v) * (b.p - a.p)) / (b.v - a.v)) < 3)
      if (fit.length > best.length) best = fit
    }
  if (best.length < 4 || best.length < labels.length * 0.8) return
  return [best[0], best.at(-1)]
}
function labelsForFrame(dark, frame, templates) {
  const { x, b, top, bottom } = frame
  const pad = Math.round(Math.min(45, (b - x) * 0.095))
  const rows = (l, y, w, h) =>
    runs(y, y + h, (j) => {
      for (let i = l; i < l + w; i++) if (dark(i, j)) return true
      return false
    })
  let X, Y
  for (const [t, e] of rows(x - pad, bottom + 2, b - x + 2 * pad, pad)) {
    if (e - t < 7) continue
    const groups = [],
      xs = []
    for (const p of segments(dark, x - pad, t, b - x + 2 * pad, e - t)) {
      const last = groups.at(-1)?.at(-1)
      if (!last || p.x - last.x - last.w > (e - t) * 0.55) groups.push([])
      groups.at(-1).push(p)
    }
    for (const group of groups) {
      const v = number(group, templates)
      if (v !== undefined && group.at(-1).x + group.at(-1).w - group[0].x >= 4)
        xs.push({ p: (group[0].x + group.at(-1).x + group.at(-1).w) / 2, v })
    }
    X = linearScale(xs)
    if (X) break
  }
  // Dense multi-panel figures need a narrow label strip; decimal labels on
  // wide lifetime plots need a wider one, excluding protruding tick marks.
  for (const [pad, inset] of [
    [37, 8],
    [58, 17],
    [65, 8],
    [84, 15],
  ]) {
    const ys = []
    for (const [t, e] of rows(x - pad, top - 14, pad - inset, bottom - top + 20).reverse()) {
      if (e - t < 7) continue
      const parts = segments(dark, x - pad, t, pad - inset, e - t)
      const chosen = []
      for (const p of parts.reverse()) {
        const last = chosen[0]
        if (last && last.x - p.x - p.w > (e - t) * 0.5) break
        chosen.unshift(p)
      }
      const v = number(chosen, templates)
      if (v !== undefined) ys.push({ p: -(t + e) / 2, v })
    }
    Y = linearScale(ys)
    if (Y) break
  }
  if (!X || !Y) return
  const [a, c] = X,
    [d, f] = Y
  if (c.p - a.p < 0.65 * (b - x) || f.p - d.p < 0.6 * (bottom - top)) return
  const anchors = [
    { x: a.p, y: -d.p },
    { x: c.p, y: -d.p },
    { x: a.p, y: -f.p },
  ]
  return { anchors, limits: { x0: a.v, x1: c.v, y0: d.v, y1: f.v } }
}
export function rasterPanels(image) {
  const { width, height } = image
  const dark = darkAt(image)
  const list = frames(dark, width, height)
  if (!list.length) return []
  const templates = typeof document === 'undefined' ? [] : glyphs()
  return list.map((frame) => ({ frame, ...labelsForFrame(dark, frame, templates) }))
}

export { findSeries } from './scholarTracing.js'
