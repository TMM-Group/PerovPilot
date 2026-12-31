import React, { useState } from 'react'
import { Download } from 'lucide-react'
import { Plot } from './visuals.jsx'
import { usePP, save } from './util.js'
import {
  atlasSources,
  loadAtlasSeries,
  loadAgingSample,
  seriesPoints,
  atlasSeriesCSV,
} from './atlasCurves.js'
import './atlasCurves.css'

export default function AtlasCurves() {
  const { t } = usePP()
  const [kind, setKind] = useState('eqe'),
    [dataset, setDataset] = useState(null),
    [choice, setChoice] = useState(0)
  const [field, setField] = useState('eqe'),
    [ageId, setAgeId] = useState('0')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const source = atlasSources[kind]
  const axisName = (key) => (key === 'retention' ? t('Retention (%)', '保持率 (%)') : source.axes[key])
  const item = dataset?.items[choice]
  const index = dataset?.index
  async function load() {
    setBusy(true)
    setError('')
    try {
      const result = index ? await loadAgingSample(index, Number(ageId)) : await loadAtlasSeries(kind)
      setDataset(result)
      setChoice(0)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const cam = kind === 'eqe' || kind === 'jv'
  return (
    <section className="card flow atlas-curves">
      <h3>{t('Experimental curves and ageing', '实验曲线与老化')}</h3>
      <div className="row">
        <label>
          {t('Curve collection', '曲线数据集')}
          <select
            value={kind}
            disabled={busy}
            onChange={(e) => {
              const next = e.target.value
              setDataset(null)
              setKind(next)
              setField(Object.keys(atlasSources[next].axes)[0])
              setAgeId('0')
              setError('')
            }}
          >
            <option value="eqe">{t('Cambridge · EQE', '剑桥 · 外量子效率 EQE')}</option>
            <option value="jv">{t('Cambridge · raw J–V', '剑桥 · 原始 J–V')}</option>
            <option value="perla">{t('PERLA · stability', 'PERLA · 稳定性')}</option>
            <option value="age">{t('Hartono · ageing', 'Hartono · 老化')}</option>
          </select>
        </label>
        {!dataset && (
          <button className="outline" disabled={busy} onClick={load}>
            {busy ? t('Loading…', '加载中…') : t('Load series', '加载序列')}
          </button>
        )}
      </div>
      <small>
        {source.credit} ·{' '}
        <a href={'https://doi.org/' + source.doi} target="_blank" rel="noreferrer">
          {source.doi}
        </a>{' '}
        ·{' '}
        {kind === 'perla' ? (
          <a
            href="https://github.com/TMM-Group/Perovskite-Atlas/blob/main/public/notices.txt"
            target="_blank"
            rel="noreferrer"
          >
            {t('Source terms', '来源条款')}
          </a>
        ) : (
          <a
            href={'https://creativecommons.org/licenses/' + (cam ? 'by-nc' : 'by') + '/4.0/'}
            target="_blank"
            rel="noreferrer"
          >
            {source.license}
          </a>
        )}
        {cam && t(' · Noncommercial only.', ' · 仅限非商业用途。')}
        {kind === 'jv' &&
          t(
            ' Raw current polarity. Use the Cambridge analysis section for sign-normalized fitting.',
            ' 保留原始电流符号。拟合请使用剑桥实验 J–V 分区的极性归一化数据。',
          )}
        {kind === 'age' &&
          t(
            ' One point every 10 minutes. Retention is relative to the first PCE sample.',
            ' 每 10 分钟一个样点，保持率以首次 PCE 为基准。',
          )}
      </small>
      {error && (
        <small role="alert">
          {t('Curve request failed. ', '曲线请求失败。')}
          {error}
        </small>
      )}
      {item && (
        <>
          <div className="row">
            {index ? (
              <form
                className="inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  load()
                }}
              >
                <label>
                  {t('Sample ID', '样品 ID')} · 0–{index.count - 1}
                  <input
                    value={ageId}
                    disabled={busy}
                    onChange={(e) => setAgeId(e.target.value)}
                    type="number"
                    min="0"
                    max={index.count - 1}
                    step="1"
                    required
                  />
                </label>
                <button disabled={busy}>{busy ? t('Loading…', '加载中…') : t('Show', '查看')}</button>
              </form>
            ) : (
              <label>
                {t('Sample', '样品')} · {dataset.items.length}
                <select value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
                  {dataset.items.map((c, i) => (
                    <option key={c.id} value={i}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {Object.keys(source.axes).length > 1 && (
              <label>
                {t('Metric', '指标')}
                <select value={field} onChange={(e) => setField(e.target.value)}>
                  {Object.keys(source.axes).map((key) => (
                    <option key={key} value={key}>
                      {axisName(key)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="row">
            <b>
              {item.label} · {item.x.length} {t('samples', '个数据点')}
            </b>
            <button
              className="outline"
              onClick={() =>
                save(
                  'Atlas-' + kind + '-' + (index ? item.id : choice) + '-' + field + '.csv',
                  atlasSeriesCSV(kind, item, field),
                  'text/csv;charset=utf-8',
                )
              }
            >
              <Download size={16} /> CSV
            </button>
          </div>
          <Plot
            key={item.id + field}
            xLabel={kind === 'perla' ? t('Day', '天') : source.x}
            yLabel={axisName(field)}
            series={[{ curve: seriesPoints(item, field) }]}
          />
          {index && (
            <small>
              {t('Initial PCE', '初始 PCE')} {item.pce[0].toFixed(3)}% · {t('Last PCE', '末次 PCE')}{' '}
              {item.pce.at(-1).toFixed(3)}% · {t('Retention', '保持率')} {item.retention.at(-1).toFixed(2)}%
            </small>
          )}
        </>
      )}
    </section>
  )
}
