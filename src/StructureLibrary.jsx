import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react'
import { usePP, save } from './util.js'
import { references } from './atomReferences.js'
import { displayFormula, findStructures, referenceLicense } from './atomStructures.js'
import {
  libraryPOSCAR,
  localMPAvailable,
  mpQuery,
  mpResults,
  mpScript,
  queryLocal,
  searchMP,
  sourceLink,
  wmdBase,
  wmdRevision,
} from './structureSources.js'
import './structureLibrary.css'

const pageSize = 24
const options = [
  ['alex', 'Alexandria PBE', 'Alexandria PBE'],
  ['mp', 'Materials Project', 'Materials Project'],
  ['halide', 'Halide perovskites', '卤化物钙钛矿'],
  ['oxide', 'Oxide perovskites', '氧化物钙钛矿'],
  ['nitride', 'Nitride perovskites', '氮化物钙钛矿'],
  ['jarvis', 'JARVIS-DFT · 2D', 'JARVIS-DFT · 二维材料'],
  ['wmd', 'WMD · Hybrid halides', 'WMD · 杂化卤化物'],
]
const hint = {
  halide: 'CsPbI₃',
  oxide: 'BaTiO₃',
  nitride: 'LaWN₃',
  jarvis: 'MoS₂ / JVASP-664',
  wmd: 'MAPbI₃ / FAPbI₃',
  mp: 'Si / mp-149',
  alex: 'CsPbI₃',
}
const licenseURL = {
  mp: 'https://materialsproject.org/about/terms',
  wmd: 'https://github.com/' + wmdBase + 'blob/' + wmdRevision + '/LICENSE.md',
}
const provenance = { mp: 'Materials Project', wmd: 'WMD · PBEsol', jarvis: 'Choudhary et al.' }
export default function StructureLibrary({ load }) {
  const { t } = usePP()
  const [source, set] = useState('alex')
  return (
    <>
      <label className="structure-source">
        {t('Database', '数据库')}
        <select value={source} onChange={(e) => set(e.target.value)}>
          {options.map(([id, en, zh]) => (
            <option value={id} key={id}>
              {t(en, zh)}
              {queryLocal(id).length ? ' · ' + queryLocal(id).length : ''}
            </option>
          ))}
        </select>
      </label>
      <Source key={source} source={source} load={load} />
    </>
  )
}

function Source({ source, load }) {
  const { t, api, atomFile } = usePP()
  const mp = source === 'mp',
    alex = source === 'alex',
    wmd = source === 'wmd'
  const remote = mp || alex
  const [query, setQuery] = useState(remote ? 'CsPbI₃' : '')
  const [remoteRows, updateRows] = useState(null)
  const [localService, useLocal] = useState(false)
  const [busy, wait] = useState(false)
  const [error, setError] = useState('')
  const [selected, select] = useState(0)
  const secret = useRef(null)
  const file = useRef(null)
  const request = useRef(0)
  useEffect(() => {
    wait(false)
    return () => {
      request.current++
    }
  }, [atomFile])
  const available = Boolean(mp && api?.ok && localMPAvailable(location))
  const rows = useMemo(
    () => (remote ? (remoteRows ?? (alex ? references : [])) : queryLocal(source, query)),
    [source, query, remoteRows],
  )
  const row = rows[selected]
  const start = Math.floor(selected / pageSize) * pageSize
  const messages = {
    formula: mp
      ? t('Use a formula or MP ID.', '请输入化学式或 MP 编号。')
      : t('Enter a valid formula.', '请输入有效的化学式。'),
    limit: t('Request limit reached. Try later.', '达到请求上限，请稍后重试。'),
    structure: t('No complete ordered structure in the response.', '未读到完整、有序的结构。'),
    key: t('Check the 32-character MP API key.', '请检查 32 位 MP API 密钥。'),
    empty: t('No matching structures.', '没有匹配的结构。'),
    network: mp
      ? t(
          'Request failed. If cross-origin access is blocked, use the local tools below.',
          '请求失败。若跨域受限，请使用下方本地查询工具。',
        )
      : alex
        ? t('Online search failed. Offline examples below.', '在线查询失败，下方为离线示例。')
        : t('Download failed. Check the source link.', '下载失败，请检查来源链接。'),
  }
  async function run(task) {
    const id = ++request.current
    wait(true)
    setError('')
    try {
      await task(() => id === request.current)
    } catch (e) {
      if (id === request.current) setError(Object.hasOwn(messages, e.message) ? e.message : 'network')
    } finally {
      if (id === request.current) wait(false)
    }
  }
  function search(e) {
    e.preventDefault()
    const token = secret.current?.value.trim()
    if (secret.current) secret.current.value = ''
    updateRows(null)
    select(0)
    run(async (live) => {
      const { formula } = mpQuery(query)
      if (!mp && !formula) throw Error('formula')
      if (localService && !available) throw Error('network')
      const found = mp
        ? await searchMP(query, token, localService)
        : (await findStructures(formula)).map((row) => ({ ...row, formula }))
      if (!live()) return
      updateRows(found)
      if (!found.length) setError('empty')
    })
  }
  function transfer(download) {
    run(async (live) => {
      const text = await libraryPOSCAR(row)
      if (!live()) return
      if (download) save(row.id + '.vasp', text)
      else {
        const origin = mp ? 'MP' : wmd ? 'WMD' : row.layer ? 'JARVIS 2D' : 'Alexandria'
        load({
          text,
          name: origin + ' · ' + row.id,
          source: row.id,
          displayFormula: row.formula,
          databaseGroup: row.group,
          layer: row.layer,
        })
      }
    })
  }
  return (
    <>
      <form className="structure-search" onSubmit={remote ? search : (e) => e.preventDefault()}>
        {mp && (
          <>
            <label>
              <span className="row">
                {t('Temporary API key', '临时 API 密钥')}
                <a href="https://next-gen.materialsproject.org/dashboard" rel="noreferrer" target="_blank">
                  {t('Get key', '获取密钥')}
                </a>
              </span>
              <input
                type="password"
                autoComplete="off"
                ref={secret}
                spellCheck={false}
                maxLength={128}
                disabled={busy}
              />
            </label>
            {available && (
              <label className="inline">
                <input
                  type="checkbox"
                  checked={localService}
                  disabled={busy}
                  onChange={(e) => useLocal(e.target.checked)}
                />
                {t('Use this computer’s MP relay', '通过本机服务查询 MP')}
              </label>
            )}
            <small>
              {available && localService
                ? t(
                    'The local service forwards the key to MP. Cleared after submission.',
                    '由本机服务将密钥转发至 MP，提交后清空。',
                  )
                : t(
                    'Sent only to api.materialsproject.org and cleared on submit.',
                    '密钥仅发往 api.materialsproject.org，提交后清空。',
                  )}
            </small>
          </>
        )}
        <div className={remote ? 'atom-query' : ''}>
          <label>
            {mp
              ? t('Formula or MP ID', '化学式或 MP 编号')
              : remote
                ? t('Formula', '化学式')
                : t('Filter by formula or ID', '筛选化学式或编号')}
            <input
              disabled={busy}
              value={query}
              placeholder={hint[source]}
              spellCheck={false}
              autoComplete="off"
              maxLength={100}
              type="search"
              onChange={(e) => {
                setQuery(e.target.value)
                updateRows(null)
                select(0)
                setError('')
              }}
            />
          </label>
          {remote && (
            <button className="outline" disabled={busy || !query.trim()}>
              <Search size={15} />
              {busy ? '…' : t('Search', '查询')}
            </button>
          )}
        </div>
      </form>
      {mp && (
        <details className="structure-aux">
          <summary>{t('Local query and JSON import', '本地查询与 JSON 导入')}</summary>
          <small>
            {t(
              'If your browser blocks MP, download this query, run it with Python 3, enter the key at the prompt and import mp-structures.json.',
              '若浏览器拦截 MP，请下载当前查询的脚本，在本机用 Python 3 运行并按提示输入密钥，再导入 mp-structures.json。',
            )}
          </small>
          <div className="row">
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                try {
                  save('mp-query.py', mpScript(query))
                } catch {
                  setError('formula')
                }
              }}
            >
              {t('Download script', '下载脚本')}
            </button>
            <button className="link" disabled={busy} onClick={() => file.current.click()}>
              {t('Import MP JSON', '导入 MP JSON')}
            </button>
          </div>
          <input
            ref={file}
            type="file"
            accept=".json"
            hidden
            aria-label="MP JSON"
            onChange={(e) => {
              const f = e.target.files[0]
              e.target.value = ''
              if (!f) return
              secret.current.value = ''
              updateRows(null)
              select(0)
              run(async (live) => {
                if (f.size > 10_000_000) throw Error('structure')
                const data = await f.text()
                let found
                try {
                  found = await mpResults(JSON.parse(data))
                } catch {
                  throw Error('structure')
                }
                if (live()) {
                  updateRows(found)
                  setQuery('')
                  if (!found.length) setError('empty')
                }
              })
            }}
          />
        </details>
      )}
      {error && <small role="alert">{messages[error]}</small>}
      {!remote && !rows.length && <small>{messages.empty}</small>}
      {row && (
        <>
          <div className="structure-picker">
            <div className="row">
              <span>
                {alex && !remoteRows
                  ? t('Offline references', '离线参考结构')
                  : wmd
                    ? t('Online files', '在线文件')
                    : remote
                      ? t('Results', '查询结果')
                      : t('Offline structures', '离线结构')}{' '}
                · {rows.length}
              </span>
              {rows.length > pageSize && (
                <div className="structure-pages">
                  <button
                    className="icon"
                    disabled={busy || start === 0}
                    aria-label={t('Previous page', '上一页')}
                    onClick={() => select(start - pageSize)}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  {start / pageSize + 1}/{Math.ceil(rows.length / pageSize)}
                  <button
                    className="icon"
                    disabled={busy || start + pageSize >= rows.length}
                    aria-label={t('Next page', '下一页')}
                    onClick={() => select(start + pageSize)}
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
            <select
              aria-label={t('Structure candidates', '候选结构')}
              disabled={busy}
              value={selected}
              onChange={(e) => {
                select(+e.target.value)
                setError('')
              }}
            >
              {rows.slice(start, start + pageSize).map((r, i) => (
                <option key={r.id} value={start + i} title={r.id}>
                  {displayFormula(r.formula)} ·{' '}
                  {r.phase?.replaceAll('_', ' ') || (r.group ? 'SG ' + r.group : '—')} · {r.nsites}{' '}
                  {t('sites', '原子')}
                </option>
              ))}
            </select>
          </div>
          <div className="row structure-actions">
            <button className="primary" disabled={busy} onClick={() => transfer(false)}>
              {t('Load structure', '载入结构')}
              <ArrowRight size={14} />
            </button>
            <button className="outline" disabled={busy} onClick={() => transfer(true)}>
              <Download size={15} /> POSCAR
            </button>
          </div>
          <small className="structure-origin">
            <a href={sourceLink(source, row)} target="_blank" rel="noreferrer">
              {row.id}
            </a>{' '}
            · {provenance[source] || 'Alexandria PBE · Schmidt et al.'} ·{' '}
            <a href={licenseURL[source] || referenceLicense} target="_blank" rel="noreferrer">
              {mp ? t('Terms', '条款') : wmd ? 'GPL v2' : 'CC BY 4.0'}
            </a>
            {row.layer && t(' · Slab with vacuum', ' · 保留原始真空层')}
            {wmd && t(' · Fetches the original from GitHub on demand.', ' · 按需从 GitHub 读取原文件。')}
          </small>
        </>
      )}
      {alex && remoteRows && (
        <button
          disabled={busy}
          className="link"
          onClick={() => {
            updateRows(null)
            select(0)
            setError('')
          }}
        >
          {t('Offline references', '离线参考结构')}
        </button>
      )}
    </>
  )
}
