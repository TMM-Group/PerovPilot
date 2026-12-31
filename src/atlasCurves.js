// Optional Atlas curve files are separate from the device-table snapshot.
// Each collection has its own sample identifiers, units, citation and terms.
import { fetchAtlas } from './atlas.js'

export const atlasSources = {
  eqe: {
    doi: '10.17863/CAM.120938',
    credit: 'D. Kim et al. (2025) · Apollo',
    license: 'CC BY-NC 4.0',
    x: 'λ (nm)',
    axes: { eqe: 'EQE (%)' },
  },
  jv: {
    doi: '10.17863/CAM.120938',
    credit: 'D. Kim et al. (2025) · Apollo',
    license: 'CC BY-NC 4.0',
    x: 'V (V)',
    axes: { jv: 'J (mA/cm²)' },
  },
  perla: {
    doi: '10.1021/acsaem.9b01928',
    credit: 'PERLA Extract v2',
    license: 'See original article and source notices',
    x: 'Day',
    axes: { pce: 'PCE (%)', voc: 'Voc (V)', jsc: 'Jsc (mA/cm²)', ff: 'FF (%)' },
  },
  age: {
    doi: '10.5281/zenodo.8185883',
    credit: 'N. T. P. Hartono et al. (2023) · Zenodo',
    license: 'CC BY 4.0',
    x: 't (h)',
    axes: { pce: 'PCE (%)', retention: 'Retention (%)' },
  },
}

async function decode(buf) {
  const bytes = new Uint8Array(buf)
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const parts = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 5000000) {
      await reader.cancel()
      throw Error('Unexpected Atlas block size.')
    }
    parts.push(value)
  }
  return JSON.parse(await new Blob(parts).text())
}
function checked(kind, items) {
  if (!Array.isArray(items) || !items.length || items.length > 256)
    throw Error('Missing or oversized Atlas series.')
  for (const item of items) {
    if (
      typeof item.label !== 'string' ||
      typeof item.id !== 'string' ||
      !Array.isArray(item.x) ||
      item.x.length < 2 ||
      item.x.length > 10000
    )
      throw Error('Invalid Atlas sample.')
    for (const list of [item.x, ...Object.keys(atlasSources[kind].axes).map((key) => item[key])]) {
      if (!Array.isArray(list) || list.length !== item.x.length || !list.every(Number.isFinite))
        throw Error('Atlas samples must be finite, with matching lengths.')
    }
  }
  return { kind, items }
}

export async function loadAgingSample(index, id, read = fetchAtlas) {
  const { count, chunkSize, samples, rows } = index
  if (
    index.source !== 'https://doi.org/' + atlasSources.age.doi ||
    index.license !== 'https://creativecommons.org/licenses/by/4.0/' ||
    ![count, chunkSize, samples].every((n) => Number.isSafeInteger(n) && n > 0) ||
    samples !== index.hours * 6 ||
    rows?.length !== count ||
    !Number.isSafeInteger(id) ||
    id < 0 ||
    id >= count ||
    rows[id]?.id !== id
  )
    throw Error('Invalid Atlas ageing index or device ID.')
  const name = String(Math.floor(id / chunkSize)).padStart(3, '0')
  const block = await decode(await read('curves/age/' + name + '.json.gz', 3000000))
  const pce = block[id % chunkSize]
  if (!Array.isArray(pce) || pce.length !== samples || !(pce[0] > 0)) throw Error('Invalid PCE samples.')
  return {
    ...checked('age', [
      {
        id: String(id),
        label: 'ID ' + id,
        x: pce.map((_, i) => i / 6),
        pce,
        retention: pce.map((v) => (100 * v) / pce[0]),
      },
    ]),
    index,
  }
}

export async function loadAtlasSeries(kind, read = fetchAtlas) {
  if (kind === 'age')
    return loadAgingSample(await decode(await read('curves/age/index.json', 1000000)), 0, read)
  if (kind === 'perla') {
    const items = await decode(await read('curves/perla.json', 1000000))
    if (!Array.isArray(items) || items.some((c) => c.doi !== atlasSources.perla.doi))
      throw Error('Check PERLA source.')
    return checked(
      kind,
      items.map((c) => ({ ...c, x: c.day })),
    )
  }
  if (!['eqe', 'jv'].includes(kind)) throw Error('Unsupported Atlas source.')
  const data = await decode(await read('curves/cambridge.json', 1000000))
  const source = atlasSources[kind]
  if (data.doi !== source.doi || data.license !== source.license || !Array.isArray(data.curves))
    throw Error('Check Atlas data terms.')
  const items = data.curves
    .filter((c) => c.kind === kind)
    .map((c) => {
      const [x, y] = kind === 'eqe' ? ['nm', '%'] : ['V', 'mA/cm²']
      if (c.xUnit !== x || c.yUnit !== y) throw Error('Unexpected Atlas curve units.')
      return { ...c, [kind]: c.y }
    })
  return checked(kind, items)
}

export function seriesPoints(item, key) {
  return item.x.map((v, i) => ({ v, j: item[key][i] }))
}

export function atlasSeriesCSV(kind, item, key) {
  const src = atlasSources[kind]
  const quote = (v) => '"' + String(v).replaceAll('"', '""') + '"'
  // Prefix identifiers from remote metadata to keep them literal in spreadsheets.
  const meta = [
    'Source ' + src.credit + ' via Perovskite Atlas',
    src.doi,
    src.license,
    'ID ' + item.id,
    'Sample ' + item.label,
    key === 'retention'
      ? '100 * PCE / initial PCE'
      : kind === 'age'
        ? 'Sampling interval 10 min'
        : 'As supplied by Atlas',
  ].map(quote)
  return [
    [quote(src.x), quote(src.axes[key]), 'source', 'doi', 'terms', 'id', 'label', 'processing'].join(','),
    ...seriesPoints(item, key).map(({ v, j }) => [v, j, ...meta].join(',')),
  ].join('\n')
}
