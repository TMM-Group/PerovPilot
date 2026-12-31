import { atomElements } from './atom.js'

// Avoid blocking the UI on large supercells or nearly singular trial cells.
// Analyze the entire cell, never the subset of atoms used for visualization.
export const symmetryLimit = 512
export const symmetryTolerance = 1e-4
const z = new Map([...atomElements].map((symbol, i) => [symbol, i + 1]))

export function symmetryInput(cell) {
  if (!cell.sites.length || cell.sites.length > symmetryLimit) return null
  if (
    Math.min(...cell.lengths) < 0.1 ||
    Math.max(...cell.lengths) > 1000 ||
    cell.volume < cell.lengths.reduce((a, b) => a * b) * 1e-4
  )
    return null
  return {
    lattice: { basis: cell.lattice.flat() },
    positions: cell.sites.map((s) => s.frac.map((f) => f - Math.floor(f))),
    numbers: cell.sites.map((s) => z.get(s.element)),
  }
}

export function detectGroup(analyze, data) {
  const result = analyze(JSON.stringify(data), symmetryTolerance, 'Standard')
  if (!Number.isInteger(result.number) || result.number < 1 || result.number > 230 || !result.hm_symbol)
    return null
  return { number: result.number, symbol: result.hm_symbol.replaceAll(' ', ''), tolerance: result.symprec }
}
