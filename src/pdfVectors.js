// pdf.js 5.x exposes path commands as a packed DrawOPS stream. Read the
// *displayed geometry*, never infer hidden measurements or recover lost precision.
const paths = new WeakMap()
const mult = ([a, b, c, d, u, v], [e, f, g, h, x, y]) => [
  a * e + c * f,
  b * e + d * f,
  a * g + c * h,
  b * g + d * h,
  a * x + c * y + u,
  b * x + d * y + v,
]
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

// Subdivide curved strokes until their control points are close to the chord.
function flatten(p, append, depth = 0) {
  const a = p[0],
    b = p.at(-1),
    dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (
    depth >= 9 ||
    p
      .slice(1, -1)
      .every(
        (c) =>
          length &&
          Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) <= 0.12 * length &&
          (c.x - a.x) * dx + (c.y - a.y) * dy >= 0 &&
          (c.x - b.x) * dx + (c.y - b.y) * dy <= 0,
      )
  )
    return append(b)
  const left = [a],
    right = [b]
  while (p.length > 1) {
    p = p.slice(1).map((v, i) => middle(v, p[i]))
    left.push(p[0])
    right.unshift(p.at(-1))
  }
  flatten(left, append, depth + 1)
  flatten(right, append, depth + 1)
}

export function collectStrokes(list, transform, ops, signal) {
  const output = [],
    stack = []
  let state = { matrix: transform, ink: '#000000', opacity: 1 }
  let budget = 250000
  const save = () => stack.push({ ...state })
  function stroke(stream) {
    const [a, b, c, d, u, v] = state.matrix
    let i = 0,
      line = [],
      curved = false
    const read = () => {
      const x = stream[i++],
        y = stream[i++]
      return { x: a * x + c * y + u, y: b * x + d * y + v }
    }
    const flush = () => {
      if (line.length >= 3 && line.length <= 30000) output.push({ ink: state.ink, points: line, curved })
      curved = false
      line = []
    }
    const append = (p) => {
      if (--budget < 0 || !Number.isFinite(p.x + p.y)) throw Error('Unsupported PDF path')
      line.push(p)
    }
    while (i < stream.length) {
      const op = stream[i++]
      if (op === 0) {
        flush()
        append(read())
      } else if (op === 1 && line.length) append(read())
      else if ((op === 2 || op === 3) && line.length) {
        curved = true
        flatten([line.at(-1), read(), read(), ...(op === 2 ? [read()] : [])], append)
      } else if (op === 4) {
        line = []
        curved = false
      } // closed marker, frame, filled area
      else return
    }
    flush()
  }
  for (let i = 0; i < list.fnArray.length && i < 500000; i++) {
    if (!(i % 2048)) signal?.throwIfAborted()
    const fn = list.fnArray[i],
      args = list.argsArray[i]
    if (fn === ops.save) save()
    else if (fn === ops.restore || fn === ops.paintFormXObjectEnd || fn === ops.endGroup) {
      if (!stack.length) break
      state = stack.pop()
    } else if (fn === ops.transform) state.matrix = mult(state.matrix, args)
    else if (fn === ops.paintFormXObjectBegin || fn === ops.beginGroup) {
      save()
      const matrix = fn === ops.beginGroup ? args[0]?.matrix : args[0]
      if (matrix) state.matrix = mult(state.matrix, matrix)
    } else if (fn === ops.setGState) {
      for (const [key, v] of args[0]) if (key === 'CA') state.opacity = v
    } else if (fn === ops.setStrokeRGBColor) state.ink = args[0]
    else if (fn === ops.setStrokeTransparent || fn === ops.setStrokeColorN) state.ink = null
    else if (
      fn === ops.constructPath &&
      args[0] === ops.stroke &&
      state.opacity > 0.12 &&
      /^#[\da-f]{6}$/i.test(state.ink) &&
      args[1]?.[0]?.length >= 9
    )
      stroke(args[1][0])
  }
  return output
}

export function storeStrokes(canvas, list, transform, ops, signal) {
  paths.set(canvas, collectStrokes(list, transform, ops, signal))
}

// Cross-check against the rendered page to exclude clipped strokes, invisible
// paths, legends and unrelated geometry. The vector gives the coordinates.
function isVisible(ctx, points, ink) {
  const rgb = ink
    .slice(1)
    .match(/../g)
    .map((c) => parseInt(c, 16))
  const count = Math.min(points.length, 24)
  let hits = 0
  for (let i = 0; i < count; i++) {
    const p = points[Math.round(((points.length - 1) * i) / (count - 1))]
    const { data } = ctx.getImageData(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5)
    for (let k = 0; k < data.length; k += 4) {
      if (data[k + 3] > 128 && rgb.every((v, j) => Math.abs(v - data[k + j]) < 65)) {
        hits++
        break
      }
    }
  }
  return hits >= count * 0.65
}

export function vectorSeries(canvas, { x, b, top, bottom }) {
  const candidates = paths.get(canvas)
  const width = b - x,
    height = bottom - top
  if (!candidates?.length || width < 35 || height < 24) return []
  const traces = []
  for (const { points: line, ink, curved } of candidates) {
    if (line.length < 5) continue
    const points = []
    let min = Infinity,
      max = -Infinity,
      direction = 0,
      reject = false,
      outside = false
    for (const p of line) {
      if (p.x < x - 2 || p.x > b + 2 || p.y < top - 2 || p.y > bottom + 2) {
        if (points.length) outside = true
        continue
      }
      if (outside) {
        reject = true
        break
      }
      if (points.length) {
        const prev = points.at(-1),
          dx = p.x - prev.x
        if (Math.abs(dx) < 1e-5 && Math.abs(p.y - prev.y) < 1e-5) continue
        if (!dx || direction * dx < 0) {
          reject = true
          break
        }
        direction = Math.sign(dx)
      }
      min = Math.min(min, p.y)
      max = Math.max(max, p.y)
      points.push(p)
    }
    if (reject) continue
    if (direction < 0) points.reverse()
    if (points.length < 5 || points.at(-1).x - points[0].x < 0.4 * width || max - min < 1) continue
    if (!isVisible(canvas.getContext('2d'), points, ink)) continue
    traces.push({ vector: true, color: 0, ink, curved, points })
    if (traces.length === 12) break
  }
  return traces.sort((a, b) => b.points.length - a.points.length)
}
