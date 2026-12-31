import { parseFilter } from './retrieval.js'

// The only outbound vocabulary is defined here. Never interpolate prompts, PDFs or saved filter strings.
const structures = {
  'p-i-n': ['p-i-n', 'inverted'],
  'n-i-p': ['n-i-p', 'regular architecture'],
}
const metrics = {
  pce: ['efficiency', 'efficiencies', 'PCE'],
  voc: ['open-circuit voltage', 'Voc'],
  jsc: ['short-circuit current', 'Jsc'],
  ff: ['fill factor'],
  gap: ['bandgap', 'band gap'],
  t80: ['T80', 'stability', 'lifetime'],
}
const materials =
  'MAPbI3 FAPbI3 CsPbI3 CsPbBr3 MASnI3 FASnI3 CsSnI3 NiO NiOx SnO2 TiO2 ZnO Spiro-OMeTAD PTAA C60 PCBM PEDOT MeO-2PACz 2PACz LiF BCP CuSCN P3HT Al2O3 ZnMgO'.split(
    ' ',
  )
const topics = [
  [/叠层|tandem/i, 'tandem'],
  [/稳定性|stability/i, 'stability'],
  [/钝化|passivation/i, 'passivation'],
  [/离子迁移|ion migration/i, 'ion migration'],
  [/迟滞|滞后|hysteresis/i, 'hysteresis'],
  [/室内|indoor/i, 'indoor'],
]
const clause = (words) => '(' + words.map((word) => `TITLE_ABS:"${word}"`).join(' OR ') + ')'
const matches = (words) => new RegExp('\\b(?:' + words.join('|') + ')\\b', 'i')

function plain(s) {
  if (typeof s !== 'string') return ''
  return s
    .slice(0, 16000)
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<\/?[a-z][^>]{0,300}>/gi, '')
    .replace(/&(?:nbsp|thinsp|#160);/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function link({ doi, source, id }) {
  if (
    typeof doi === 'string' &&
    /^10\.\d{4,9}\/[-._;()/:\w]{1,180}$/.test(doi) &&
    !/\/\.{1,2}(?:\/|$)/.test(doi)
  )
    return 'https://doi.org/' + doi
  if ((source === 'MED' && /^\d{1,12}$/.test(id)) || (source === 'PMC' && /^PMC\d{1,12}$/.test(id)))
    return `https://europepmc.org/article/${source}/${id}`
}

// Preserve the source sentence and qualifiers. A paper may report multiple architectures, modules and scans.
function excerpt(abstract, title, arch, metric, topic) {
  const lines = abstract.split(/(?<=[.!?])\s+/)
  const focus = matches(topic ? [topic] : metrics[metric])
  const structure = arch && matches(structures[arch])
  const candidates = lines.filter((s) => focus.test(s) && (metric !== 'pce' || topic || /\d\s*%/.test(s)))
  const primary = candidates.find((s) => structure && structure.test(s)) || candidates[0]
  if (!primary) return ''
  const fragments = [primary]
  if (structure && !structure.test(title + ' ' + primary)) {
    const other = lines.find((s) => structure.test(s) && s.length + primary.length <= 447)
    if (!other) return ''
    fragments.push(other)
  }
  const text = fragments.sort((a, b) => lines.indexOf(a) - lines.indexOf(b)).join(' … ')
  return text.length > 450 ? text.slice(0, 449) + '…' : text
}

async function lookup(arch, metric, topic, year, terms, signal) {
  const query = [
    clause(['perovskite solar cells', 'perovskite solar cell']),
    arch && clause(structures[arch]),
    clause(metrics[metric]),
    topic && clause([topic]),
    ...terms.map((material) => clause([material])),
    year && `FIRST_PDATE:[${year}-01-01 TO ${year}-12-31]`,
    'HAS_ABSTRACT:y NOT PUB_TYPE:Review',
  ]
    .filter(Boolean)
    .join(' AND ')
  const params = new URLSearchParams({
    query,
    sort: 'FIRST_PDATE_D desc',
    resultType: 'core',
    pageSize: 12,
    format: 'json',
  })
  const r = await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + params, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!r.ok) return []
  const rows = (await r.json()).resultList?.result
  if (!Array.isArray(rows)) return []
  const records = []
  for (const row of rows.slice(0, 12)) {
    if (!row) continue
    const title = plain(row.title).slice(0, 260),
      abstract = plain(row.abstractText)
    const date = row.firstPublicationDate,
      url = link(row)
    if (!url || !title || !abstract || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const stamp = Date.parse(date)
    if (
      !Number.isFinite(stamp) ||
      stamp > Date.now() ||
      new Date(stamp).toISOString().slice(0, 10) !== date ||
      (year && !date.startsWith(String(year)))
    )
      continue
    if (!/perovskite solar cells?/i.test(title + ' ' + abstract)) continue
    const text = excerpt(abstract, title, arch, metric, topic)
    if (text) records.push({ title, url, date, text, page: 'Scholar' })
  }
  return records
}

export async function searchPapers({ question, filter, signal } = {}) {
  signal?.throwIfAborted()
  try {
    const q = plain(question)
    // A stale architecture from a previous turn must not turn unrelated questions into a search.
    const pv =
      /光伏|太阳能|效率|开路电压|填充因子|短路电流|solar|photovoltaic|efficien|\b(?:PCE|Voc|Jsc|FF)\b/i.test(
        q,
      )
    const architecture = /\b(?:p-i-n|n-i-p)\b|(?:倒置|正置|反式)(?:结构|电池|器件)/i.test(q)
    if (!architecture && !(pv && /钙钛矿|perovskite|倒置|正置|反式|\b(?:pin|nip|pscs?)\b/i.test(q))) return []
    if (/发光二极管|催化|\b(?:peleds?|leds?|catalysis)\b/i.test(q)) return []
    const f = filter || parseFilter(q)
    if (f.id || f.doi) return []
    const year = f.year && /^(?:19|20)\d{2}$/.test(f.year) ? Number(f.year) : null
    const archs = Object.keys(structures).filter((key) => f.archs?.includes(key))
    const metric = Object.hasOwn(metrics, f.metric) ? f.metric : 'pce'
    const terms = materials.filter((key) => f.terms?.includes(key.toLowerCase())).slice(0, 2)
    const topic = topics.find(([pattern]) => pattern.test(q))?.[1]
    const timeout = AbortSignal.timeout(8000)
    const bounded = signal ? AbortSignal.any([signal, timeout]) : timeout
    const groups = await Promise.all(
      (archs.length ? archs : ['']).map((a) =>
        lookup(a, metric, topic, year, terms, bounded).catch(() => []),
      ),
    )
    signal?.throwIfAborted()
    const hits = new Map()
    while (hits.size < 4 && groups.some((g) => g.length)) {
      for (const group of groups) {
        const record = group.shift()
        if (record && hits.size < 4) hits.set(record.url.toLowerCase(), record)
      }
    }
    return [...hits.values()]
  } catch {
    signal?.throwIfAborted()
    return []
  }
}
