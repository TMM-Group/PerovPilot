import React, { useState } from 'react'
import { BookOpen, Globe2, Upload, Search, ArrowUpRight, Download } from 'lucide-react'
import { usePP, save, post } from './util.js'
import { crossref, parseRIS, extractPaper, findPapers, mergePapers } from './scholar.js'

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
  const [busy, setBusy] = useState(false),
    [online, setOnline] = useState(null)
  const local = findPapers(papers, query)
  const results = online || local
  function add(items) {
    if (!items.length) return
    const next = mergePapers(items, papers)
    setPapers(next)
    setQuery('')
    setOnline(null)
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
      add(await readDocs(file, api.ok))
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
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flow">
      <section className="card flow">
        <div className="row">
          <h3>{t('Literature & evidence', '文献与原始证据')}</h3>
          <label className="btn outline">
            <Upload size={16} />
            {t('Import RIS / TXT / PDF', '导入 RIS / TXT / PDF')}
            <input
              hidden
              type="file"
              disabled={busy}
              accept=".ris,.txt,.pdf"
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
            placeholder={t('Search by title, author, DOI or keyword', '输入标题、作者、DOI 或关键词')}
            onChange={(e) => {
              setQuery(e.target.value)
              setOnline(null)
            }}
          />
          <button disabled={!query.trim() || busy} onClick={remote} className="primary">
            <Globe2 size={16} />
            {busy ? t('Working…', '处理中…') : t('Search Crossref', '联网查 Crossref')}
          </button>
        </div>
        <small>
          {t(
            'Local filtering is automatic. Crossref receives only your search terms. Import a ShanHai RIS export, or text with form-feed page breaks. PDF text extraction requires the local server.',
            '输入时自动筛选本地文献。点击联网检索时仅发送关键词。支持山海导出的 RIS、分页文本和本地服务解析的文字版 PDF。',
          )}
        </small>
      </section>
      <section className="card">
        <div className="row">
          <h3>
            {online ? 'Crossref' : t('Library', '本地文献库')} · {results.length}
          </h3>
          <div className="inline">
            {online && (
              <>
                <button className="link" onClick={() => setOnline(null)}>
                  {t('Back', '返回')}
                </button>
                <button className="outline" disabled={!results.length} onClick={() => add(results)}>
                  <BookOpen size={16} />
                  {t('Add results', '收入文献库')}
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
          <Papers items={results} />
        )}
      </section>
    </div>
  )
}
