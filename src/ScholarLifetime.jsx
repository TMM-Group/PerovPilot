import React from 'react'
import { ChartSpline, Download } from 'lucide-react'
import { save, usePP } from './util.js'
import { Plot } from './visuals.jsx'
import { analysisError } from './analyst.js'
import { methodLabel } from './scholarMethod.js'
import { lifetimeCSV, lifetimeStudy, lifetimeUnits } from './scholarLifetime.js'

const fmt = (v) => +v.toPrecision(4)
export function LifetimeReview({ paper, doc, scan, verify }) {
  const { t, record, setAnalysisTab, visit } = usePP()
  let item, error
  try {
    item = lifetimeStudy(paper, doc, scan)
    item.title = [
      doc.source,
      t('p. ', '第 ') + scan.page + t('', ' 页'),
      t('Lifetime', '寿命曲线'),
      scan.traceIndex,
    ]
      .filter(Boolean)
      .join(' · ')
    item.description =
      t('Retention', '保持率') +
      ' ' +
      fmt(item.analysis.retention) +
      '% · ' +
      fmt(item.analysis.end - item.analysis.start) +
      ' h'
  } catch (e) {
    error = analysisError(e.message, t)
  }
  const a = item?.analysis
  function send() {
    record(item)
    setAnalysisTab(4)
    visit('Analyst')
  }
  function download() {
    const source = item || { candidate: true, source: doc.source, doi: paper.doi, scan, error }
    save('Scholar-lifetime.json', JSON.stringify(source, null, 2), 'application/json')
  }
  const crossing = (n) =>
    a['t' + n + 'Uncertain']
      ? t('Gap', '跨缺口')
      : a['t' + n] === null
        ? t('Not reached', '未达到')
        : fmt(a['t' + n]) + ' h'
  return (
    <>
      {a && (
        <section className="sch-replot">
          <div className="row">
            <b>{t('PCE over time', '寿命曲线')}</b>
            <small>
              {fmt(a.start)} – {fmt(a.end)} h
            </small>
          </div>
          <Plot
            fitY
            series={[{ curve: a.curve }]}
            xLabel={t('Time (h)', '时间 (h)')}
            yLabel={a.field === 'pce' ? 'PCE (%)' : t('Retention (%)', '保持率 (%)')}
          />
        </section>
      )}
      <section className="flow scholar-review">
        <div className="flow sch-analysis">
          <div className="row sch-readout">
            <b>{t('Lifetime analysis', '寿命分析')}</b>
            <small>
              {methodLabel(scan.method, t)} · {scan.points.length} {t('points', '个点')} · {scan.xUnit} /{' '}
              {t(...lifetimeUnits[scan.yUnit])}
            </small>
          </div>
          {a && (
            <>
              <div className="sch-metrics sch-lifetime">
                {[
                  [t('Duration', '时长'), fmt(a.end - a.start) + ' h'],
                  [t('Relative retention', '相对保持率'), fmt(a.retention) + '%'],
                  [
                    a.field === 'pce' ? t('Initial PCE', '初始 PCE') : t('First reading', '首点读数'),
                    fmt(a.initial) + '%',
                  ],
                  [
                    a.field === 'pce' ? t('Final PCE', '末点 PCE') : t('Last reading', '末点读数'),
                    fmt(a.final) + '%',
                  ],
                  ['T₉₀', crossing(90)],
                  ['T₈₀', crossing(80)],
                ].map(([name, val]) => (
                  <span key={name}>
                    <span>{name}</span>
                    <strong>{val}</strong>
                  </span>
                ))}
              </div>
              <small>
                {t(
                  'Relative to the first point. First downward crossing, no extrapolation.',
                  '以首点为基准，线性插值取首次降至阈值的时间，不做外推。',
                )}
              </small>
              {!!a.gaps.length && (
                <small role="status" className="sch-issue">
                  {a.gaps.length}{' '}
                  {t(
                    'gaps or sharp changes. Crossings in these intervals are uncertain.',
                    '处缺口或突变。跨缺口的阈值时间无法确定，请核实原图。',
                  )}
                </small>
              )}
              {((scan.yUnit.endsWith('fraction') && a.peak.j > 200) ||
                (scan.yUnit === 'retention' && a.peak.j < 2)) && (
                <small className="sch-issue">
                  {t(
                    'Check the scale. Is retention shown as a fraction or a percentage?',
                    '请确认原文保持率使用小数还是百分比。',
                  )}
                </small>
              )}
            </>
          )}
          {error && (
            <small role="status" className="sch-issue">
              {error}
            </small>
          )}
          {verify && (
            <label className="inline">
              <input type="checkbox" checked={scan.confirmed} onChange={(e) => verify(e.target.checked)} />
              {t('Checked against the source (optional)', '已对照原图核实（可选）')}
            </label>
          )}
        </div>
        <div className="flow sch-export">
          <div className="sch-actions">
            <button disabled={!a} className="primary" onClick={send}>
              <ChartSpline size={15} />
              {t('Open in Analyst', '送至数据分析')}
            </button>
            <button
              disabled={!a}
              onClick={() => save('Scholar-lifetime.csv', lifetimeCSV(a), 'text/csv;charset=utf-8')}
            >
              <Download size={14} />
              {t('Lifetime CSV', '寿命 CSV')}
            </button>
            <button onClick={download}>
              <Download size={14} />
              {t('Source + data', '来源与数据')} JSON
            </button>
          </div>
          <small className="sch-reminder">
            {t(
              'Verify time units, PCE scale and any gaps. CSV uses hours and %. JSON keeps original samples and calibration.',
              '请核对时间、PCE 标度及断点。CSV 统一为小时和百分比，JSON 保留原始点与标定。',
            )}
          </small>
        </div>
      </section>
    </>
  )
}
