// The browser canvas and the vector export use the same depth order, coordinates
// and style. Raster export paints directly at the chosen pixel dimensions.
import { measureAtoms } from './atomView.js'

const steel = ['#65778d', '#f5f9fc', '#738499']
const sphere = (color) => ['#fff', color, shade(color, 0.67), shade(color, 0.84)]
const shade = (color, amount) =>
  '#' +
  color
    .slice(1)
    .match(/../g)
    .map((hex) =>
      Math.round(parseInt(hex, 16) * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
const points = [
  [0, 0.31, 0.88, 1],
  [0, 0.48, 1],
]

function render(draw, model, frame, { width, height }, options) {
  const { atoms, corners, axes } = frame
  const { cell, showAxes, labels, style, picks, measuring, colors } = options
  if (cell)
    for (const [i, a] of corners.entries())
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue
        const b = corners[i | bit]
        draw.line(a, b, a.z + b.z < 0 ? '#b1bfce' : '#7890a5', 1.25)
      }
  const objects = [...atoms]
  if (style === 'octahedra')
    for (const { tri, center } of model.faces) {
      const face = tri.map((id) => atoms[id])
      objects.push({ face, center, z: face.reduce((sum, a) => sum + a.z, 0) / 3 })
    }
  if (style !== 'spheres')
    for (const [i, j] of model.bonds) {
      const a = atoms[i],
        b = atoms[j]
      objects.push({ a, b, z: (a.z + b.z) / 2 })
    }
  for (const obj of objects.sort((a, b) => a.z - b.z)) {
    if (obj.face) {
      const middle = atoms[obj.center]
      draw.triangle(obj.face, colors[middle.element] || middle.color)
      continue
    }
    if (obj.a) {
      const { a, b } = obj
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length <= a.r + b.r) continue
      const dx = (b.x - a.x) / length,
        dy = (b.y - a.y) / length
      const width = style === 'wire' ? 1.8 : Math.max(1, Math.min(a.r, b.r) * 0.44)
      const start = { x: a.x + dx * a.r * 0.94, y: a.y + dy * a.r * 0.94 }
      const end = { x: b.x - dx * b.r * 0.94, y: b.y - dy * b.r * 0.94 }
      // Editing emphasis is confined to the interactive canvas. Exports
      // retain the chosen palette, even with the bond editor open.
      const pair = options.activePair
      if (
        pair &&
        ((a.element === pair.a && b.element === pair.b) || (b.element === pair.a && a.element === pair.b))
      ) {
        draw.line(start, end, '#0c988d', width + 2.5)
      }
      if (options.palette === 'Jmol') {
        const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
        for (const [atom, point] of [
          [a, start],
          [b, end],
        ]) {
          const color = colors[atom.element] || atom.color
          draw.line(point, mid, [shade(color, 0.65), color, shade(color, 0.65)], width)
        }
      } else {
        draw.line(
          start,
          end,
          style === 'wire' ? '#65778d' : steel,
          options.palette === 'VESTA' ? width * 0.73 : width,
        )
      }
      continue
    }
    const { x, y, r, element, id } = obj
    if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) continue
    if (picks.includes(id)) {
      draw.ball(x, y, r + 4, '#074c57')
      draw.ball(x, y, r + 2, '#fff')
    }
    const color = colors[element] || obj.color
    draw.ball(x, y, r, style === 'wire' ? color : sphere(color))
    if (labels) draw.text(x, y, element, '#142435', Math.min(17, Math.max(9, r * 0.83)))
  }
  if (measuring && picks.length > 1) {
    const selected = picks.map((i) => atoms[i])
    const { lengths, angle } = measureAtoms(selected)
    for (let i = 0; i < lengths.length; i++) {
      const a = selected[i],
        b = selected[i + 1]
      draw.line(a, b, '#fff', 3.6)
      draw.line(a, b, '#074c57', 1.7)
      if (angle === null)
        draw.text((a.x + b.x) / 2, (a.y + b.y) / 2, lengths[i].toFixed(3) + ' Å', '#004d46', 13)
    }
    if (angle !== null)
      draw.text(selected[1].x, selected[1].y - selected[1].r - 14, angle.toFixed(2) + '°', '#004d46', 13)
  }
  if (!showAxes) return
  const arm = width < 440 ? 16 : 23
  const label = arm + 11
  const origin = { x: label + 11, y: height - label - 12 }
  for (const [i, [dx, dy]] of axes.entries()) {
    const color = ['#bd483b', '#087362', '#376cb8'][i]
    const tip = { x: origin.x + arm * dx, y: origin.y + arm * dy }
    draw.line(origin, tip, color, 2)
    draw.ball(tip.x, tip.y, 2.4, color)
    if (Math.hypot(dx, dy) > 0.08)
      draw.text(origin.x + label * dx, origin.y + label * dy, 'abc'[i], color, 13)
  }
}

function stops(colors, set) {
  colors.forEach((color, i) => set(points[colors.length === 4 ? 0 : 1][i], color))
}

function across(a, b, w) {
  const f = w / (2 * Math.hypot(a.x - b.x, a.y - b.y))
  const x = (b.y - a.y) * f,
    y = (b.x - a.x) * f
  return [a.x - x, a.y + y, a.x + x, a.y - y]
}

export function paintCrystal(ctx, model, frame, size, options, white = false) {
  const { width, height, dpr } = size
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (white) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  function fill(gradient, colors) {
    stops(colors, (offset, c) => gradient.addColorStop(offset, c))
    return gradient
  }
  render(
    {
      triangle([a, b, c], color) {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.lineTo(c.x, c.y)
        ctx.closePath()
        ctx.fillStyle = color + '38'
        ctx.fill()
        ctx.strokeStyle = color + 'ab'
        ctx.lineWidth = 0.8
        ctx.stroke()
      },
      line(a, b, color, w) {
        ctx.lineWidth = w
        ctx.strokeStyle = Array.isArray(color)
          ? fill(ctx.createLinearGradient(...across(a, b, w)), color)
          : color
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      },
      ball(x, y, r, color) {
        ctx.fillStyle = Array.isArray(color)
          ? fill(ctx.createRadialGradient(x - r * 0.32, y - r * 0.41, 0, x, y, r), color)
          : color
        ctx.beginPath()
        ctx.arc(x, y, r, 0, 2 * Math.PI)
        ctx.fill()
      },
      text(x, y, s, color, px) {
        ctx.font = '600 ' + px + 'px Arial, sans-serif'
        ctx.lineWidth = 3
        ctx.strokeStyle = '#fff'
        ctx.fillStyle = color
        ctx.strokeText(s, x, y)
        ctx.fillText(s, x, y)
      },
    },
    model,
    frame,
    size,
    options,
  )
}

const n = (v) => +v.toFixed(3)
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function crystalSVG(model, frame, size, options, white = false) {
  const width = n(size.width),
    height = n(size.height)
  const defs = [],
    shapes = [],
    swatches = new Map()
  if (white) shapes.push('<rect width="100%" height="100%" fill="white"/>')
  function gradient(type, params, colors) {
    const id = 'g' + defs.length
    let markup = '<' + type + ' id="' + id + '" ' + params + '>'
    stops(colors, (v, c) => {
      markup += '<stop offset="' + v + '" stop-color="' + c + '"/>'
    })
    defs.push(markup + '</' + type + '>')
    return 'url(#' + id + ')'
  }
  render(
    {
      triangle(face, color) {
        const pts = face.map((p) => n(p.x) + ',' + n(p.y)).join(' ')
        shapes.push(
          `<polygon points="${pts}" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-opacity=".67" stroke-width=".8"/>`,
        )
      },
      line(a, b, color, w) {
        if (Array.isArray(color)) {
          const [x, y, u, v] = across(a, b, w).map(n)
          color = gradient(
            'linearGradient',
            `gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${u}" y2="${v}"`,
            color,
          )
        }
        shapes.push(
          `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="${color}" stroke-width="${n(w)}"/>`,
        )
      },
      ball(x, y, r, color) {
        if (Array.isArray(color)) {
          if (!swatches.has(color[1]))
            swatches.set(color[1], gradient('radialGradient', 'fx="34%" fy="29.5%"', color))
          color = swatches.get(color[1])
        }
        shapes.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}"/>`)
      },
      text(x, y, s, color, px) {
        shapes.push(
          `<text x="${n(x)}" y="${n(y)}" fill="${color}" font-size="${n(px)}" text-anchor="middle" dominant-baseline="central" stroke="white" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${escape(s)}</text>`,
        )
      },
    },
    model,
    frame,
    size,
    options,
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, sans-serif" font-weight="600"><defs>${defs.join('')}</defs>${shapes.join('')}</svg>`
}
