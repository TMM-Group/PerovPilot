import React, { useState } from 'react'
import { Upload, Download, ChartNoAxesCombined, BookOpen, FileUp } from 'lucide-react'
import { JV, Plot } from './visuals.jsx'
import Analyst from './Analyst.jsx'
import Atlas from './Atlas.jsx'
import { usePP, save, curveCSV } from './util.js'
import { baseline } from './pilot.js'
import { parseJV, metrics, analyzeTrace, analysisError } from './analyst.js'

const fmt = (x) => (Number.isFinite(x) ? String(+x.toPrecision(5)) : '—')
const samples = {
  eqe: 'Wavelength (nm),EQE (%)\n300,3\n340,52\n390,77\n440,86\n550,93\n650,91\n710,87\n750,83\n780,70\n810,13\n840,0',
  age: 'Time (h),PCE (%)\n0,22\n100,21.7\n200,21.1\n300,20.8\n400,20.2\n500,19.8\n600,19.4\n700,18.5\n800,18.2\n900,17.8\n1000,17.3',
}
function traceCSV({ kind, analysis: a }) {
  const header =
    kind === 'eqe'
      ? 'Wavelength (nm),EQE (%)'
      : a.field === 'pce'
        ? 'Time (h),PCE (%)'
        : 'Time (h),Retention (%)'
  return [header, ...a.curve.map((p) => p.v + ',' + p.j)].join('\n')
}

export function AnalysisPlot({ s }) {
  const { t } = usePP()
  const { analysis: a, kind } = s
  const eqe = kind === 'eqe'
  const [relative, toggle] = useState(true)
  const axis = eqe
    ? 'EQE (%)'
    : relative
      ? t('Relative PCE (%)', '相对保持率 (%)')
      : a.field === 'pce'
        ? 'PCE (%)'
        : t('Retention (%)', '保持率 (%)')
  const curve = relative && !eqe ? a.curve.map((p) => ({ ...p, j: (100 * p.j) / a.initial })) : a.curve
  const hours = (x, uncertain) =>
    uncertain ? t('Gap · verify', '跨缺口，待核实') : x === null ? t('Not reached', '未达到') : fmt(x) + ' h'
  return (
    <section className="card flow analysis-plot">
      <div className="row">
        <h3>{eqe ? t('External quantum efficiency', '外量子效率') : t('Stability test', '器件寿命测试')}</h3>
        <div className="inline">
          {!eqe && (
            <div className="tabs">
              {[t('Relative', '相对保持率'), t('Input values', '导入值')].map((n, i) => (
                <button key={n} className={relative === !i ? 'selected' : ''} onClick={() => toggle(!i)}>
                  {n}
                </button>
              ))}
            </div>
          )}
          <button
            className="icon"
            onClick={() => save('PerovPilot-' + kind + '.csv', traceCSV(s), 'text/csv;charset=utf-8')}
            aria-label={t('Download data', '下载数据')}
            title={t('Download data', '下载数据')}
          >
            <Download size={18} />
          </button>
        </div>
      </div>
      <div className="stats">
        {eqe ? (
          <>
            <span>
              <b>{t('Peak', '峰值')}</b> {fmt(a.peak.j)}%
            </span>
            <span>
              <b>λ</b> {fmt(a.peak.v)} nm
            </span>
            <span>
              <b>{t('Integrated Jsc', '积分 Jsc')}</b> {a.jsc === null ? '—' : fmt(a.jsc) + ' mA/cm²'}
            </span>
          </>
        ) : (
          <>
            <span>
              <b>{t('Retention', '保持率')}</b> {fmt(a.retention)}%
            </span>
            <span>
              <b>T₉₀</b> {hours(a.t90, a.t90Uncertain)}
            </span>
            <span>
              <b>T₈₀</b> {hours(a.t80, a.t80Uncertain)}
            </span>
          </>
        )}
      </div>
      <Plot
        key={axis}
        fitY={!eqe}
        xLabel={eqe ? t('Wavelength (nm)', '波长 (nm)') : t('Time (h)', '时间 (h)')}
        yLabel={axis}
        series={[{ curve }]}
      />
      <small>
        {eqe
          ? (a.first === null
              ? t('No overlap with the AM1.5G spectrum.', '数据与 AM1.5G 光谱无交集。')
              : t('AM1.5G · Integrated over the measured range only', 'AM1.5G · 仅对实测波段积分')) +
            (a.first === null ? '' : ' · ' + fmt(a.first) + '–' + fmt(a.last) + ' nm')
          : t(
              'Relative to the first sample. T₉₀ and T₈₀ are elapsed times to the first crossing, linearly interpolated.',
              '以首个测量值为基准，用线性插值计算首次降至 90% 和 80% 所需的时间。',
            )}
      </small>
      {a.count > a.curve.length && (
        <small>{t('History contains a sampled preview only.', '历史仅保留抽样预览。')}</small>
      )}
      {eqe && a.peak.j <= 1 && a.scale === 1 && (
        <small role="alert">
          {t(
            'Peak ≤ 1%. For fractional data, choose 0–1 and check the header.',
            '峰值不超过 1%。若数据为小数，请选择 0–1 并核对表头单位。',
          )}
        </small>
      )}
    </section>
  )
}

function ImportSection({ kind }) {
  const { t, notify, record, setAnalysisTab, measured, setMeasured, visit, history } = usePP()
  const [pin, setPin] = useState(measured?.metrics.pin ?? 100)
  const [unit, setUnit] = useState(kind === 'eqe' ? 'eqe' : 'pce')
  const [hours, setHours] = useState(1)
  const [current, setCurrent] = useState(null)
  const [busy, setBusy] = useState(false)
  const jv = kind === 'jv',
    eqe = kind === 'eqe'
  const demo = React.useMemo(
    () => (jv ? baseline : { kind, analysis: analyzeTrace(samples[kind], kind) }),
    [kind, jv],
  )
  const data = jv ? measured : current || history.find((h) => h.kind === kind && h.analysis)
  const s = data || demo
  const name = jv ? 'J–V' : eqe ? 'EQE' : t('Lifetime', '器件寿命')
  async function read(file) {
    if (!file) return
    setBusy(true)
    try {
      if (file.size > 8e6) throw Error(t('Use a file under 8 MB.', '文件不能超过 8 MB。'))
      const text = await file.text()
      if (jv) {
        const curve = parseJV(text)
        setMeasured(
          record({
            title: file.name,
            kind,
            curve,
            metrics: metrics(curve, +pin),
            model: t('Imported J–V · linear interpolation', '导入 J–V · 线性插值'),
            parameters: { pin_mW_cm2: +pin },
          }),
        )
      } else {
        const a = analyzeTrace(text, kind, unit, hours)
        const stride = Math.ceil(a.count / 2500)
        const preview =
          stride === 1 ? a : { ...a, curve: a.curve.filter((p, i) => i % stride === 0 || i === a.count - 1) }
        const { curve, ...parameters } = a
        const description = eqe
          ? t('Peak EQE', 'EQE 峰值') +
            ' ' +
            fmt(a.peak.j) +
            '% · ' +
            fmt(a.peak.v) +
            ' nm · AM1.5G Jsc ' +
            (a.jsc === null ? '—' : fmt(a.jsc) + ' mA/cm²')
          : t('Retention', '保持率') + ' ' + fmt(a.retention) + '% · ' + fmt(a.end - a.start) + ' h'
        const item = record({
          title: name + ' · ' + file.name,
          kind,
          model: name,
          analysis: preview,
          parameters,
          description,
        })
        setCurrent({ ...item, analysis: a })
      }
      notify('')
    } catch (e) {
      notify(analysisError(e.message, t))
    } finally {
      setBusy(false)
    }
  }
  function recalculate() {
    try {
      setMeasured(
        record({
          ...measured,
          metrics: metrics(measured.curve, +pin),
          parameters: { ...measured.parameters, pin_mW_cm2: +pin },
        }),
      )
      notify('')
    } catch (e) {
      notify(analysisError(e.message, t))
    }
  }
  const types = [
    [0, 'J–V'],
    [3, 'EQE'],
    [4, t('Lifetime', '器件寿命')],
  ]
  return (
    <div className="split data-split">
      <section className="card flow data-input">
        <h3>{t('Import measurements', '导入测试数据')}</h3>
        <div className="tabs">
          {types.map(([id, label]) => (
            <button
              key={id}
              disabled={busy}
              aria-pressed={name === label}
              className={name === label ? 'selected' : ''}
              onClick={() => {
                notify('')
                setAnalysisTab(id)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <label
          className="file-box"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (busy) return
            if (e.dataTransfer.files.length !== 1)
              return notify(t('Drop one file at a time.', '每次仅可导入一个文件。'))
            read(e.dataTransfer.files[0])
          }}
        >
          <FileUp size={26} />
          <strong>
            {busy ? t('Reading…', '读取中…') : t('Drop or choose a file', '拖入或选择数据文件')}
          </strong>
          <small>CSV · TSV · TXT　≤ 8 MB</small>
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            aria-label={t('Choose a file', '选择数据文件')}
            disabled={busy}
            onChange={(e) => {
              read(e.target.files[0])
              e.target.value = ''
            }}
          />
        </label>
        {jv ? (
          <label>
            {t('Incident power', '入射功率')} (mW/cm²)
            <input type="number" min="0.01" step="any" value={pin} onChange={(e) => setPin(e.target.value)} />
          </label>
        ) : (
          <div className={eqe ? '' : 'formgrid'}>
            {!eqe && (
              <label>
                {t('Time unit', '时间单位')}
                <select value={hours} onChange={(e) => setHours(+e.target.value)}>
                  {[
                    [1, t('Hours', '小时')],
                    [1 / 60, t('Minutes', '分钟')],
                    [1 / 3600, t('Seconds', '秒')],
                    [24, t('Days', '天')],
                  ].map(([n, label]) => (
                    <option key={n} value={n}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t('Input values', '数据单位')}
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {(eqe ? ['eqe'] : ['pce', 'retention']).flatMap((f) =>
                  ['', '-fraction'].map((u) => (
                    <option key={f + u} value={f + u}>
                      {f === 'retention' ? t('Retention', '保持率') : f.toUpperCase()} {u ? '(0–1)' : '(%)'}
                    </option>
                  )),
                )}
              </select>
            </label>
          </div>
        )}
        <small>
          {jv
            ? t(
                'Two columns, V and mA/cm². Supply one monotonic sweep covering Jsc and Voc.',
                '两列分别为电压 (V) 和电流密度 (mA/cm²)。单向扫描需覆盖短路和开路点。',
              )
            : eqe
              ? t(
                  'Wavelength (nm) and EQE. Explicit header units take priority.',
                  '两列分别为波长 (nm) 和 EQE。优先采用表头标明的单位。',
                )
              : t(
                  'Time and PCE or retention. Explicit header units take priority.',
                  '两列分别为时间和 PCE 或保持率。优先采用表头标明的单位。',
                )}
        </small>
        {jv && measured && (
          <div className="inline">
            <button className="outline" onClick={recalculate}>
              {t('Recalculate', '重新计算')}
            </button>
            <button className="primary" onClick={() => visit('Device')}>
              {t('Fit in Device', '在器件仿真中拟合')}
            </button>
          </div>
        )}
        <div className="row data-links">
          <button
            className="link"
            onClick={() =>
              save(
                'sample-' + kind + '.csv',
                jv ? curveCSV(baseline.curve) : samples[kind],
                'text/csv;charset=utf-8',
              )
            }
          >
            <Download size={15} />
            {t('Sample CSV', '下载示例')}
          </button>
          <button className="link" onClick={() => setAnalysisTab(2)}>
            {t('Literature data', '文献数据')} →
          </button>
        </div>
      </section>
      <section className="card flow data-preview">
        <div className="row data-summary">
          <h3>{data ? s.title : t('Simulated example', '模拟示例') + ' · ' + name}</h3>
          <span className="badge">
            {data ? t('Imported', '已导入') : t('Demo', '示例')} · {jv ? s.curve.length : s.analysis.count}{' '}
            {t('points', '个点')}
          </span>
        </div>
        {jv ? (
          <>
            <JV
              s={{
                ...s,
                metrics: { ...s.metrics, warnings: s.metrics.warnings?.map((w) => analysisError(w, t)) },
              }}
            />
            <small>
              V<sub>mp</sub> {fmt(s.metrics.vmp)} V　J<sub>mp</sub> {fmt(s.metrics.jmp)} mA/cm²　P
              <sub>in</sub> {s.metrics.pin} mW/cm²
            </small>
            {data?.description && <small>{data.description}</small>}
          </>
        ) : (
          <AnalysisPlot s={s} />
        )}
      </section>
    </div>
  )
}

export default function Analysis() {
  const { t, analysisTab, setAnalysisTab, record, setMeasured, notify } = usePP()
  const options = [
    [0, t('Import data', '用户导入'), Upload],
    [2, t('Literature data', '文献数据'), BookOpen],
    [1, t('Machine learning', '机器学习'), ChartNoAxesCombined],
  ]
  const active = [1, 2].includes(analysisTab) ? analysisTab : 0
  const kind = analysisTab === 3 ? 'eqe' : analysisTab === 4 ? 'age' : 'jv'
  return (
    <div className="flow analysis-page">
      <div className="tabs data-tabs">
        {options.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-pressed={active === id}
            className={active === id ? 'selected' : ''}
            onClick={() => {
              if (active !== id) {
                notify('')
                setAnalysisTab(id)
              }
            }}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      {active === 2 ? (
        <Atlas
          onCurve={(c) => {
            setMeasured(record(c))
            setAnalysisTab(0)
          }}
        />
      ) : active === 1 ? (
        <Analyst />
      ) : (
        <ImportSection key={kind} kind={kind} />
      )}
    </div>
  )
}
