// All display geometry lives in real Cartesian space (Å). Periodic images keep
// the original one-based POSCAR site number and never enter an exported file.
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

export function buildCrystal(cell, periodic = true) {
  const colors = new Map([...new Set(cell.species)].map((e, i) => [e, swatches[e] || rest[i % rest.length]]))
  const center = (frac) =>
    cell.lattice[0].map((_, j) => frac.reduce((x, f, i) => x + (f - 0.5) * cell.lattice[i][j], 0))
  const corners = Array.from({ length: 8 }, (_, i) => center([i & 1, (i >> 1) & 1, (i >> 2) & 1]))
  const atoms = []
  for (const [i, site] of cell.sites.slice(0, previewLimit).entries()) {
    const faces = site.frac.map((x) => {
      const f = x - Math.floor(x)
      if (f < 1e-8 || 1 - f < 1e-8) return periodic ? [0, 1] : [0]
      return [f]
    })
    for (const a of faces[0])
      for (const b of faces[1])
        for (const c of faces[2]) {
          atoms.push({
            site: i + 1,
            element: site.element,
            point: center([a, b, c]),
            color: colors.get(site.element),
          })
        }
  }
  // Find short contacts among the visible atoms only. Two passes avoid
  // retaining an unbounded list of candidate pairs in a dense input.
  const near = new Float64Array(atoms.length).fill(Infinity)
  const bonds = []
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < atoms.length; i++) {
      const [x, y, z] = atoms[i].point
      for (let j = 0; j < i; j++) {
        const other = atoms[j].point
        const d2 = (x - other[0]) ** 2 + (y - other[1]) ** 2 + (z - other[2]) ** 2
        if (!pass) {
          near[i] = Math.min(near[i], d2)
          near[j] = Math.min(near[j], d2)
        } else if (d2 <= 4 ** 2 && d2 <= 1.16 ** 2 * Math.min(near[i], near[j])) {
          bonds.push([i, j])
        }
      }
    }
  }
  const unit = Math.cbrt(cell.volume / cell.sites.length)
  for (const [i, atom] of atoms.entries()) {
    const weight = { Cs: 1.12, Pb: 1.05, H: 0.59, I: 0.92 }[atom.element] || 1
    atom.radius = weight * Math.min(0.18 * unit, 0.24 * Math.sqrt(near[i]))
  }
  const axes = cell.lattice.map((v, i) => v.map((a) => a / cell.lengths[i]))
  return { atoms, colors, bonds, corners, axes }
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
  -0.48,
  0.22,
)

export function projectCrystal(model, view, zoom, width, height) {
  const project = (p) => view.map((row) => dot(row, p))
  const box = model.corners.map(project)
  const extent = (axis) => Math.max(...box.map((p) => Math.abs(p[axis])))
  const margin = Math.max(...model.atoms.map((a) => a.radius))
  const scale = zoom * 0.47 * Math.min(width / (extent(0) + margin), height / (extent(1) + margin))
  const screen = ([x, y, z]) => ({ x: width / 2 + scale * x, y: height / 2 + scale * y, z: scale * z })
  const atoms = model.atoms.map((atom) => ({
    ...atom,
    ...screen(project(atom.point)),
    r: Math.max(1.6, scale * atom.radius),
  }))
  return { atoms, corners: box.map(screen), axes: model.axes.map(project) }
}

export function pickSite(atoms, x, y) {
  let hit
  for (const atom of atoms) {
    if ((!hit || hit.z < atom.z) && Math.hypot(atom.x - x, atom.y - y) <= Math.max(atom.r, 5)) hit = atom
  }
  return hit?.site ?? null
}
