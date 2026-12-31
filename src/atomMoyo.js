// Packaged builds use moyo's own asset URL, inlined by the standalone build.
// The dev server pre-bundles dependencies in .vite, so resolve its URL explicitly.
import init, { analyze_cell } from '@spglib/moyo-wasm'
import { detectGroup } from './atomSymmetry.js'
let ready
async function initialize() {
  if (import.meta.env.DEV) {
    const { default: source } = await import('@spglib/moyo-wasm/moyo_wasm_bg.wasm?url')
    return init({ module_or_path: source })
  }
  return init()
}
export async function findGroup(data) {
  ready ??= initialize().catch((e) => {
    ready = null
    throw e
  })
  await ready
  return detectGroup(analyze_cell, data)
}
