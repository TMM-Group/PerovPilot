// Packaged builds use moyo's own asset URL, inlined by the standalone build.
// The dev server pre-bundles dependencies in .vite, so resolve its URL explicitly.
import init, {
  analyze_cell,
  operations_from_number,
  hall_symbol_entries_from_number,
} from '@spglib/moyo-wasm'
import { detectGroup } from './atomSymmetry.js'
let ready
async function initialize() {
  if (import.meta.env?.DEV) {
    const { default: source } = await import('@spglib/moyo-wasm/moyo_wasm_bg.wasm?url')
    return init({ module_or_path: source })
  }
  return init()
}
async function ensureMoyo() {
  ready ??= initialize().catch((e) => {
    ready = null
    throw e
  })
  await ready
}
export async function findGroup(data) {
  await ensureMoyo()
  return detectGroup(analyze_cell, data)
}

export async function groupOperations({ number, symbol, hall, setting }) {
  await ensureMoyo()
  const clean = (s) => s?.replace(/[ _]/g, '').toLowerCase()
  const [hm, code] = symbol?.split(':') || []
  const choice = setting || code
  const invalid = () => {
    throw Error('Unknown CIF space-group setting. Supply explicit symmetry operations.')
  }
  if (number !== undefined && !(Number.isInteger(number) && number >= 1 && number <= 230)) invalid()
  const entries = []
  for (let n = number || 1; n <= (number || 230); n++) {
    for (const e of hall_symbol_entries_from_number(n)) {
      if (hall && hall.trim().replace(/\s+/g, ' ') !== e.hall_symbol) continue
      if (!hall && hm && ![e.hm_short, e.hm_full].some((s) => clean(s) === clean(hm))) continue
      if (choice && clean(e.setting) !== clean(choice)) continue
      entries.push(e)
    }
  }
  if (!entries.length || new Set(entries.map((e) => e.number)).size > 1) invalid()
  const n = entries[0].number
  if (
    entries.length > 1 &&
    (hm || hall) &&
    !choice &&
    entries.some((e) => e.setting === '1' || e.setting === '2')
  )
    invalid()
  const config =
    entries.length === 1 ? { type: 'HallNumber', value: entries[0].hall_number } : { type: 'Standard' }
  return operations_from_number(n, config, false)
}
