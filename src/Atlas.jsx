import React, { useState, useEffect, useMemo } from 'react'
import { ArrowUpRight, RefreshCw, Search, BookOpen, ChartLine } from 'lucide-react'
import { usePP } from './util.js'
import {
  atlasURL,
  cachedAtlas,
  syncAtlas,
  filterAtlas,
  atlasTraining,
  eligible,
  paperMatches,
  cambridge,
} from './atlas.js'
import './data.css'
import AtlasCurves from './AtlasCurves.jsx'

export default function Atlas({ onCurve }) {
  const { t, setMlFile, setAnalysisTab, papers, setQuery, visit, notify } = usePP()
  const [data, setData] = useState(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('')
  const [q, setQ] = useState(''),
    [arch, setArch] = useState(''),
    [dataset, setDataset] = useState(''),
    [expanded, setExpanded] = useState(''),
    [linked, setLinked] = useState(false),
    [page, setPage] = useState(0)
  const [curves, setCurves] = useState([]),
    [loading, setLoading] = useState(false)
  async function refresh() {
    setBusy(true)
    setError('')
    try {
      setData(await syncAtlas())
      setPage(0)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let active = true
    cachedAtlas().then((value) => {
      if (!active) return
      if (value) {
        setData(value)
        refresh()
      } else setBusy(false)
    })
    return () => {
      active = false
    }
  }, [])
  const source = useMemo(
    () => (linked ? paperMatches(data?.rows || [], papers) : data?.rows || []),
    [data, linked, papers],
  )
  const query = React.useDeferredValue(q)
  const datasets = useMemo(() => [...new Set(data?.rows.map((r) => r.dataset).filter(Boolean))], [data])
  const filtered = useMemo(
    () => (dataset ? source.filter((r) => r.dataset === dataset) : source),
    [source, dataset],
  )
  const rows = useMemo(() => filterAtlas(filtered, query, arch), [filtered, query, arch])
  const available = useMemo(() => rows.filter(eligible), [rows])
  function train() {
    try {
      const file = atlasTraining(available)
      setMlFile({ ...file, manifest: data.manifest.sha256, query, arch, linked, dataset })
      setAnalysisTab(1)
    } catch (e) {
      notify(e.message)
    }
  }
  async function getCurves() {
    setLoading(true)
    try {
      setCurves(await cambridge())
    } catch (e) {
      notify(e.message)
    } finally {
      setLoading(false)
    }
  }
  const size = 10
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1))
  return (
    <div className="flow">
      <section className="card flow">
        <div className="row">
          <div className="inline">
            <h3>Perovskite Atlas</h3>
            {data && (
              <span className="badge">
                {data.manifest.accessed} · {data.rows.length.toLocaleString()}
              </span>
            )}
          </div>
          <button className={data ? 'outline' : 'primary'} disabled={busy} onClick={refresh}>
            <RefreshCw size={16} />
            {busy
              ? t('Checking…', '检查中…')
              : data
                ? t('Check for updates', '检查更新')
                : t('Sync devices', '同步器件')}
          </button>
        </div>
        {!data && (
          <p>
            {t(
              'Sync the public device table to this browser. Returning to this tab checks the Atlas manifest for updates. Search terms and your files stay local.',
              '将公开器件表同步至浏览器。同步后，每次打开此页会检查 Atlas 更新。检索词和本地文件保留在本机。',
            )}
          </p>
        )}
        <div className="inline">
          <a href={atlasURL + '#download'} rel="noreferrer" target="_blank">
            PDP · NOMAD · PERLA <ArrowUpRight size={14} />
          </a>
          <small>
            {t(
              'Cite original sources. Each dataset retains its own terms.',
              '请引用原始数据集并遵守各自使用条款。',
            )}
          </small>
        </div>
        {error && (
          <small role="alert">
            {t('Sync failed. ', '同步失败。')}
            {error} {data && t('Using cached records.', '沿用本地缓存。')}
          </small>
        )}
        {data && (
          <>
            {data.added !== undefined && (
              <small role="status">
                {t('Added', '新增')} {data.added} · {t('Changed', '更新')} {data.updated} ·{' '}
                {t('Removed', '移除')} {data.removed}
                {data.temporary &&
                  t(' · Session only. Browser cache unavailable.', ' · 浏览器未允许持久化，仅限本次会话。')}
              </small>
            )}
            <div className="atlas-filter atlas-dataset-filter">
              <div className="search">
                <Search size={17} />
                <input
                  aria-label={t('Search Atlas', '检索 Atlas')}
                  value={q}
                  placeholder={t('Composition, layer, author, DOI, ID…', '组分、传输层、作者、DOI、编号…')}
                  onChange={(e) => {
                    setQ(e.target.value)
                    setPage(0)
                  }}
                />
              </div>
              <select
                aria-label={t('Device dataset', '器件数据集')}
                value={dataset}
                onChange={(e) => {
                  setDataset(e.target.value)
                  setPage(0)
                }}
              >
                <option value="">{t('All datasets', '全部数据集')}</option>
                {datasets.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <select
                aria-label={t('Architecture', '器件结构')}
                value={arch}
                onChange={(e) => {
                  setArch(e.target.value)
                  setPage(0)
                }}
              >
                <option value="">{t('All architectures', '全部结构')}</option>
                <option>n-i-p</option>
                <option>p-i-n</option>
              </select>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={linked}
                  onChange={(e) => {
                    setLinked(e.target.checked)
                    setPage(0)
                  }}
                />
                {t('DOIs in Scholar', '文献库中已有 DOI')}
              </label>
            </div>
            <div className="row">
              <b>
                {rows.length.toLocaleString()} {t('matches', '条匹配记录')}
              </b>
              <button className="primary" disabled={available.length < 4 || q !== query} onClick={train}>
                <ChartLine size={16} />
                {t('Use for PCE training', '用于 PCE 训练')} · {available.length.toLocaleString()}
              </button>
            </div>
            <small>
              {t(
                'Training uses single cells at AM 1.5, 100 mW/cm² with PCE, DOI, composition, both transport layers and a known p–i–n or n–i–p stack. DOI links identify publications only.',
                '训练仅使用 AM 1.5、100 mW/cm² 下，含 PCE、DOI、组分、双侧传输层且结构为 p–i–n 或 n–i–p 的单电池。DOI 仅表示同一论文。',
              )}
            </small>
            {rows.length > 0 && (
              <>
                <div className="tablewrap">
                  <table className="atlas-table">
                    <thead>
                      <tr>
                        <th>ID · {t('Details', '详情')}</th>
                        <th>{t('Absorber', '吸收层')}</th>
                        <th>{t('Stack', '结构')}</th>
                        <th>PCE (%)</th>
                        <th>Voc (V)</th>
                        <th>{t('Paper', '论文')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(current * size, (current + 1) * size).map((r) => (
                        <React.Fragment key={r.id}>
                          <tr>
                            <td>
                              <button
                                type="button"
                                className="link"
                                aria-expanded={expanded === r.id}
                                onClick={() => setExpanded(expanded === r.id ? '' : r.id)}
                              >
                                {expanded === r.id ? '▾' : '▸'} {r.id}
                              </button>
                            </td>
                            <td>{r.composition || '—'}</td>
                            <td title={[r.etl, r.htl].join(' / ')}>{r.architecture}</td>
                            <td>{r.pce ?? '—'}</td>
                            <td>{r.voc ?? '—'}</td>
                            <td>
                              {r.doi ? (
                                <button
                                  className="link"
                                  title={r.doi}
                                  onClick={() => {
                                    setQuery(r.doi)
                                    visit('Scholar')
                                  }}
                                >
                                  <BookOpen size={14} />
                                  {r.year || 'DOI'}
                                </button>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                          {expanded === r.id && (
                            <tr className="atlas-expanded">
                              <td colSpan={6}>
                                <div className="atlas-device-detail">
                                  <b>
                                    {r.dataset} · {r.id}
                                  </b>
                                  <span>
                                    {t('Stack', '层序')} · {r.stack || '—'}
                                  </span>
                                  <div className="inline">
                                    <span>ETL · {r.etl || '—'}</span>
                                    <span>HTL · {r.htl || '—'}</span>
                                    <span>
                                      {t('Additives', '添加剂')} · {r.additives || '—'}
                                    </span>
                                  </div>
                                  <div className="inline">
                                    <span>Jsc {r.jsc ?? '—'} mA/cm²</span>
                                    <span>FF {r.ff ?? '—'}%</span>
                                    <span>Eg {r.gap ?? '—'} eV</span>
                                    <span>
                                      {t('Area', '面积')} {r.area ?? '—'} cm²
                                    </span>
                                  </div>
                                  <div className="inline">
                                    <span>T80 {r.t80 ?? '—'} h</span>
                                    <span>
                                      {t('Duration', '测试时长')} {r.duration ?? '—'} h
                                    </span>
                                    <span>
                                      {t('Protocol', '测试方案')} · {r.protocol || '—'}
                                    </span>
                                  </div>
                                  <small>
                                    {[r.author, r.journal, r.year, r.doi, r.license]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </small>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="row">
                  <button className="outline" disabled={!current} onClick={() => setPage(current - 1)}>
                    {t('Previous', '上一页')}
                  </button>
                  <small>
                    {current + 1} / {Math.ceil(rows.length / size)}
                  </small>
                  <button
                    className="outline"
                    disabled={(current + 1) * size >= rows.length}
                    onClick={() => setPage(current + 1)}
                  >
                    {t('Next', '下一页')}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>
      <section className="card flow">
        <div className="row">
          <h3>{t('Cambridge experimental J–V', '剑桥实验 J–V 曲线')}</h3>
          {!curves.length && (
            <button className="outline" disabled={loading} onClick={getCurves}>
              {loading ? t('Loading…', '加载中…') : t('Get curves', '获取曲线')}
            </button>
          )}
        </div>
        <small>
          D. Kim et al. (2025) ·{' '}
          <a href="https://doi.org/10.17863/CAM.120938" target="_blank" rel="noreferrer">
            Apollo
          </a>{' '}
          via Atlas ·{' '}
          <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC 4.0
          </a>{' '}
          ·{' '}
          {t(
            'Noncommercial only. Current sign normalized for analysis.',
            '仅限非商业用途。分析时已调整电流符号。',
          )}
        </small>
        {curves.length > 0 && (
          <div className="inline">
            {curves.map((c) => (
              <button key={c.parameters.id} className="outline" onClick={() => onCurve(c)}>
                {c.title.split(' · ')[1]} · {c.metrics.pce.toFixed(2)}% <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}
      </section>
      <AtlasCurves />
    </div>
  )
}
