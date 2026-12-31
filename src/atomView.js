import { viewAtoms } from './crystalBoundary.js'
import { connectBonds, defaultBonds } from './crystalBonds.js'

// All display geometry lives in real Cartesian space (Å). Periodic images keep
// the original one-based POSCAR site number and never change structural data.
export const previewLimit = 1200
const swatches = {
  Cs: '#119b8b',
  Pb: '#e28a36',
  I: '#8561c9',
  Sn: '#477194',
  Br: '#b6514c',
  Cl: '#5b913b',
  O: '#d94456',
  N: '#427acf',
  C: '#434e64',
  H: '#abb8c6',
  Ba: '#208cbb',
  Ti: '#8466bc',
  Sr: '#29a792',
}
const rest = ['#bc4c88', '#187aa3', '#a27e27', '#567690', '#608442', '#bf6762']
const dot = (v, w) => v[0] * w[0] + v[1] * w[1] + v[2] * w[2]

// Identify the vacuum by its real thickness normal to each pair of lattice
// planes. Several JARVIS entries use a permuted or oblique cell.
function layerGap(cell) {
  const gaps = cell.lattice.map((_, axis) => {
    const positions = cell.sites
      .map((site) => site.frac[axis] - Math.floor(site.frac[axis]))
      .sort((a, b) => a - b)
    const area = Math.hypot(...cross(cell.lattice[(axis + 1) % 3], cell.lattice[(axis + 2) % 3]))
    let gap = 0,
      mid = 0
    for (const [i, x] of positions.entries()) {
      const step = (positions[i + 1] ?? positions[0] + 1) - x
      if (step > gap) {
        gap = step
        mid = x + step / 2
      }
    }
    return { axis, mid, depth: (gap * cell.volume) / area }
  })
  return gaps.sort((a, b) => b.depth - a.depth)[0]
}

export function buildCrystal(
  cell,
  periodic = true,
  repeat = 1,
  { range = null, settings = defaultBonds } = {},
) {
  if (cell.nonPeriodic) {
    periodic = false
    repeat = 1
  }
  // Tile only the view, keeping the physical cell for symmetry, inputs and measurements.
  const layer = cell.layer ? layerGap(cell) : null
  if (![1, 2, 3].includes(repeat) || cell.sites.length * repeat ** (layer ? 2 : 3) > previewLimit) repeat = 1
  const counts = [0, 1, 2].map((axis) => (layer?.axis === axis ? 1 : repeat))
  const colors = new Map([...new Set(cell.species)].map((e, i) => [e, swatches[e] || rest[i % rest.length]]))
  const center = (frac) =>
    cell.lattice[0].map((_, j) => frac.reduce((x, f, i) => x + (f - counts[i] / 2) * cell.lattice[i][j], 0))
  const corners = Array.from({ length: 8 }, (_, i) =>
    center([i & 1, (i >> 1) & 1, (i >> 2) & 1].map((x, i) => x * counts[i])),
  )
  const shown = viewAtoms(
    cell,
    cell.sites.slice(0, previewLimit),
    counts,
    layer,
    periodic,
    range,
    settings,
    center,
    colors,
  )
  if (shown.error) {
    // Always provide a valid projection even when a custom box is empty.
    return { ...buildCrystal(cell, false, 1, { settings }), rangeError: shown.error }
  }
  const { atoms } = shown
  // Nearest neighbors are geometry, independent of user-selected bond ranges.
  const near = new Float64Array(atoms.length).fill(Infinity)
  for (let i = 0; i < atoms.length; i++) {
    const [x, y, z] = atoms[i].point
    for (let j = 0; j < i; j++) {
      const other = atoms[j].point
      const d2 = (x - other[0]) ** 2 + (y - other[1]) ** 2 + (z - other[2]) ** 2
      near[i] = Math.min(near[i], d2)
      near[j] = Math.min(near[j], d2)
    }
  }
  const contacts = connectBonds(atoms, near, settings, [...colors.keys()])
  const unit = Math.cbrt(cell.volume / cell.sites.length)
  for (const [i, atom] of atoms.entries()) {
    const weight = { Cs: 1.12, Pb: 1.05, H: 0.59, I: 0.92 }[atom.element] || 1
    atom.radius = weight * Math.min(0.18 * unit, 0.24 * Math.sqrt(near[i]))
  }
  const axes = cell.lattice.map((v, i) => v.map((a) => a / cell.lengths[i]))
  const coord = settings.coordination
  let faceBonds = contacts.bonds
  if (coord)
    faceBonds = contacts.bonds.filter(
      ([i, j]) =>
        (atoms[i].element === coord.from && atoms[j].element === coord.to) ||
        (atoms[j].element === coord.from && atoms[i].element === coord.to),
    )
  else if (settings !== defaultBonds) faceBonds = connectBonds(atoms, near).bonds
  const faces = octahedra(atoms, faceBonds).filter(
    (f) => !coord || (atoms[f.center].element === coord.from && !atoms[f.center].extra),
  )
  return {
    ...shown,
    colors,
    ...contacts,
    near,
    corners,
    axes,
    repeat,
    layerAxis: layer?.axis,
    faces,
    nonPeriodic: cell.nonPeriodic,
  }
}

// Rows are right, down, and toward the observer. Rotations are relative
// to the current screen, so dragging still works above and below the poles.
export function orbit(rows, horizontal, vertical) {
  const [right, down, front] = rows
  const combine = (a, b, r) => a.map((x, i) => Math.cos(r) * x + Math.sin(r) * b[i])
  const depth = combine(front, right, -horizontal)
  return [combine(right, front, horizontal), combine(down, depth, vertical), combine(depth, down, -vertical)]
}

export const initialView = orbit(
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, -1, 0],
  ],
  -0.66,
  0.33,
)

const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
const unit = (p) => {
  const n = Math.hypot(...p)
  return p.map((x) => x / n)
}
const difference = (a, b) => a.map((x, i) => x - b[i])

// Only draw six-neighbor shells whose convex hull has octahedral connectivity.
// The center and the other three vertices must be strictly inside each face.
function octahedra(atoms, bonds) {
  const neighbors = atoms.map(() => [])
  for (const [a, b] of bonds) {
    neighbors[a].push(b)
    neighbors[b].push(a)
  }
  const faces = []
  for (const [center, ids] of neighbors.entries()) {
    if (ids.length !== 6) continue
    const shell = []
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 5; j++)
        for (let k = j + 1; k < 6; k++) {
          const tri = [ids[i], ids[j], ids[k]]
          const [a, b, c] = tri.map((id) => atoms[id].point)
          const normal = cross(difference(b, a), difference(c, a))
          const side = (id) => dot(normal, difference(atoms[id].point, a))
          const inside = Math.sign(side(center))
          if (inside && ids.every((id) => tri.includes(id) || side(id) * inside > 1e-8))
            shell.push({ tri, center })
        }
    if (shell.length === 8 && ids.every((id) => shell.filter((f) => f.tri.includes(id)).length === 4))
      faces.push(...shell)
  }
  return faces
}

// Sight lines use direct lattice vectors, not normals to (hkl) planes.
export function axialView(axes, axis) {
  const front = axes[axis]
  const up = axes[axis === 2 ? 1 : 2]
  const right = unit(cross(up, front))
  return [right, cross(right, front), front]
}

export function measureAtoms(atoms) {
  if (atoms.length < 2) return { lengths: [], angle: null }
  const vectors = [atoms[0], atoms[2]].filter(Boolean).map((a) => difference(a.point, atoms[1].point))
  const lengths = vectors.map((v) => Math.hypot(...v))
  const cosine =
    vectors.length === 2 && lengths.every((n) => n > 0) ? dot(unit(vectors[0]), unit(vectors[1])) : null
  return {
    lengths,
    angle: cosine === null ? null : (180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, cosine))),
  }
}

export function projectCrystal(model, view, zoom, width, height, radiusScale = 1) {
  const project = (p) => view.map((row) => dot(row, p))
  const box = model.corners.map(project)
  const projected = model.atoms.map((a) => project(a.point))
  const margin = radiusScale * Math.max(...model.atoms.map((a) => a.radius))
  function bounds(axis) {
    if (!model.nonPeriodic) {
      const all = [...box, ...projected]
      const min = Math.min(...all.map((p) => p[axis])),
        max = Math.max(...all.map((p) => p[axis]))
      return { center: (min + max) / 2, extent: (max - min) / 2 + margin }
    }
    const min = Math.min(...projected.map((p, i) => p[axis] - radiusScale * model.atoms[i].radius))
    const max = Math.max(...projected.map((p, i) => p[axis] + radiusScale * model.atoms[i].radius))
    return { center: (min + max) / 2, extent: (max - min) / 2 }
  }
  const horizontal = bounds(0),
    vertical = bounds(1)
  const scale = zoom * 0.47 * Math.min(width / horizontal.extent, height / vertical.extent)
  const screen = ([x, y, z]) => ({
    x: width / 2 + scale * (x - horizontal.center),
    y: height / 2 + scale * (y - vertical.center),
    z: scale * z,
  })
  const atoms = model.atoms.map((atom, i) => ({
    ...atom,
    ...screen(projected[i]),
    r: Math.max(1.6, scale * atom.radius * radiusScale),
  }))
  return { atoms, corners: box.map(screen), axes: model.axes.map(project) }
}

export function pickAtom(atoms, x, y) {
  let hit
  for (const atom of atoms) {
    if ((!hit || hit.z < atom.z) && Math.hypot(atom.x - x, atom.y - y) <= Math.max(atom.r, 5)) hit = atom
  }
  return hit ?? null
}

export function pickSite(atoms, x, y) {
  return pickAtom(atoms, x, y)?.site ?? null
}
