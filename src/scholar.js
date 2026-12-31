import { lifetimePages } from './scholarLifetime.js'
import { processEvidence } from './scholarEvidence.js'
import { deviceTableEvidence, paperEvidence } from './scholarMetrics.js'
import { sweepTables } from './scholarCurve.js'
export const pdfFile = Symbol('PDF file')
// Local bibliography management. Only crossref() issues a network request.
function cleanText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function plainJATS(value) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return cleanText(
    String(value ?? '')
      .replace(/<\/(?:jats:)?p>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => entities[name]),
  )
}

export function paperDOI(value) {
  let id = String(value ?? '').match(/\b10\.\d{4,9}\/[^\s"<>，。；【】]+/i)?.[0] || ''
  id = id.replace(/[.,;:\]}]+$/, '')
  if (id.endsWith(')')) {
    const excess = id.split(')').length - id.split('(').length
    if (excess > 0) id = id.replace(new RegExp('\\){1,' + excess + '}$'), '')
  }
  return id.toLowerCase()
}

function paperYear(value) {
  return String(value ?? '').match(/(?:^|\D)((?:19|20)\d\d)(?!\d)/)?.[1] || ''
}

/** Extract local, page-addressable evidence from PDF page text or a plain text document. */
export function extractPaper(pages, filename = '', { allowScans = false, layouts = [] } = {}) {
  if (!Array.isArray(pages) || !pages.length || pages.some((p) => typeof p !== 'string'))
    throw Error('Provide an array of PDF page texts.')
  if (!allowScans && !pages.some((p) => p.trim()))
    throw Error('No selectable text. Run OCR on scanned pages before importing.')
  const first = pages.find((p) => p.trim())?.trim() || ''
  const head = first.slice(0, 2800).split(/\n\s*(?:references|参考文献)\s*\n/i)[0]
  const title = head
    .split(/\r?\n/)
    .map(cleanText)
    .find(
      (l) =>
        l.length >= 6 &&
        l.length <= 280 &&
        !/^(?:https?:|doi\b|abstract\b|摘要|research article\b|article\b|open access\b|journal of\b|copyright\b|©|10\.\d+\/)/i.test(
          l,
        ),
    )
  const abstract = pages
    .slice(0, 2)
    .join('\n')
    .slice(0, 12000)
    .match(
      /(?:^|\n)\s*(?:abstract\b|摘要)\s*[:：.-]?\s*([\s\S]{1,4000}?)(?=\n\s*(?:(?:1\.?\s*)?introduction\b|key\s*words?\b|关键词|引言)|$)/i,
    )?.[1]
  const evidence = []
  const doc = {
    source: filename || 'Document',
    pages: pages.length,
    textPages: 0,
    figurePages: [],
    lifetimePages: lifetimePages(pages),
    tables: [],
  }
  let pointBudget = 5000
  for (let i = 0; i < pages.length; i++) {
    const raw = pages[i].split(/(?:^|\n)\s*(?:references(?: and notes)?|参考文献)\s*\n/i)[0],
      page = i + 1
    if (!raw.trim()) continue
    doc.textPages++
    if (
      /(?:\b[JI]\s*[‐–—−-]\s*V\b|current(?: density)?[ \n‐–—−-]+(?:versus )?voltage|电流(?:密度)?[–−-]?电压)/i.test(
        raw,
      )
    )
      doc.figurePages.push(page)
    if (evidence.length < 500 && !/^Use of this article is subject/i.test(raw)) {
      const streamRows = deviceTableEvidence(raw, page)
      const layoutRows = layouts[i] ? deviceTableEvidence(layouts[i], page) : []
      const hits = [
        ...paperEvidence(raw, page),
        ...(layoutRows.length > streamRows.length ? layoutRows : streamRows),
        ...processEvidence(raw, page),
      ]
      evidence.push(...hits.map((hit) => ({ category: 'device', source: doc.source, ...hit })))
    }
    if (pointBudget > 0) {
      const tables = sweepTables(raw, page)
      const aligned = layouts[i] && !tables.length ? sweepTables(layouts[i], page) : tables
      for (const table of aligned) {
        if (table.points.length > pointBudget || doc.tables.length >= 12) break
        pointBudget -= table.points.length
        doc.tables.push(table)
      }
    }
  }
  const labelledDOI = head.match(/(?:doi\s*[:：]?\s*|doi\.org\/)(10\.\d{4,9}\/\S+)/i)?.[1]
  return {
    title: title || filename.replace(/\.[^.]+$/, '') || 'Untitled',
    doi: paperDOI(labelledDOI || head),
    year: paperYear(head.replace(/10\.\d{4,9}\/\S+/g, '')),
    journal: '',
    authors: [],
    abstract: cleanText(abstract),
    source: filename || 'Document',
    evidence: evidence.slice(0, 500),
    documents: [doc],
  }
}

/** RIS records exported from ShanHai or reference managers. Unknown tags are ignored. */
export function parseRIS(text) {
  if (typeof text !== 'string' || text.length > 8_000_000) throw Error('Provide a RIS file under 8 MB.')
  const papers = []
  let tags = {},
    current = ''
  function finish() {
    const get = (...keys) => cleanText(keys.map((k) => tags[k]?.[0]).find(Boolean))
    const title = get('TI', 'T1', 'CT')
    const doi = paperDOI(get('DO', 'DI')) || paperDOI(get('UR'))
    if (title || doi) {
      const abstract = get('AB', 'N2')
      papers.push({
        title,
        doi,
        year: paperYear(get('PY', 'Y1', 'DA')),
        journal: get('JO', 'JF', 'T2', 'JA', 'J2'),
        authors: [...new Set([...(tags.AU || []), ...(tags.A1 || [])].map(cleanText).filter(Boolean))],
        abstract,
        source: 'RIS',
        evidence: paperEvidence(abstract, 0),
      })
    }
    tags = {}
    current = ''
  }
  for (const line of text.trim().split(/\r\n?|\n/)) {
    const match = line.match(/^\s*([A-Z0-9]{2})\s+-\s*(.*)$/)
    if (match) {
      const [, tag, value] = match
      if (tag === 'TY' || tag === 'ER') finish()
      if (tag === 'ER') continue
      current = tag
      ;(tags[tag] ??= []).push(value)
    } else if (current && line.trim()) {
      const fields = tags[current]
      fields[fields.length - 1] += ' ' + line.trim()
    }
  }
  finish()
  if (!papers.length) throw Error('No RIS record with a title or DOI. Check the export format.')
  return papers
}

function paperKey(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Preserve distinct DOIs. Fall back to exact normalized titles when an identifier is missing. */
export function mergePapers(existing, added) {
  const out = [],
    byDOI = new Map(),
    byShanHai = new Map(),
    byTitle = new Map()
  for (const r of [...existing, ...added]) {
    const doi = paperDOI(r.doi),
      key = paperKey(r.title)
    const previous =
      byDOI.get(doi) ??
      (doi && byShanHai.get(r.shanHaiID)?.doi ? undefined : byShanHai.get(r.shanHaiID)) ??
      byTitle
        .get(key)
        ?.find((p) => !(p.doi && doi) && (!p.year || !r.year || String(p.year) === String(r.year)))
    if (!previous) {
      const next = { ...r, doi, authors: [...(r.authors || [])], evidence: [...(r.evidence || [])] }
      out.push(next)
      if (doi) byDOI.set(doi, next)
      if (r.shanHaiID) byShanHai.set(r.shanHaiID, next)
      if (key) {
        if (!byTitle.has(key)) byTitle.set(key, [])
        byTitle.get(key).push(next)
      }
      continue
    }
    if (doi) {
      previous.doi = doi
      byDOI.set(doi, previous)
    }
    if (r.shanHaiID) {
      previous.shanHaiID = r.shanHaiID
      byShanHai.set(r.shanHaiID, previous)
    }
    if (!previous.locations?.length && r.locations?.length) previous.locations = r.locations
    for (const name of ['zh', 'title', 'year', 'journal', 'abstract', 'source'])
      if (!previous[name] && r[name]) previous[name] = r[name]
    if (!previous.authors.length && r.authors?.length) previous.authors = [...r.authors]
    if (r.documents?.length) {
      const docs = [...(previous.documents || [])]
      for (const doc of r.documents) {
        const index = docs.findIndex((d) => d.source === doc.source)
        if (index < 0) docs.push(doc)
        else if (!docs[index][pdfFile] && doc[pdfFile]) docs[index] = doc
      }
      previous.documents = docs
    }
    // Re-importing a document refreshes its extraction. Keep only the
    // observations from the live file when old local records are merged.
    const fresh = new Set(previous.documents?.filter((d) => d[pdfFile]).map((d) => d.source))
    const seen = new Set(previous.evidence.map((e) => JSON.stringify(e)))
    for (const item of r.evidence || []) {
      if (
        item.source &&
        fresh.has(item.source) &&
        !r.documents?.some((d) => d.source === item.source && d[pdfFile])
      )
        continue
      const id = JSON.stringify(item)
      if (!seen.has(id)) {
        previous.evidence.push(item)
        seen.add(id)
      }
    }
  }
  return out
}

export function findPapers(records, query) {
  const tokens = cleanText(query)
    .replace(/https?:\/\/(?:dx\.)?doi\.org\//gi, '')
    .split(/\s+/)
    .map(paperKey)
    .filter(Boolean)
  if (!tokens.length) return records.slice()
  return records.filter((r) => {
    const haystack = [
      r.title,
      r.zh,
      r.year,
      r.journal,
      r.doi,
      r.abstract,
      r.source,
      ...(r.authors || []),
      ...(r.evidence || []).map((e) => [e.field, e.value, e.unit, e.snippet].join(' ')),
    ]
      .map(paperKey)
      .join(' ')
    return tokens.every((q) => haystack.includes(q))
  })
}

/** Sends only the explicit search terms to Crossref. No file contents are attached. */
export async function crossref(query) {
  const q = cleanText(query)
  if (!q || q.length > 400) throw Error('Use 1–400 characters for a Crossref query.')
  const args = new URLSearchParams({ 'query.bibliographic': q, rows: '12' })
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 12_000)
  try {
    const response = await fetch('https://api.crossref.org/works?' + args, {
      signal: abort.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok)
      throw Error(
        'Crossref HTTP ' +
          response.status +
          (response.status === 429 ? '. Rate limited, try later.' : '. Try again later.'),
      )
    const data = await response.json()
    if (!Array.isArray(data?.message?.items)) throw Error('Crossref returned an unexpected response.')
    return data.message.items
      .map((r) => {
        const year = (r.published || r.issued || r['published-online'])?.['date-parts']?.[0]?.[0]
        const abstract = plainJATS(r.abstract)
        return {
          title: plainJATS(r.title?.[0]),
          doi: paperDOI(r.DOI),
          year: paperYear(year),
          authors: (r.author || [])
            .map((a) => cleanText(a.name || [a.given, a.family].filter(Boolean).join(' ')))
            .filter(Boolean),
          journal: plainJATS(r['container-title']?.[0]),
          abstract,
          source: 'Crossref',
          evidence: paperEvidence(abstract, 0),
        }
      })
      .filter((r) => r.title || r.doi)
  } catch (err) {
    if (abort.signal.aborted)
      throw Error('Crossref timed out after 12 seconds. Retry or import a local RIS file.')
    if (err.message?.startsWith('Crossref')) throw err
    throw Error('Crossref unavailable. Check your network or import a local RIS file.')
  } finally {
    clearTimeout(timer)
  }
}

// Portable ShanHai catalogue or read-only shanhai_search response. Allow-list
// metadata fields so a local catalogue cannot import paths, tokens or notes.
export function shanHaiPapers(data) {
  const entries = Array.isArray(data) ? data : data?.papers
  if (!Array.isArray(entries) || entries.length > 100000) throw Error('Expected a ShanHai catalog.json file.')
  return entries
    .filter((p) => p && typeof p === 'object')
    .map((p) => {
      const title = cleanText(p.title_en || p.title_zh)
      const authors = Array.isArray(p.authors) ? p.authors : [p.authors]
      const abstract = cleanText(p.abstract_en || p.abstract_zh).slice(0, 8000)
      return {
        title,
        zh: cleanText(p.title_zh),
        shanHaiID: cleanText(p.id),
        source: 'ShanHai',
        authors: authors.map((a) => cleanText(a?.name || a)).filter(Boolean),
        year: paperYear(p.year),
        journal: cleanText(p.journal || p.journal_abbr),
        doi: paperDOI(p.doi),
        abstract,
        evidence: paperEvidence(abstract, 0),
        locations: Array.isArray(p.hits)
          ? p.hits
              .filter((h) => Number.isSafeInteger(h?.page) && h.page > 0)
              .map((h) => ({ page: h.page, si: !!h.si }))
          : [],
      }
    })
    .filter((p) => p.title || p.doi)
}
