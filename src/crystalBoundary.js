// Display-only fractional ranges and one-shell periodic search. See VESTA
// manual §§10.1 and 8.1, drawing boundaries and bond boundary modes 1–2.
import { thresholds, pairKey } from './crystalBonds.js'

const eps = 1e-8
export const displayLimit = 3600
const unit = (x) => {
  const f = x - Math.floor(x)
  return f < eps || 1 - f < eps ? 0 : f
}
const cartesian = (frac, lattice) =>
  lattice[0].map((_, i) => frac[0] * lattice[0][i] + frac[1] * lattice[1][i] + frac[2] * lattice[2][i])

// Enumerate integer images in a rectangular fractional box. Keeping the
// upper endpoint includes face, edge and corner sites exactly once per image.
export function rangeImages(sites, limits, closed) {
  if (
    !limits.every(([lo, hi]) => [lo, hi].every((x) => Number.isFinite(x) && Math.abs(x) <= 1000) && hi > lo)
  )
    return { error: 'range' }
  const images = []
  let boundaryCount = 0
  for (const site of sites) {
    const lo = [],
      hi = []
    let full = 1,
      open = 1
    for (let k = 0; k < 3; k++) {
      const [start, end] = limits[k]
      const x = site.offset[k]
      lo[k] = Math.ceil(start - x - eps)
      hi[k] = Math.floor(end - x + eps)
      const last = Math.ceil(end - x - eps) - 1
      full *= Math.max(0, 1 + hi[k] - lo[k])
      open *= Math.max(0, 1 + last - lo[k])
      if (!closed) hi[k] = last
    }
    boundaryCount += full - open
    if (!(closed ? full : open)) continue
    if (images.length + (closed ? full : open) > displayLimit) return { error: 'capacity' }
    for (let a = lo[0]; a <= hi[0]; a++)
      for (let b = lo[1]; b <= hi[1]; b++)
        for (let c = lo[2]; c <= hi[2]; c++) images.push({ site, shift: [a, b, c] })
  }
  return images.length ? { images, boundaryCount } : { error: 'empty' }
}

function shellImages(cell, sites, images, settings, layer) {
  const { from, to } = settings.coordination
  const rule = settings.rules[pairKey(from, to)] || {}
  const { min, max, valid } = thresholds(settings, from, to, rule)
  if (!valid || rule.enabled === false || !max) return { outside: [] }

  // |delta f_i| <= R * |a_j × a_k| / V. Rounding each fractional component
  // or trying just ±1 misses neighbors in very oblique primitive cells.
  const bound = cell.lattice.map((_, i) => {
    const [x, y, z] = cell.lattice[(i + 1) % 3],
      [u, v, w] = cell.lattice[(i + 2) % 3]
    return ((max + eps) * Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u)) / cell.volume
  })
  const identity = (site, shift) => site.number + '@' + shift.join(',')
  const seen = new Set(images.map(({ site, shift }) => identity(site, shift)))
  const outside = []
  const ligands = sites.filter((site) => site.element === to)
  let budget = 3500000
  for (const center of images) {
    if (center.site.element !== from) continue
    const origin = center.site.offset.map((f, i) => f + center.shift[i])
    for (const site of ligands) {
      const d = site.offset.map((f, i) => f - origin[i])
      const lo = d.map((x, i) => (i === layer?.axis ? 0 : Math.ceil(-x - bound[i] - eps)))
      const hi = d.map((x, i) => (i === layer?.axis ? 0 : Math.floor(-x + bound[i] + eps)))
      const sizes = hi.map((v, i) => v - lo[i] + 1)
      if (sizes.some((x) => x < 1)) continue
      budget -= sizes[0] * sizes[1] * sizes[2]
      if (!Number.isSafeInteger(budget) || budget < 0) return { error: 'search' }
      for (let a = lo[0]; a <= hi[0]; a++)
        for (let b = lo[1]; b <= hi[1]; b++)
          for (let c = lo[2]; c <= hi[2]; c++) {
            const v = cartesian([d[0] + a, d[1] + b, d[2] + c], cell.lattice)
            const distance = Math.hypot(...v)
            if (distance <= eps || distance < min - eps || distance > max + eps) continue
            const shift = [a, b, c]
            const key = identity(site, shift)
            if (seen.has(key)) continue
            seen.add(key)
            if (seen.size > displayLimit) return { error: 'capacity' }
            outside.push({ site, shift, extra: true })
          }
    }
  }
  return { outside }
}

export function viewAtoms(cell, input, counts, layer, periodic, limits, settings, center, colors) {
  const range = counts.map((n, k) => (k === layer?.axis || !limits ? [0, n] : limits[k]))
  const sites = input.map((s, i) => ({
    ...s,
    number: i + 1,
    offset: s.frac.map((x, k) => (cell.nonPeriodic ? x : unit(x - (layer?.axis === k ? layer.mid : 0)))),
  }))
  const core = cell.nonPeriodic
    ? { images: sites.map((site) => ({ site, shift: [0, 0, 0] })), boundaryCount: 0 }
    : rangeImages(sites, range, periodic)
  if (core.error) return core
  const extra =
    cell.nonPeriodic || !settings.coordination
      ? { outside: [] }
      : shellImages(cell, sites, core.images, settings, layer)
  // Never draw a partial shell when a request exceeds the preview budget.
  const outside = extra.outside ?? []
  const atoms = [...core.images, ...outside].map(({ site, shift, extra }, id) => {
    const frac = site.offset.map((f, i) => f + shift[i])
    return {
      id,
      site: site.number,
      extra: !!extra,
      element: site.element,
      cart: site.cart,
      frac: frac.map((x, i) => (i === layer?.axis ? site.frac[i] : x)),
      point: center(frac),
      color: colors.get(site.element),
    }
  })
  return {
    atoms,
    range,
    boundaryCount: core.boundaryCount,
    extraCount: outside.length,
    searchError: extra.error,
  }
}
