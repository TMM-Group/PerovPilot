// Phonon Studio's 53 display radii in Å (Cordero et al., Dalton Trans. 2008,
// doi:10.1039/B801115J). BSD-3-Clause notice in THIRD_PARTY.md.
const radii = {
  H: 0.31,
  Li: 1.28,
  Na: 1.66,
  K: 2.03,
  Rb: 2.2,
  Cs: 2.44,
  Be: 0.96,
  Mg: 1.41,
  Ca: 1.76,
  Sr: 1.95,
  Ba: 2.15,
  B: 0.84,
  C: 0.76,
  N: 0.71,
  O: 0.66,
  F: 0.57,
  Al: 1.21,
  Si: 1.11,
  P: 1.07,
  S: 1.05,
  Cl: 1.02,
  Ti: 1.6,
  V: 1.53,
  Cr: 1.39,
  Mn: 1.39,
  Fe: 1.32,
  Co: 1.26,
  Ni: 1.24,
  Cu: 1.32,
  Zn: 1.22,
  Ga: 1.22,
  Ge: 1.2,
  As: 1.19,
  Se: 1.2,
  Br: 1.2,
  Zr: 1.75,
  Nb: 1.64,
  Mo: 1.54,
  Ag: 1.45,
  Cd: 1.44,
  In: 1.42,
  Sn: 1.39,
  Sb: 1.39,
  Te: 1.38,
  I: 1.39,
  La: 2.07,
  Hf: 1.75,
  Ta: 1.7,
  W: 1.62,
  Au: 1.36,
  Hg: 1.32,
  Pb: 1.46,
  Bi: 1.48,
}

const epsilon = 1e-8
export const defaultBonds = { mode: 'near', scale: 1.15, min: 0, max: 3.5, rules: {} }
export const bondLimit = 20000
export const pairKey = (a, b) => [a, b].sort().join('-')
export const isCoordination = (settings, a, b) =>
  settings.coordination && pairKey(a, b) === pairKey(settings.coordination.from, settings.coordination.to)
const radius = (symbol) => radii[symbol] ?? 1.35
export const automaticMax = (settings, a, b) =>
  settings.mode === 'near' && !isCoordination(settings, a, b)
    ? null
    : settings.mode === 'uniform'
      ? (settings.max ?? defaultBonds.max)
      : +(
          (radius(a) + radius(b)) *
          (settings.mode === 'near' ? defaultBonds.scale : (settings.scale ?? defaultBonds.scale))
        ).toFixed(6)

export function thresholds(settings, a, b, rule = {}) {
  const autoMin =
    settings.mode === 'uniform' ? (settings.min ?? defaultBonds.min) : settings.mode === 'radii' ? 0.1 : 0
  const autoMax = automaticMax(settings, a, b)
  const min = rule.min ?? autoMin
  const max = rule.max ?? autoMax
  // A manual upper limit replaces even the nearest-neighbor cap.
  const scale = settings.scale ?? defaultBonds.scale
  const valid =
    (settings.mode !== 'radii' || rule.max != null || (scale >= 0.75 && scale <= 1.5)) &&
    Number.isFinite(min) &&
    min >= 0 &&
    (max === null ? min <= 4 : Number.isFinite(max) && max > 0 && min <= max)
  return { min, max, autoMin, autoMax, valid }
}

// Distances refer to atoms in the displayed model. Reuse the two-endpoint
// nearest distances without altering site positions, radii or octahedron faces.
export function connectBonds(
  atoms,
  near,
  settings = defaultBonds,
  symbols = [...new Set(atoms.map((a) => a.element))],
) {
  const index = new Map(symbols.map((e, i) => [e, i]))
  const types = atoms.map((a) => index.get(a.element))
  const table = symbols.map(() => [])
  const pairs = []
  for (let i = 0; i < symbols.length; i++) {
    for (let j = i; j < symbols.length; j++) {
      let a = symbols[i],
        b = symbols[j]
      const anion = /^(N|O|F|S|Cl|Se|Br|Te|I)$/
      if (anion.test(a) && !anion.test(b)) [a, b] = [b, a]
      const key = pairKey(a, b)
      const rule = settings.rules[key] || {}
      const range = thresholds(settings, a, b, rule)
      const row = {
        a,
        b,
        key,
        ...range,
        enabled: rule.enabled !== false,
        nearest: Infinity,
        count: 0,
        low2: Math.max(0, range.min - epsilon) ** 2,
        high2: ((range.max ?? 4) + epsilon) ** 2,
      }
      table[i][j] = table[j][i] = row
      pairs.push(row)
    }
  }
  const bonds = []
  let overflow = false
  for (let i = 0; i < atoms.length; i++) {
    const [x, y, z] = atoms[i].point
    const byType = table[types[i]]
    for (let j = 0; j < i; j++) {
      const point = atoms[j].point
      const d2 = (x - point[0]) ** 2 + (y - point[1]) ** 2 + (z - point[2]) ** 2
      if (d2 <= epsilon ** 2) continue
      // Outer ligands are added after the core. Only connect them back to an
      // in-range A1 center, never to other ligands or a second shell.
      if (atoms[i].extra && (atoms[j].extra || atoms[j].element !== settings.coordination?.from)) continue
      const row = byType[types[j]]
      if (d2 < row.nearest) row.nearest = d2
      if (overflow || !row.enabled || !row.valid || d2 < row.low2 || d2 > row.high2) continue
      if (row.max === null && d2 > 1.16 ** 2 * Math.min(near[i], near[j])) continue
      if (bonds.length === bondLimit) {
        overflow = true
        bonds.length = 0
        continue
      }
      row.count++
      bonds.push([i, j])
    }
  }
  for (const pair of pairs) {
    pair.nearest = Math.sqrt(pair.nearest)
    if (overflow) pair.count = 0
  }
  // Keep row positions stable when the user changes a cutoff.
  pairs.sort((a, b) => Number(a.a === a.b) - Number(b.a === b.b) || a.nearest - b.nearest)
  return { bonds, pairs, overflow }
}
