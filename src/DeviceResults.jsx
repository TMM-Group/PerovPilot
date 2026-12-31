import React, { useState } from 'react'
import { DeviceCurves, OpticalBalance, Profile } from './DeviceCurves.jsx'
import { DeviceExtras } from './DeviceExtras.jsx'
import { displayTitle } from './dialogs.js'
import { JV } from './visuals.jsx'
import { usePP } from './util.js'

export function DeviceDetails({ s, standalone = false }) {
  // A new result may have an entirely different set of plots.
  return <ResultPane key={[s.kind, s.time, s.connection].join('-')} s={s} standalone={standalone} />
}

function ResultPane({ s, standalone }) {
  const { t } = usePP()
  const [view, setView] = useState(s.kind === 'jvfit' ? 'fit' : 'j')
  const hasArea = Boolean(s.parameters?.area_cm2 && (s.subcells || s.layers))
  const options = [['j', 'J–V']]
  if (hasArea) options.push(['i', 'I–V'], ['p', 'P–V'])
  if (s.kind === 'jvfit') options.push(['fit', t('Fit', '拟合')], ['residuals', t('Residuals', '残差')])
  if (s.series) options.push(['sweep', t('Thickness comparison', '厚度对比')])
  if (s.reverse) options.push(['loop', t('Hysteresis', '迟滞')])
  if (s.profile || s.subcells) options.push(['profile', t('Profiles', '空间分布')])
  if (s.optics) options.push(['optics', t('Optics', '光功率')])
  if (standalone && s.parameters) options.push(['inputs', t('Inputs', '输入参数')])
  if (options.length === 1) return <JV s={s} />

  function content() {
    switch (view) {
      case 'j':
      case 'i':
      case 'p':
        return s.series ? <JV s={s} /> : <DeviceCurves s={s} view={view} standalone={standalone} />
      case 'profile':
        return <Profile result={s} />
      case 'optics':
        return <OpticalBalance s={s} />
      case 'sweep':
        return <ThicknessComparison s={s} />
      case 'inputs':
        return (
          <>
            <h3>{t('Parameters used for this result', '本次结果实际使用的参数')}</h3>
            <pre className="device-inputs" tabIndex={0}>
              {JSON.stringify(s.parameters, null, 2)}
            </pre>
          </>
        )
      default:
        return <DeviceExtras s={s} view={view} />
    }
  }

  return (
    <section className="card flow device-results">
      {standalone && (
        <div className="row device-result-title" role="status">
          <h3>
            {s.kind === 'demo'
              ? t('Baseline cell', '基准器件')
              : displayTitle({ ...s, study: true }, t('en', 'zh'))}
          </h3>
          <span className="badge">
            {s.kind === 'jvfit'
              ? t('Last fit', '上次拟合')
              : s.kind === 'demo'
                ? t('DEMO', '示例')
                : t('Last run', '上次仿真')}
          </span>
        </div>
      )}
      <div className="device-views" role="group" aria-label={t('Result view', '结果视图')}>
        {options.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
            {label}
          </button>
        ))}
      </div>
      {content()}
      {standalone && s.kind === 'demo' && view === 'j' && (
        <small className="demo-guide">
          {t(
            'Single-diode example at 100 mW/cm². Run a simulation to see the result for your selected device.',
            '图中是 100 mW/cm² 下的单二极管示例。运行仿真后，这里将显示所选器件的计算结果。',
          )}
        </small>
      )}
    </section>
  )
}

function ThicknessComparison({ s }) {
  const { t } = usePP()
  return (
    <section className="flow">
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {['d (nm)', 'Voc (V)', 'Jsc (mA/cm²)', 'FF (%)', 'PCE (%)'].map((a) => (
                <th key={a}>{a}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.series.map((r) => (
              <tr
                key={r.label}
                className={r.parameters.thickness_nm === s.parameters.thickness_nm ? 'best' : ''}
              >
                <td>{r.parameters.thickness_nm}</td>
                {['voc', 'jsc', 'ff', 'pce'].map((k) => (
                  <td key={k}>{r.metrics[k].toFixed(3)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {t('Highest simulated PCE among the sampled thicknesses', '所选厚度中的最高模拟效率')} ·{' '}
        <b>
          {s.metrics.pce.toFixed(2)}% / {s.parameters.thickness_nm} nm
        </b>
      </p>
      <small>
        {t(
          'Effective absorption α = 5 × 10⁴ cm⁻¹. Volume-averaged generation scales as (1 − exp(−αd))/d. The profiles show the highest-PCE sample only.',
          '采用有效吸收系数 α = 5 × 10⁴ cm⁻¹，平均光生率按 (1 − exp(−αd))/d 缩放。分布图只展示扫描中效率最高的样品。',
        )}
      </small>
    </section>
  )
}
