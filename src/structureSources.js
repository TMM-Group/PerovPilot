import { analyzePOSCAR, directPOSCAR, geometryOnly } from './atom.js'
import { database, reducedFormula } from './atomStructures.js'
import { importCrystal } from './crystalImport.js'
import catalog from './structureCatalog.json' with { type: 'json' }
import wmd from './structureWmd.json' with { type: 'json' }

// Source records, filters and licenses are documented in docs/structure-sources.md.
export const wmdRevision = 'fe4b188d5c7549050d9994c64bc86636968addd6'
export const wmdBase = 'WMD-group/hybrid-perovskites/'
export const apiRoot = 'https://api.materialsproject.org/materials/summary/'
export const mpFields = 'material_id,formula_pretty,structure,symmetry'
export const sourceLink = (source, row) => {
  if (source === 'mp') return 'https://materialsproject.org/materials/' + row.id
  if (source === 'wmd') return 'https://github.com/' + wmdBase + 'blob/' + wmdRevision + '/' + row.path
  if (source === 'jarvis') return 'https://www.ctcms.nist.gov/~knc6/static/JARVIS-DFT/' + row.id + '.xml'
  return database + '/' + row.id
}

function normalize(value) {
  return value
    .trim()
    .replace(/\s+/g, '')
    .replace(/[₀-₉]/g, (c) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c))
}
function expand(value) {
  return normalize(value)
    .replace(/^MA(?=Pb|Sn|Ge)/, 'CH6N')
    .replace(/^FA(?=Pb|Sn|Ge)/, 'CH5N2')
}
function key(value) {
  try {
    return reducedFormula(expand(value))
  } catch {
    return ''
  }
}

const local = Object.fromEntries(
  Object.entries(catalog).map(([source, records]) => [
    source,
    records.map(([id, formula, group, species, counts, lattice, frac]) => ({
      id,
      formula,
      group,
      species,
      counts,
      lattice,
      frac,
      nsites: frac.length / 3,
      canonical: key(formula),
      layer: source === 'jarvis',
    })),
  ]),
)
local.wmd = wmd.map(([path, formula, phase, nsites]) => ({
  id: path.split('/')[1].replace('.POSCAR.vasp', ''),
  path,
  formula,
  phase,
  nsites,
  canonical: key(formula),
}))

export function queryLocal(source, query = '') {
  const records = local[source] || []
  if (!query.trim()) return records
  const needle = normalize(query).toLowerCase()
  const match = key(query)
  const exact = records.filter((r) => (match && match === r.canonical) || r.id.toLowerCase() === needle)
  if (exact.length) return exact
  return records.filter((r) => [r.id, r.formula, r.phase].some((s) => s?.toLowerCase().includes(needle)))
}

export function localPOSCAR(row) {
  const rows = (numbers) =>
    Array.from({ length: numbers.length / 3 }, (_, i) => numbers.slice(3 * i, 3 * i + 3).join(' '))
  return [
    (row.layer ? 'JARVIS-DFT 2D ' : 'Alexandria PBE ') + row.id,
    '1.0',
    ...rows(row.lattice),
    row.species.join(' '),
    row.counts.join(' '),
    'Direct',
    ...rows(row.frac),
    '',
  ].join('\n')
}
export async function libraryPOSCAR(row, request = fetch) {
  if (row.text) return row.text
  if (row.path) {
    if (!local.wmd.includes(row)) throw Error('structure')
    const response = await request(
      'https://raw.githubusercontent.com/' + wmdBase + wmdRevision + '/' + row.path,
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(18000),
      },
    )
    if (!response.ok) throw Error('network')
    const text = geometryOnly(await response.text())
    const cell = analyzePOSCAR(text)
    if (cell.sites.length !== row.nsites || key(cell.formula) !== row.canonical) throw Error('structure')
    return text
  }
  const text = localPOSCAR(row)
  analyzePOSCAR(text)
  return text
}

const mpID = /^mp-(?:[0-9]{1,12}|[a-z]{8})$/
export function mpQuery(value) {
  const formula = expand(value)
  if (mpID.test(formula)) return { material_ids: formula }
  if (!key(formula)) throw Error('formula')
  return { formula }
}
export function mpURL(value) {
  return (
    apiRoot +
    '?' +
    new URLSearchParams({ ...mpQuery(value), _fields: mpFields, _limit: '12', id_format: 'legacy' })
  )
}

export function localMPAvailable(url) {
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    url.port === '8765'
  )
}
export async function mpResults(payload) {
  const records = payload?.data ?? (Array.isArray(payload) ? payload : [payload])
  if (!Array.isArray(records) || records.length > 1000) throw Error('structure')
  const result = []
  for (const item of records) {
    if (typeof item?.material_id !== 'string' || !mpID.test(item.material_id) || !item.structure) continue
    try {
      const { text } = await importCrystal('structure.json', JSON.stringify(item.structure))
      const cell = analyzePOSCAR(text)
      const pretty = item.formula_pretty
      const id = item.material_id
      const group = item.symmetry?.number
      result.push({
        id,
        group: Number.isInteger(group) && group >= 1 && group <= 230 ? group : null,
        formula: typeof pretty === 'string' && key(pretty) === key(cell.formula) ? pretty : cell.formula,
        nsites: cell.sites.length,
        text: directPOSCAR({ ...cell, title: 'Materials Project ' + id }),
      })
    } catch {
      /* Ignore incomplete or disordered entries. */
    }
  }
  if (records.length && !result.length) throw Error('structure')
  return result
}
export async function searchMP(value, key, localService = false, request = fetch) {
  const query = mpQuery(value)
  if (!/^[a-zA-Z0-9_-]{32}$/.test(key)) throw Error('key')
  const options = {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(25000),
  }
  let response
  try {
    if (localService) {
      if (!localMPAvailable(globalThis.location)) throw Error('service')
      response = await request('/api/materials-project', {
        ...options,
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, formula: query.formula || query.material_ids }),
      })
    } else {
      response = await request(mpURL(value), { ...options, headers: { 'X-API-KEY': key } })
    }
  } catch {
    throw Error('network')
  }
  if (!response.ok)
    throw Error([401, 403].includes(response.status) ? 'key' : response.status === 429 ? 'limit' : 'network')
  try {
    return await mpResults(await response.json())
  } catch {
    throw Error('structure')
  }
}

// No key is embedded in the downloaded file or shell history.
export function mpScript(value) {
  return `"""Use Python 3, then import the generated JSON in PerovPilot's Materials Project panel."""
import getpass
import json
from pathlib import Path
from urllib.request import HTTPRedirectHandler, Request, build_opener

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

url = "${mpURL(value)}"
request = Request(url, headers={"X-API-KEY": getpass.getpass("Materials Project API key: ").strip()})
with build_opener(NoRedirect()).open(request, timeout=30) as response:
    data = json.load(response)["data"]
path = Path("mp-structures.json")
with path.open("x", encoding="utf-8") as out:
    json.dump({"data": data}, out)
print(len(data), "records saved to", path.resolve())
`
}
