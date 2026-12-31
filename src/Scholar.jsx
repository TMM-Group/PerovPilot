import React, { useState } from 'react'
import {
  BookOpen,
  Globe2,
  Upload,
  Search,
  Download,
  CheckCircle2,
  LoaderCircle,
  ArrowRight,
  FileCheck2,
} from 'lucide-react'
import { usePP, save, post } from './util.js'
import { shanHaiPapers, crossref, parseRIS, extractPaper, findPapers, mergePapers } from './scholar.js'
import { paperResults } from './paperSummary.js'
import { Papers } from './ScholarResults.jsx'
export { Papers }

export async function readDocs(file, _api, progress) {
  if (file.size > 10 * 1024 ** 2) throw Error('Use a document under 10 MiB. 文件不能超过 10 MiB。')
  if (/\.pdf$/i.test(file.name)) {
    const { readPDF } = await import('./pdfReader.js')
    return [await readPDF(file, progress)]
  }
  const text = await file.text()
  return /\.ris$/i.test(file.name) ? parseRIS(text) : [extractPaper(text.split('\f'), file.name)]
}

function Receipt({ state }) {
  const { t } = usePP()
  if (!state) return null
  const { file, step, page, pages, count, details, error } = state
  const stages = [t('Imported', '导入成功'), t('Parsing', '开始解析'), t('Parsed', '解析成功')]
  return (
    <section className={'sch-receipt' + (error ? ' sch-error' : '')} role="status" aria-live="polite">
      <div>
        {!error && <FileCheck2 size={16} />}
        <b>{file}</b>
        {stages.map(
          (name, i) =>
            i <= step && (
              <React.Fragment key={i}>
                <ArrowRight size={13} />
                <span>
                  {i === step && step < 2 && !error ? <LoaderCircle size={15} /> : <CheckCircle2 size={14} />}{' '}
                  {name}
                  {i === 1 && page > 0 && ' · ' + page + '/' + pages + t(' pages', ' 页')}
                </span>
              </React.Fragment>
            ),
        )}
      </div>
      {error ? (
        <span>
          {t('Could not parse', '解析失败')} · {error}
        </span>
      ) : (
        step === 2 && (
          <div>
            <b>{t('Results', '解析结果')}</b>
            <span>
              {count} {t('records', '篇文献')}
            </span>
            {details && (
              <>
                {[
                  [details.rows, t('samples', '组器件数据')],
                  [details.stacks, t('stacks', '组层序')],
                  [details.process, t('processes', '条工艺信息')],
                  [details.tests, t('tests', '组测试条件')],
                ].map(([items, label]) => (
                  <span key={label}>
                    {items.length} {label}
                  </span>
                ))}
                {details.lifetime > 0 && (
                  <span>
                    {details.lifetime} {t('pages mention stability', '页提及稳定性')}
                  </span>
                )}
                {details.mentions > 0 && (
                  <span>
                    {details.mentions} {t('pages mention J–V / I–V', '页提及 J–V / I–V')}
                  </span>
                )}
              </>
            )}
          </div>
        )
      )}
    </section>
  )
}
export default function Scholar() {
  const { t, papers, setPapers, api, notify, record, query, setQuery } = usePP()
  const [receipt, setReceipt] = useState(null)
  const fileInput = React.useRef(null)
  const [revision, setRevision] = useState(0)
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
    setRevision((n) => n + 1)
    if (!catalog && !search) {
      setQuery('')
      setOnline(null)
    }
    record({
      kind: 'scholar',
      title:
        items.length === 1
          ? items[0].title || items[0].doi
          : t('Literature import', '文献导入') + ' · ' + items.length,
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
    if (!/\.(pdf|txt|ris|json)$/i.test(file.name))
      return notify(t('Choose PDF, TXT, RIS or JSON.', '请选择 PDF、TXT、RIS 或 JSON。'))
    const pdf = /\.pdf$/i.test(file.name)
    const json = /\.json$/i.test(file.name)
    setBusy(true)
    setStatus('')
    setReceipt(null)
    let step = -1
    try {
      if (file.size > (json ? 64000000 : 10 * 1024 ** 2))
        throw Error(
          json ? t('Catalogue limit 64 MB', '目录文件上限 64 MB') : t('File limit 10 MiB', '文件上限 10 MiB'),
        )
      // Fail early on missing / unreadable file handles, keep all reads local.
      await file.slice(0, 32).arrayBuffer()
      const stage = (n, props = {}) => {
        step = n
        setReceipt({ file: file.name, step, ...props })
      }
      stage(0)
      await new Promise((resolve) => setTimeout(resolve, 0))
      stage(1)
      let items, details
      if (json) {
        items = shanHaiPapers(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
        if (!items.length)
          throw Error(t('No compatible catalogue records found.', '未识别到兼容的文献目录记录。'))
        setCatalog(items)
        setStatus(t('Catalogue preview · Merge a page to save it.', '目录预览 · 点击“合并本页”即可保存。'))
      } else {
        items = await readDocs(file, api.ok, (page, pages) => stage(1, { page, pages }))
        if (!items.length) throw Error(t('No records identified.', '未识别到文献记录。'))
        if (items[0].documents?.length)
          details = {
            ...paperResults(items[0]),
            mentions: items[0].documents[0].figurePages.length,
            lifetime: items[0].documents[0].lifetimePages?.length || 0,
          }
        add(items)
        setCatalog(null)
      }
      const pages = pdf ? items[0].documents[0].pages : 0
      stage(2, { page: pages, pages, count: items.length, details })
      setOnline(null)
      setQuery('')
      setOffset(0)
    } catch (e) {
      const msg =
        e instanceof SyntaxError
          ? t('Invalid catalogue JSON.', '目录 JSON 格式无效。')
          : /No RIS/.test(e.message)
            ? t(e.message, 'RIS 中缺少题名或 DOI，请检查导出格式。')
            : /No selectable text/.test(e.message)
              ? t(e.message, '未识别到可读文本。')
              : e.message
      setReceipt({ file: file.name, step, error: msg })
      setStatus('')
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
    <div
      className="flow sch-home"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!busy) load(e.dataTransfer.files[0])
      }}
    >
      <section className="sch-toolbar">
        <div className="sch-controls">
          <div className="sch-search">
            <Search size={16} />
            <input
              aria-label={t('Search papers', '检索文献')}
              value={query}
              disabled={busy}
              placeholder={t('Search title, author, DOI or keyword', '搜索标题、作者、DOI 或关键词')}
              onChange={(e) => {
                setQuery(e.target.value)
                setOnline(null)
                setOffset(0)
                setReceipt(null)
                setStatus('')
              }}
            />
          </div>
          <button disabled={!query.trim() || busy} onClick={remote}>
            <Globe2 size={15} />
            {t('Crossref', '检索 Crossref')}
          </button>
          <button type="button" className="primary" disabled={busy} onClick={() => fileInput.current.click()}>
            <Upload size={15} />
            {t('Import PDF / files', '导入 PDF / 文件')}
          </button>
          <input
            ref={fileInput}
            hidden
            type="file"
            disabled={busy}
            accept=".ris,.txt,.pdf,.json"
            onChange={(e) => {
              load(e.target.files[0])
              e.target.value = ''
            }}
          />
        </div>
        <Receipt state={receipt} />
        <div className="row sch-hint">
          <small role="status">
            {status ||
              t(
                'Drop PDF, RIS or TXT files here. Files are read locally.',
                '拖入 PDF、RIS 或 TXT 文件，在本机解析。',
              )}
          </small>
          <details>
            <summary>{t('Search & privacy', '检索与隐私')}</summary>
            <small>
              {t(
                'Extracts are stored locally. Crossref receives your keywords only when you click search.',
                '提取结果保存在本机。仅点击 Crossref 时向其发送检索关键词。',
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
                  '输入时自动检索本机山海索引与补充材料。可在设置中单独授权科研助手检索。',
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
          </details>
        </div>
      </section>
      {search && (
        <section className="card flow sch-library">
          <div className="row">
            <h3>
              {t('ShanHai', '山海文献库')} · {hits?.count ?? '…'}
            </h3>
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
      <section className="card flow sch-library">
        <div className="row">
          <h3>
            {online
              ? 'Crossref'
              : catalog
                ? t('Catalogue preview', '文献目录预览')
                : t('Library', '本地文献库')}{' '}
            · {online ? results.length : local.length}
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
              disabled={!results.length}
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
          <Papers key={[query, offset, revision].join('|')} items={results} />
        )}
        {catalog && !online && pager(local.length)}
      </section>
    </div>
  )
}
