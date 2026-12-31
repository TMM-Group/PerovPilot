import React, { useState, useRef, useEffect } from 'react'
import {
  ArrowUpRight,
  Download,
  Layers,
  FlaskConical,
  Activity,
  X,
  FileText,
  ChevronRight,
  Thermometer,
  Timer,
  FlaskRound,
} from 'lucide-react'
import { pdfFile } from './scholar.js'
import { paperResults, shownValue, term, rowLabel, conditionLabel } from './paperSummary.js'
import { evidenceCSV, deviceCSV } from './scholarEvidence.js'
import { DocumentTools } from './ScholarCurve.jsx'
import { save, usePP } from './util.js'
import './scholar.css'

function Citation({ row, paper, close }) {
  const { t } = usePP()
  const ref = useRef(null)
  const canvas = useRef(null)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const file = paper.documents?.find((d) => d.source === row.source)?.[pdfFile]
  useEffect(() => {
    ref.current.showModal()
  }, [])
  useEffect(() => {
    if (!preview) return
    const controller = new AbortController()
    import('./pdfReader.js')
      .then(({ renderPage }) => renderPage(file, row.page, controller.signal))
      .then((image) => canvas.current?.replaceChildren(image))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [preview, file, row])
  return (
    <dialog ref={ref} className="sch-citation" onClose={close} aria-label={t('Source', '原文证据')}>
      <div className="row">
        <b>{row.page ? 'PDF · ' + t('p. ' + row.page, '第 ' + row.page + ' 页') : t('Abstract', '摘要')}</b>
        <button className="icon" aria-label={t('Close', '关闭')} onClick={() => ref.current.close()}>
          <X size={17} />
        </button>
      </div>
      <small>{row.source || paper.source}</small>
      {[...new Set((row.entries || [row]).map((e) => e.snippet))].map((s, i) => (
        <p key={i}>{s}</p>
      ))}
      {file && !preview && (
        <button className="outline" onClick={() => setPreview(true)}>
          <FileText size={15} />
          {t('Show PDF page', '查看 PDF 原页')}
        </button>
      )}
      {preview && <div ref={canvas}>{error || t('Rendering page…', '正在渲染原页…')}</div>}
    </dialog>
  )
}
function Source({ row, inspect }) {
  const { t } = usePP()
  return (
    <button className="link sch-source" title={t('View source', '查看原文')} onClick={() => inspect(row)}>
      {row.page ? t('p. ' + row.page, '第 ' + row.page + ' 页') : t('Abstract', '摘要')}
      <ArrowUpRight size={12} />
    </button>
  )
}
// Diagrams identify the method only. All numerical conditions come from the source row.
function FabricationDiagram({ name }) {
  const { t } = usePP()
  const spin = name === 'Spin coating'
  const heat = ['Annealing', 'Preheating', 'Drying', 'Hot casting'].includes(name)
  return (
    <svg
      className="sch-method"
      viewBox="0 0 100 84"
      role="img"
      aria-label={
        spin
          ? t('Spin coater', '旋涂仪示意图')
          : heat
            ? t('Heating stage', '加热台示意图')
            : t('Beaker', '烧杯示意图')
      }
      fill="none"
      stroke="#36566d"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="50" cy="77" rx={heat || spin ? 42 : 33} ry="3.4" stroke="none" fill="#dfeae9" />
      {spin || heat ? (
        <>
          <rect x="10" y="48" width="80" height="26" rx="4" fill="#e2ecf3" />
          <path d="M11 54h78" stroke="#a9c1d1" />
          <rect x="18" y="59" width="24" height="9" rx="1.5" fill="#315368" />
          <path d="M22 63.5h2m4 0h3m4 0h3" stroke="#8ff2d7" />
          <circle cx="68" cy="63" r="3" fill="#71d0bd" />
          <circle cx="80" cy="63" r="3" fill="#f8bb69" />
          {spin ? (
            <>
              <path d="M10 48 16 29h68l6 19Z" fill="#c2d7e3" />
              <ellipse cx="50" cy="37" rx="30" ry="8" fill="#516e86" />
              <ellipse cx="50" cy="36" rx="20" ry="5" fill="#fff" />
              <path d="m35 36 6-5h24l-6 5Z" fill="#c4aeeb" stroke="#725b9a" />
              <path d="M59 4h9L54 19l-5 2 2-5Z" fill="#ecf7fb" />
              <path d="M49 24q-5 6 0 6t0-6Z" stroke="#168b7c" fill="#84e3cc" />
              <path
                d="M24 26c-4-4 4-8 17-9m-5-3 5 3-5 4m27-3c11 2 17 5 12 9m-4-4 4 4 5-4"
                stroke="#078674"
                strokeWidth="2.2"
              />
            </>
          ) : (
            <>
              <rect x="14" y="39" width="72" height="10" rx="2" fill="#f9d39f" />
              <path d="M25 38v-5h50v5Z" fill="#c4aeeb" stroke="#725b9a" />
              {[35, 50, 65].map((x) => (
                <path
                  key={x}
                  transform={'translate(' + x + ' 0)'}
                  d="M0 26c6-7-6-9 0-17"
                  stroke="#db8132"
                  strokeWidth="2.7"
                />
              ))}
            </>
          )}
        </>
      ) : (
        <>
          <path d="M18 17h58l-4 6v45q0 6-6 6H32q-6 0-6-6V26Z" fill="#eef9fa" />
          <path d="M29 41c14-7 27 7 40 0v26q0 4-4 4H33q-4 0-4-4Z" stroke="none" fill="#7ed5c6" />
          <path d="M29 41c14-7 27 7 40 0" stroke="#168b7c" />
          <path d="M26 23h46M29 31h10m-10 8h6m-6 8h10m-10 8h6m-6 8h10" />
          <path d="m67 5 4 1-19 56-4-1Z" fill="#fff" />
          <path d="M32 71h35" stroke="#38ac9b" />
          <path d="M45 49h.3m15 9h.3m-14 8h.3" stroke="#efffff" strokeWidth="4" />
        </>
      )}
    </svg>
  )
}

function Conditions({ rows, inspect, process }) {
  const { t, lang } = usePP()
  const [more, show] = useState(false)
  const ordered = process ? [...rows].sort((a, b) => a.page - b.page) : rows
  return (
    <section className={process ? 'sch-conditions sch-process' : 'sch-conditions'}>
      <h5>
        {process ? <FlaskConical size={15} /> : <Activity size={15} />}
        {process ? t('Fabrication', '制备工艺') : t('Testing & stability', '测试与稳定性')}
      </h5>
      {process && rows.length > 0 && <small>{t('In source page order', '按原文页码排列')}</small>}
      {ordered.slice(0, more ? ordered.length : 3).map((row, i) => {
        const name = row.operation || row.field
        const retention = row.entries.find((e) => e.field === 'Retention' && e.unit === '%')
        const illustrated =
          process &&
          [
            'Formulation',
            'Solution',
            'Spin coating',
            'Annealing',
            'Preheating',
            'Drying',
            'Hot casting',
          ].includes(name)
        const Icon = /Anneal|Heat|Thermal|Temperature/i.test(name)
          ? Thermometer
          : process
            ? FlaskRound
            : Timer
        return (
          <div className={'sch-stage' + (process ? ' sch-step' : '')} key={i}>
            {illustrated ? (
              <FabricationDiagram name={name} />
            ) : (
              <span className="sch-op">
                <Icon size={15} />
              </span>
            )}
            <div>
              <div className="sch-stage-head">
                <b>{[term(name, lang), row.sample].filter(Boolean).join(' · ')}</b>
                <Source row={row} inspect={inspect} />
              </div>
              <div className="sch-stage-value">
                {conditionLabel(row, lang) || t('No numerical conditions extracted', '未提取到具体参数')}
              </div>
              {retention && retention.value >= 0 && retention.value <= 100 && (
                <div aria-hidden="true" className="sch-retain">
                  <span style={{ width: retention.value + '%' }} />
                </div>
              )}
            </div>
          </div>
        )
      })}
      {!rows.length && (
        <small>
          {process
            ? t('No clear preparation steps found.', '未识别到明确的制备步骤。')
            : t('No test conditions identified.', '未识别到明确的测试条件。')}
        </small>
      )}
      {rows.length > 3 && (
        <button className="link" onClick={() => show(!more)}>
          {more ? t('Collapse', '收起') : t('Show all', '全部') + ' (' + rows.length + ')'}
        </button>
      )}
    </section>
  )
}

function Results({ paper }) {
  const { t, lang } = usePP()
  const [source, inspect] = useState(null)
  const [more, show] = useState(false)
  const { rows, stacks, architectures, tests, process, properties } = React.useMemo(
    () => paperResults(paper),
    [paper],
  )
  function download(name, data) {
    save('Scholar-' + name + '.csv', '\uFEFF' + data, 'text/csv;charset=utf-8')
  }
  return (
    <div className="sch-results">
      <div className="row sch-title">
        <h5>{t('Device performance', '器件性能')}</h5>
        {!!rows.length && (
          <button className="link" onClick={() => download('devices', deviceCSV(paper, rows))}>
            <Download size={14} />
            {t('Devices CSV', '器件 CSV')}
          </button>
        )}
      </div>
      {rows.length ? (
        <div className="sch-data">
          <table aria-label={t('Device performance', '器件性能')}>
            <thead>
              <tr>
                <th>{t('Sample / condition', '样品 / 条件')}</th>
                <th>PCE (%)</th>
                <th>
                  V<sub>oc</sub> (V)
                </th>
                <th>
                  J<sub>sc</sub> (mA/cm²)
                </th>
                <th>FF (%)</th>
                <th>{t('Source', '原文')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, more ? rows.length : 6).map((row, i) => (
                <tr key={i}>
                  <td>{rowLabel(row, lang)}</td>
                  {['PCE', 'Voc', 'Jsc', 'FF'].map((k, n) => (
                    <td
                      key={k}
                      data-heading={['PCE (%)', 'Voc (V)', 'Jsc (mA/cm²)', 'FF (%)'][n]}
                      className={row.metrics[k] ? '' : 'sch-missing'}
                    >
                      {shownValue(row.metrics[k], false)}
                    </td>
                  ))}
                  <td>
                    <Source row={row} inspect={inspect} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <small>
          {t(
            'No explicit performance values identified in the text.',
            '未在文本中识别到明确的器件性能数值。',
          )}
        </small>
      )}
      {rows.length > 6 && (
        <button className="link" onClick={() => show(!more)}>
          {more ? t('Collapse', '收起') : t('Show all samples', '查看全部样品') + ' (' + rows.length + ')'}
        </button>
      )}
      {!!rows.length && (
        <small className="sch-note">
          {t(
            'Check each row against its source. A dash means the value was not identified for this row.',
            '按原文表行或同句归组，点击页码核对。「—」表示该组未识别到此数值。',
          )}
        </small>
      )}
      {(paper.documents?.length > 0 ||
        stacks.length > 0 ||
        architectures.length > 0 ||
        tests.length > 0 ||
        process.length > 0) && (
        <div className="sch-groups">
          <section className="sch-conditions">
            <h5>
              <Layers size={15} />
              {t('Device stack', '器件结构')}
              {architectures.map((e, i) => (
                <button key={i} className="link" onClick={() => inspect(e)}>
                  {e.value}
                </button>
              ))}
            </h5>
            {stacks.length ? (
              <>
                <div className="sch-schematic">
                  {stacks[0].layers.map((layer, i) => {
                    const name =
                      lang === 'zh'
                        ? { glass: '玻璃', perovskite: '钙钛矿', substrate: '衬底' }[layer.toLowerCase()] ||
                          layer
                        : layer
                    return (
                      <button
                        key={i}
                        className={
                          'sch-band' + (/perovskite|钙钛矿|Pb[IB]/i.test(layer) ? ' sch-absorber' : '')
                        }
                        onClick={() => inspect(stacks[0])}
                        title={layer}
                      >
                        {name}
                      </button>
                    )
                  })}
                </div>
                <div className="row">
                  <small>{t('First layer at the bottom · not to scale', '首层在下，厚度仅示意')}</small>
                  <Source row={stacks[0]} inspect={inspect} />
                </div>
              </>
            ) : (
              <small>{t('No explicit layer sequence found.', '未识别到明确的器件层序。')}</small>
            )}
          </section>
          <Conditions rows={process} process inspect={inspect} />
          <Conditions rows={tests} inspect={inspect} />
        </div>
      )}
      {(properties.length > 0 || stacks.length > 1) && (
        <details className="sch-extra">
          <summary>{t('Additional structures & parameters', '更多结构与参数')}</summary>
          {[...stacks.slice(1), ...properties].map((r, i) => (
            <div className="sch-line" key={i}>
              <span>
                {r.field === 'Stack' ? '' : term(r.field, lang) + ' '}
                {shownValue(r)}
              </span>
              <Source row={r} inspect={inspect} />
            </div>
          ))}
        </details>
      )}
      {!!paper.evidence?.length && (
        <details className="sch-extra">
          <summary>{t('Export supporting evidence', '导出原文证据')}</summary>
          <div className="inline">
            {[
              ['all', 'All', '全部'],
              ['device', 'Device', '器件'],
              ['stack', 'Stack', '层序'],
              ['process', 'Fabrication', '制备'],
              ['test', 'Testing', '测试'],
            ].map(([key, en, zh]) => {
              const hits = paper.evidence.filter((e) => key === 'all' || (e.category || 'device') === key)
              return (
                !!hits.length && (
                  <button
                    key={key}
                    className="link"
                    onClick={() => download('evidence-' + key, evidenceCSV(paper, hits))}
                  >
                    <Download size={14} />
                    {t(en, zh)} CSV
                  </button>
                )
              )
            })}
          </div>
        </details>
      )}
      {source && <Citation row={source} paper={paper} close={() => inspect(null)} />}
    </div>
  )
}

function Publication({ paper: p }) {
  const { t } = usePP()
  const [tools, setTools] = useState(null)
  const [authors, expand] = useState(false)
  return (
    <article className="sch-publication">
      <div className="row sch-meta">
        <span>
          {[p.journal, p.year, p.documents?.[0]?.pdf ? p.documents[0].pages + t(' pages', ' 页') : p.source]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {p.doi && (
          <a href={'https://doi.org/' + encodeURI(p.doi)} target="_blank" rel="noreferrer">
            {p.doi}
            <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      <h4>{p.title || p.doi}</h4>
      {p.zh && p.zh !== p.title && <p>{p.zh}</p>}
      {!!p.authors?.length && (
        <div className="sch-authors">
          {p.authors.slice(0, authors ? p.authors.length : 4).join(', ')}
          {p.authors.length > 4 && (
            <button className="link" onClick={() => expand(!authors)}>
              {authors ? t('Less', '收起') : '+' + (p.authors.length - 4)}
            </button>
          )}
        </div>
      )}
      {!!p.locations?.length && (
        <small>
          {t('ShanHai', '山海')} ·{' '}
          {p.locations
            .map((h) => (h.si ? t('SI ', '补充材料 ') : '') + t('p. ' + h.page, '第 ' + h.page + ' 页'))
            .join(' · ')}
        </small>
      )}
      {p.documents?.some((doc) => doc.pdf || doc.tables.length > 0) && (
        <div className="sch-modes">
          <button aria-pressed={!tools} onClick={() => tools && setTools(false)}>
            {t('Results', '解析结果')}
          </button>
          <button aria-pressed={!!tools} onClick={() => setTools(true)}>
            {t('Digitize J–V / I–V', '提取 J–V / I–V 曲线')}
          </button>
        </div>
      )}
      {!tools && (!!p.evidence?.length || !!p.documents?.length) && <Results paper={p} />}
      <div hidden={!tools}>
        {tools !== null &&
          p.documents?.map((doc, i) => (
            <DocumentTools
              doc={doc}
              paper={p}
              key={doc.source}
              initial={i === 0}
              single={p.documents.length === 1}
            />
          ))}
      </div>
      {p.abstract && (
        <details className="sch-extra">
          <summary>{t('Abstract', '摘要')}</summary>
          <p>{p.abstract}</p>
        </details>
      )}
    </article>
  )
}

export function Papers({ items }) {
  const { t } = usePP()
  const [show, setShow] = useState(8)
  const [selected, select] = useState(null)
  const paper = items.includes(selected) ? selected : items[0]
  const top = useRef(null)
  return (
    <div className="sch-papers" ref={top}>
      {paper && <Publication key={[paper.doi, paper.title, paper.source].join('|')} paper={paper} />}
      {items.length > 1 && (
        <div className="sch-list">
          {items
            .filter((p) => p !== paper)
            .slice(0, show)
            .map((p, i) => (
              <button
                key={i}
                className="plain"
                onClick={() => {
                  select(p)
                  top.current.scrollIntoView({ block: 'start' })
                }}
              >
                <span>
                  <small>{[p.year, p.journal, p.authors?.[0]].filter(Boolean).join(' · ') || p.source}</small>
                  {p.title || p.doi}
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          {items.length > show + 1 && (
            <button className="link" onClick={() => setShow((n) => n + 8)}>
              {t('Load more', '显示更多')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
