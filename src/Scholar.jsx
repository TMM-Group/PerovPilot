import React, { useState } from 'react'
import { BookOpen, Globe2, Upload, Search, ArrowUpRight, Download } from 'lucide-react'
import { usePP, save, post } from './util.js'
import { shanHaiPapers, crossref, parseRIS, extractPaper, findPapers, mergePapers } from './scholar.js'

export async function readDocs(file, api) {
  if (file.size > 10 * 1024 ** 2) throw Error('Use a document under 10 MiB.')
  if (/\.pdf$/i.test(file.name)) {
    if (!api)
      throw Error(
        'PDF 需要本地 Python 服务。请用源码包启动服务，或导入 RIS / TXT。 PDF requires the local Python server.',
      )
    return [extractPaper((await post('pdf', file, true)).pages, file.name)]
  }
  const text = await file.text()
  return /\.ris$/i.test(file.name) ? parseRIS(text) : [extractPaper(text.split('\f'), file.name)]
}
export function Papers({ items }) {
  const { t } = usePP()
  const [show, setShow] = useState(8)
  return (
    <div>
      {items.slice(0, show).map((p, i) => (
        <article key={p.doi + p.title + i} className="paper">
          <div className="row">
            <div className="inline">
              <span className="badge">{p.source}</span>
              <small>{[p.year, p.journal].filter(Boolean).join(' · ')}</small>
            </div>
            {p.doi && (
              <a href={'https://doi.org/' + encodeURI(p.doi)} target="_blank" rel="noreferrer">
                DOI <ArrowUpRight size={15} />
              </a>
            )}
          </div>
          <h4>{p.title || p.doi}</h4>
          {p.zh && p.zh !== p.title && <p>{p.zh}</p>}
          {p.locations?.length > 0 && (
            <p>
              <small>
                ShanHai · {p.locations.map((h) => (h.si ? 'SI ' : '') + 'p. ' + h.page).join(' · ')}
              </small>
            </p>
          )}
          <small>
            {p.authors.slice(0, 6).join(', ')}
            {p.authors.length > 6 ? ' et al.' : ''}
          </small>
          {p.abstract && (
            <details>
              <summary>{t('Abstract', '摘要')}</summary>
              <p>{p.abstract}</p>
            </details>
          )}
          {p.evidence.length > 0 && (
            <details open={i === 0}>
              <summary>
                {t('Candidate values · verify against source', '候选数据 · 请对照原文核实')} (
                {p.evidence.length})
              </summary>
              {p.evidence.slice(0, 30).map((e, j) => (
                <p className="evidence" key={j}>
                  <b>
                    {e.field} {e.value} {e.unit}
                  </b>{' '}
                  · {e.page ? 'p. ' + e.page : t('Abstract', '摘要')}
                  <br />
                  {e.snippet}
                </p>
              ))}
              {p.evidence.length > 30 && (
                <small>{t('Export JSON to see all candidates.', '导出 JSON 查看所有候选数据。')}</small>
              )}
            </details>
          )}
        </article>
      ))}
      {show < items.length && (
        <button className="outline" onClick={() => setShow((n) => n + 8)}>
          {t('Load more', '显示更多')}
        </button>
      )}
    </div>
  )
}
export default function Scholar() {
  const { t, papers, setPapers, api, notify, record, query, setQuery } = usePP()
  const [enableShanhai, setEnableShanhai] = useState(true)
  const [busy, setBusy] = useState(false),
    [online, setOnline] = useState(null)
  const [catalog, setCatalog] = useState(null),
    [hits, setHits] = useState(null),
    [offset, setOffset] = useState(0),
    [status, setStatus] = useState('')
  const search = !!api.shanhai && enableShanhai && !online && !catalog && query.trim()
  React.useEffect(() => {
    setHits(null)
    if (!search) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const response = await post('shanhai', { query: search, offset })
        if (active) setHits({ items: shanHaiPapers(response), count: response.count })
      } catch (e) {
        if (active) setHits({ error: e.message })
      }
    }, 550)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [search, offset])
  const local = React.useMemo(() => findPapers(catalog || papers, query), [catalog, papers, query])
  const results = online || (catalog ? local.slice(offset, offset + 25) : local)
  function add(items) {
    if (!items.length) return
    const next = mergePapers(items, papers)
    const added = next.length - papers.length
    setStatus(
      t('New records', '新增') + ' ' + added + ' · ' + t('Merged', '合并') + ' ' + (items.length - added),
    )
    setPapers(next)
    if (!catalog && !search) {
      setQuery('')
      setOnline(null)
    }
    record({
      kind: 'scholar',
      title: t('Literature import', '文献导入') + ' · ' + items.length,
      records: items.slice(0, 12),
      model: 'Scholar · ' + items[0].source,
      description: t(
        'For inspection only. Matches may refer to different devices.',
        '候选信息待核对，不同数值可能来自不同器件。',
      ),
    })
  }
  async function load(file) {
    if (!file) return
    setBusy(true)
    try {
      if (/\.json$/i.test(file.name)) {
        if (file.size > 64000000) throw Error('Use a ShanHai catalogue under 64 MB.')
        const data = shanHaiPapers(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
        if (!data.length) throw Error('No ShanHai catalogue records found.')
        setCatalog(data)
        setOnline(null)
        setStatus('')
        setOffset(0)
      } else add(await readDocs(file, api.ok))
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function remote() {
    setBusy(true)
    try {
      setOnline(await crossref(query))
      setOffset(0)
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  function pager(count) {
    return (
      count > 25 && (
        <div className="row">
          <button className="link" disabled={!offset} onClick={() => setOffset(offset - 25)}>
            {t('Previous', '上一页')}
          </button>
          <small>
            {offset + 1}–{Math.min(count, offset + 25)} / {count}
          </small>
          <button className="link" disabled={offset + 25 >= count} onClick={() => setOffset(offset + 25)}>
            {t('Next', '下一页')}
          </button>
        </div>
      )
    )
  }
  return (
    <div className="flow">
      <section className="card flow">
        <div className="row">
          <h3>{t('Literature & evidence', '文献与原始证据')}</h3>
          <label className="btn outline">
            <Upload size={16} />
            {t('Import RIS / TXT / PDF / ShanHai JSON', '导入 RIS / TXT / PDF / 山海 JSON')}
            <input
              hidden
              type="file"
              disabled={busy}
              accept=".ris,.txt,.pdf,.json"
              onChange={(e) => {
                load(e.target.files[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Search papers"
            value={query}
            disabled={busy}
            placeholder={t('Search by title, author, DOI or keyword', '输入标题、作者、DOI 或关键词')}
            onChange={(e) => {
              setQuery(e.target.value)
              setOnline(null)
              setOffset(0)
              setStatus('')
            }}
          />
          <button disabled={!query.trim() || busy} onClick={remote} className="primary">
            <Globe2 size={16} />
            {busy ? t('Working…', '处理中…') : t('Search Crossref', '联网查 Crossref')}
          </button>
        </div>
        <small>
          {t(
            'Local filtering is automatic. Only a Crossref search sends keywords online. Load ShanHai’s catalog.json to preview records and import matching pages. PDF extraction uses the local service.',
            '输入时自动筛选本地文献。仅点击 Crossref 才联网发送关键词。导入山海 catalog.json 可预览并分批合并题录。解析 PDF 需要本地服务。',
          )}
        </small>
        {api.shanhai ? (
          <label className="inline">
            <input
              type="checkbox"
              checked={enableShanhai}
              onChange={(e) => {
                setEnableShanhai(e.target.checked)
                setOffset(0)
              }}
            />
            {t(
              'Search the local ShanHai index and SI as I type. Pilot access is separate in Settings.',
              '输入时自动检索本机山海索引与补充材料。可在设置中单独授权 Pilot 检索。',
            )}
          </label>
        ) : (
          <a
            href="https://github.com/TMM-Group/PerovPilot/blob/main/docs/data.md"
            rel="noreferrer"
            target="_blank"
          >
            {t('Connect a local ShanHai index', '连接本机山海索引')} ↗
          </a>
        )}
        {status && <small role="status">{status}</small>}
      </section>
      {search && (
        <section className="card flow">
          <div className="row">
            <h3>ShanHai · {hits?.count ?? '…'}</h3>
            {hits?.items?.length > 0 && (
              <button className="outline" onClick={() => add(hits.items)}>
                <BookOpen size={16} />
                {t('Merge page', '合并本页')}
              </button>
            )}
          </div>
          {!hits ? (
            <small role="status">{t('Searching the local index…', '正在检索本机索引…')}</small>
          ) : hits.error ? (
            <p role="alert">{hits.error}</p>
          ) : (
            <>
              <Papers key={query + offset} items={hits.items} />
              {pager(hits.count)}
            </>
          )}
        </section>
      )}
      <section className="card flow">
        <div className="row">
          <h3>
            {online ? 'Crossref' : catalog ? t('ShanHai preview', '山海预览') : t('Library', '本地文献库')} ·{' '}
            {online ? results.length : local.length}
          </h3>
          <div className="inline">
            {(online || catalog) && (
              <>
                <button
                  className="link"
                  onClick={() => {
                    if (online) setOnline(null)
                    else setCatalog(null)
                    setOffset(0)
                  }}
                >
                  {t('Back', '返回')}
                </button>
                <button
                  className="outline"
                  disabled={!results.length}
                  onClick={() => {
                    add(results)
                    setOnline(null)
                  }}
                >
                  <BookOpen size={16} />
                  {t('Merge page', '合并本页')}
                </button>
              </>
            )}
            <button
              className="icon"
              title={t('Export JSON', '导出 JSON')}
              onClick={() => save('Scholar.json', JSON.stringify(results, null, 2), 'application/json')}
            >
              <Download size={19} />
            </button>
          </div>
        </div>
        {!results.length ? (
          <p className="muted">
            {t(
              'No matches. Try a shorter term, DOI, or a Crossref search.',
              '暂无匹配结果。试试较短的关键词、DOI 或 Crossref 联网检索。',
            )}
          </p>
        ) : (
          <Papers key={query + offset} items={results} />
        )}
        {catalog && !online && pager(local.length)}
      </section>
    </div>
  )
}
