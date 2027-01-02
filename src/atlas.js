import { temporary } from './session.js'
import { parquetReadObjects } from 'hyparquet'
import { parseJV, metrics } from './analyst.js'

export const atlasURL = 'https://tmm-group.github.io/Perovskite-Atlas/'
const dbName = 'perovpilot-atlas-v1'
const columns = [
  'id',
  'source',
  'dataset',
  'doi',
  'year',
  'journal',
  'author',
  'composition',
  'short',
  'architecture',
  'etl',
  'htl',
  'gap',
  'area',
  'spectra',
  'intensity',
  'pce',
  'voc',
  'jsc',
  'ff',
  'module',
  't80',
  'protocol',
  'stack',
  'additives',
  'certified',
  'stability',
  'duration',
  'temperature',
  'humidity',
  'scan',
  'license',
]
let memory = null
let revision = 0

// A single request per device can block other IndexedDB writes (including
// chats) for seconds. Group by stable ID so a delta touches only dirty groups.
function groupId(id) {
  let index = 0
  for (let i = 0; i < id.length; i++) index = (index * 31 + id.charCodeAt(i)) % 256
  return index
}
export function deviceGroups(rows, delta) {
  const affected = delta
    ? new Set([...delta.put.map((row) => groupId(row.id)), ...delta.remove.map(groupId)])
    : null
  const groups = new Map(affected ? [...affected].map((id) => [id, []]) : [])
  for (const row of rows) {
    const id = groupId(row.id)
    if (affected && !affected.has(id)) continue
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(row)
  }
  return [...groups].map(([id, devices]) => ({ id, devices }))
}
export function readDevices(items, manifest) {
  if (!manifest || !items.length) return null
  const grouped = Array.isArray(items[0].devices)
  // Older versions stored each row under its own ID. Upgrade on the next refresh.
  const rows = grouped
    ? items.flatMap((item) => item.devices).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    : items
  return rows.length === manifest.records ? { rows, manifest, grouped } : null
}

// If a transaction fails, IndexedDB rolls back the rows together with the manifest.
async function cache(mode, action) {
  if (temporary || !globalThis.indexedDB) throw Error('Browser storage unavailable.')
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open(dbName, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('meta')
      r.result.createObjectStore('rows', { keyPath: 'id' })
    }
    r.onerror = () => reject(r.error)
    r.onsuccess = () => resolve(r.result)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['rows', 'meta'], mode)
      tx.onabort = () => reject(tx.error || Error('Atlas cache cancelled.'))
      const rows = tx.objectStore('rows'),
        meta = tx.objectStore('meta')
      if (mode === 'readonly') {
        const data = rows.getAll(),
          info = meta.get(1)
        tx.oncomplete = () => {
          try {
            resolve(readDevices(data.result, info.result))
          } catch (error) {
            reject(error)
          }
        }
      } else {
        tx.oncomplete = () => resolve()
        try {
          action(rows, meta)
        } catch (err) {
          tx.abort()
          reject(err)
        }
      }
    })
  } finally {
    db.close()
  }
}

export async function clearAtlas() {
  revision++
  memory = null
  if (temporary) return
  await cache('readwrite', (rows, meta) => {
    rows.clear()
    meta.clear()
  })
}
export async function cachedAtlas() {
  if (memory) return memory
  const start = revision
  const result = await cache('readonly').catch(() => null)
  if (revision === start) memory = result
  return memory
}

export function deltaRows(previous, next) {
  const old = new Map(previous.map((row) => [row.id, row]))
  const put = [],
    used = new Set()
  let added = 0
  for (const row of next) {
    if (typeof row.id !== 'string' || !row.id.trim() || used.has(row.id))
      throw Error('Duplicate or missing Atlas ID.')
    used.add(row.id)
    const prior = old.get(row.id)
    if (!prior) added++
    if (!prior || columns.some((k) => prior[k] !== row[k])) put.push(row)
    old.delete(row.id)
  }
  return { put, remove: [...old.keys()], added, updated: put.length - added, removed: old.size }
}

export async function fetchAtlas(path, limit) {
  const result = await fetch(atlasURL + path, {
    credentials: 'omit',
    cache: 'no-cache',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(30000),
  })
  if (!result.ok) throw Error('Atlas HTTP ' + result.status)
  const buf = await result.arrayBuffer()
  if (buf.byteLength > limit) throw Error('Unexpected Atlas file size.')
  return buf
}
const json = (buf) => JSON.parse(new TextDecoder().decode(buf))
export async function decodeAtlas(buf, manifest) {
  if (!globalThis.crypto?.subtle) throw Error('Open on HTTPS or localhost for Atlas integrity checks.')
  const digest = await crypto.subtle.digest('SHA-256', buf)
  const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  if (hash !== manifest.sha256 || manifest.bytes !== buf.byteLength)
    throw Error('Atlas checksum mismatch. Retry later.')
  const rows = await parquetReadObjects({ file: buf, columns })
  if (!rows.length || rows.length !== manifest.records) throw Error('Atlas row count mismatch.')
  return rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

let pending
export function syncAtlas() {
  return (pending ??= refresh().finally(() => {
    pending = null
  }))
}
async function refresh() {
  const start = revision,
    old = await cachedAtlas()
  const manifest = json(await fetchAtlas('data/manifest.json', 128000))
  if (
    !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
    !columns.every((k) => manifest.columns?.includes(k)) ||
    !Number.isSafeInteger(manifest.records) ||
    manifest.records < 1 ||
    manifest.records > 100000
  )
    throw Error('Unsupported Atlas manifest.')
  if (
    old?.manifest.sha256 === manifest.sha256 &&
    old.rows.length === manifest.records &&
    Object.hasOwn(old.rows[0], 'stack')
  )
    return { ...old, added: 0, removed: 0, updated: 0 }
  const rows = await decodeAtlas(await fetchAtlas('data/atlas-v1.parquet', 16000000), manifest)
  const { put, remove, ...counts } = deltaRows(old?.rows || [], rows)
  if (revision !== start) throw Error('Atlas update cancelled.')
  let temporary = false
  try {
    await cache('readwrite', (data, meta) => {
      const incremental = old?.grouped && !old.temporary
      if (!incremental) data.clear()
      for (const group of deviceGroups(rows, incremental ? { put, remove } : null)) {
        if (group.devices.length) data.put(group)
        else data.delete(group.id)
      }
      meta.put(manifest, 1)
    })
  } catch {
    temporary = true
  }
  if (revision !== start) throw Error('Atlas update cancelled.')
  revision++
  memory = { rows, manifest, temporary, grouped: true }
  return { ...memory, ...counts }
}

function norm(q) {
  return String(q)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/(dx\.)?doi\.org\//g, '')
    .trim()
}
export function filterAtlas(rows, q, arch = '') {
  const terms = norm(q).split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    if (arch && row.architecture !== arch) return false
    if (!terms.length) return true
    const raw = norm(
      [
        row.id,
        row.doi,
        row.author,
        row.journal,
        row.year,
        row.composition,
        row.short,
        row.architecture,
        row.etl,
        row.htl,
        row.dataset,
        row.source,
        row.additives,
        row.stack,
      ].join(' '),
    )
    return terms.every((term) => raw.includes(term))
  })
}
export async function searchAtlas(query) {
  const data = await cachedAtlas()
  if (!data) throw Error('Sync Perovskite Atlas in Analyst first. 请先在数据与机器学习中同步 Atlas。')
  return filterAtlas(data.rows, query)
}

// Match on DOI at publication level only. Never infer a device–curve pairing.
export function paperMatches(rows, papers) {
  const doiSet = new Set(papers.filter((p) => p.doi).map((p) => norm(p.doi)))
  return rows.filter((r) => r.doi && doiSet.has(norm(r.doi)))
}
export function eligible(r) {
  return (
    typeof r.doi === 'string' &&
    /^10\.\d{4,9}\/\S+$/i.test(r.doi) &&
    Number.isFinite(r.pce) &&
    r.pce >= 0 &&
    r.pce <= 100 &&
    r.intensity === 100 &&
    r.spectra === 'AM 1.5' &&
    r.module === false &&
    ['n-i-p', 'p-i-n'].includes(r.architecture) &&
    r.composition &&
    r.etl &&
    r.htl
  )
}
export function atlasTraining(rows) {
  const subset = rows.filter(eligible)
  if (subset.length < 4 || new Set(subset.map((r) => r.doi.toLowerCase())).size < 2)
    throw Error('Need ≥4 eligible devices from ≥2 papers. 至少需要 2 篇论文中的 4 个合格器件。')
  const names = [
    'pin',
    'Cs',
    'FA',
    'Br',
    'Sn',
    'TiO2_ETL',
    'SnO2_ETL',
    'PCBM_ETL',
    'Spiro_HTL',
    'PTAA_HTL',
    'NiO_HTL',
  ]
  const values = subset.map((r) => {
    const c = r.composition
    const f = [
      r.architecture === 'p-i-n',
      /Cs/.test(c),
      /FA/.test(c),
      /Br/.test(c),
      /Sn/.test(c),
      /TiO2/i.test(r.etl),
      /SnO2/i.test(r.etl),
      /PCBM/i.test(r.etl),
      /Spiro/i.test(r.htl),
      /PTAA/i.test(r.htl),
      /NiO/i.test(r.htl),
    ]
    return ['"' + r.doi.toLowerCase().replaceAll('"', '""') + '"', ...f.map(Number), r.pce].join(',')
  })
  const text = [['doi', ...names, 'PCE'].join(','), ...values].join('\n')
  return {
    name: 'Atlas-PCE-' + values.length + '.csv',
    text,
    source: 'Perovskite Atlas',
    ids: subset.map((r) => r.id),
  }
}

export async function cambridge() {
  const data = json(await fetchAtlas('curves/cambridge.json', 1000000))
  if (data.doi !== '10.17863/CAM.120938' || data.license !== 'CC BY-NC 4.0')
    throw Error('Check Atlas data terms.')
  return data.curves
    .filter((c) => c.kind === 'jv')
    .map((c) => {
      if (
        c.xUnit !== 'V' ||
        c.yUnit !== 'mA/cm²' ||
        c.x.length !== c.y.length ||
        ![...c.x, ...c.y].every(Number.isFinite)
      )
        throw Error('Unsupported Atlas J–V format.')
      const curve = parseJV(c.x.map((v, i) => v + ',' + c.y[i]).join('\n'))
      return {
        title: 'Cambridge · ' + c.label,
        kind: 'jv',
        curve,
        metrics: metrics(curve, 100),
        model: 'Measured J–V · Perovskite Atlas',
        parameters: { pin_mW_cm2: 100, id: c.id, source: c.source },
        description:
          'D. Kim et al. (2025), Apollo, https://doi.org/' +
          data.doi +
          ' via Perovskite Atlas · CC BY-NC 4.0 https://creativecommons.org/licenses/by-nc/4.0/ · output current sign normalized.',
      }
    })
}
