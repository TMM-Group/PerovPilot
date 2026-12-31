import React from 'react'
import { Download, Upload } from 'lucide-react'
import { Plot } from './visuals.jsx'
import { usePP, save, post } from './util.js'
import { parseJV, metrics } from './analyst.js'
import { baseline } from './pilot.js'
import { stackDefaults, stackParameters } from './stack.js'

const layerFields = [
  ['htl_nm', 'HTL thickness', '空穴层厚度', 'nm', 5, 200],
  ['etl_nm', 'ETL thickness', '电子层厚度', 'nm', 5, 200],
  ['htl_mu', 'HTL mobility', '空穴层迁移率', 'cm²/Vs', 0.001, 100],
  ['etl_mu', 'ETL mobility', '电子层迁移率', 'cm²/Vs', 0.001, 100],
  ['htl_offset', 'HTL ΔEᵥ', '空穴层价带偏移', 'eV', -0.2, 0.3],
  ['etl_offset', 'ETL −ΔE꜀', '电子层导带下移', 'eV', -0.2, 0.3],
]
const trapFields = [
  ['trap_left', 'PVK · p side', '吸收层 p 侧', 'cm⁻²', 0, 1e13],
  ['trap_right', 'PVK · n side', '吸收层 n 侧', 'cm⁻²', 0, 1e13],
]
const scanFields = [
  ['ion_cm3', 'Cation density', '正离子浓度', 'cm⁻³', 0, 1e17],
  ['ion_diffusion', 'Diffusivity', '扩散系数', 'cm²/s', 1e-15, 1e-8],
  ['scan_rate', 'Scan rate', '扫描速率', 'V/s', 0.001, 10],
]
const fitFields = [
  ['temp', 'Temperature', '温度', 'K', 250, 350],
  ['pin', 'Input power', '入射功率', 'mW/cm²', 0.01, 10000],
]

export function Fields({ fields, data, update, onFieldChange }) {
  const { t } = usePP()
  return (
    <div className="formgrid">
      {fields.map(([k, en, zh, u, min, max]) => (
        <label key={k}>
          <span>
            {t(en, zh)} {u && <em>{u}</em>}
          </span>
          <input
            type="number"
            step="any"
            required
            min={min}
            max={max}
            value={
              typeof data[k] === 'number' && Math.abs(data[k]) >= 1e8 ? data[k].toExponential() : data[k]
            }
            onChange={(e) => {
              update({ ...data, [k]: e.target.value })
              onFieldChange?.(k)
            }}
          />
        </label>
      ))}
    </div>
  )
}

export function StackFields({ mode, data, update }) {
  const { t } = usePP()
  const transient = mode === 'hysteresis' || mode === 'zimt'
  const external = mode === 'simss' || mode === 'zimt'
  return (
    <>
      <details className="device-group">
        <summary>{t('Transport layers and interfaces', '传输层与界面')}</summary>
        <div className="flow">
          <Fields fields={layerFields} data={data} update={update} />
          <small>
            {t(
              'Positive offsets raise the HTL valence edge and lower the ETL conduction edge relative to the absorber.',
              '正偏移表示空穴层价带相对吸收层上移、电子层导带相对吸收层下移。',
            )}
          </small>
          {!external && (
            <Fields
              fields={[
                ['htl_acceptors', 'HTL acceptors', '空穴层受主', 'cm⁻³', 0, 5e17],
                ['etl_donors', 'ETL donors', '电子层施主', 'cm⁻³', 0, 5e17],
              ]}
              data={data}
              update={update}
            />
          )}
          <h3>{t('Interface defect density', '界面缺陷密度')}</h3>
          <Fields fields={trapFields} data={data} update={update} />
        </div>
      </details>
      {transient && (
        <>
          <h3>{t('Mobile ions', '离子迁移')}</h3>
          <Fields fields={scanFields} data={data} update={update} />
          {mode === 'hysteresis' && (
            <button
              type="button"
              className="link"
              onClick={() => update({ ...data, ion_cm3: 5e16, ion_diffusion: 1e-12, scan_rate: 0.01 })}
            >
              {t('Try a slower scan · 5 × 10¹⁶ cm⁻³, 0.01 V/s', '试用慢扫描 · 5 × 10¹⁶ cm⁻³，0.01 V/s')}
            </button>
          )}
          <small>
            {t(
              'Positive ions with a fixed compensating background. Zero density gives an ion-free control.',
              '正离子迁移，固定负电荷补偿。浓度设为零可做无离子对照。',
            )}
          </small>
        </>
      )}
      {external && (
        <Fields fields={[['vmax', 'Maximum bias', '最高偏压', 'V', 0.2, 2.5]]} data={data} update={update} />
      )}
    </>
  )
}

export async function externalStack(mode, params, vmax) {
  // SIMsalabim 5.37 uses a fixed three-layer input deck and a strict API.
  const checked = stackParameters(params, mode === 'zimt')
  const p = Object.fromEntries(
    Object.entries(checked).filter(
      ([key]) => Object.hasOwn(stackDefaults, key) && !['cells', 'steps'].includes(key),
    ),
  )
  const parameters = { ...p, vmax, engine: mode }
  const result = await post('simsalabim', parameters)
  const m = metrics(result.curve)
  if (result.reverse) {
    result.reverse.metrics = metrics(result.reverse.curve)
    result.hysteresis = 100 * (1 - m.pce / result.reverse.metrics.pce)
  }
  return { ...result, metrics: m, parameters }
}

export function FitFields({ data, update, source, setSource }) {
  const { t, notify, measured } = usePP()
  async function read(file) {
    if (!file) return
    try {
      if (file.size > 8e6) throw Error('8 MB limit')
      const curve = parseJV(await file.text())
      setSource({ title: file.name, curve })
      notify('')
    } catch (e) {
      setSource(null)
      notify(e.message)
    }
  }
  return (
    <>
      <small>
        {t(
          'One illuminated sweep, 15–2500 points, including both axes. Use V and mA/cm².',
          '单方向光照扫描，15–2500 点，覆盖两个坐标轴交点。单位为 V 和 mA/cm²。',
        )}
      </small>
      <label className="btn outline">
        <Upload size={16} />
        {t('Import J–V CSV / TSV', '导入 J–V CSV / TSV')}
        <input
          type="file"
          hidden
          accept=".csv,.tsv,.txt"
          onChange={(e) => {
            read(e.target.files[0])
            e.target.value = ''
          }}
        />
      </label>
      {measured && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setSource(measured)
            update({ ...data, pin: measured.metrics.pin })
          }}
        >
          {t('Use Analyst curve', '使用 Analyst 曲线')}
        </button>
      )}
      <button
        type="button"
        className="link"
        onClick={() => {
          setSource({ ...baseline, title: t('Synthetic example', '合成示例') })
          update({ temp: 300, pin: 100 })
        }}
      >
        {t('Load synthetic example', '加载合成示例')}
      </button>
      {source && (
        <p className="muted">
          {source.title} · {source.curve.length} {t('points', '个数据点')}
        </p>
      )}
      <Fields fields={fitFields} data={data} update={update} />
      <small>
        {t(
          'The equivalent circuit estimates Jph, J₀, n, Rₛ and Rₛₕ. A single sweep cannot uniquely identify microscopic defects.',
          '用等效电路估计 Jph、J₀、n、Rₛ 和 Rₛₕ。仅凭单条扫描曲线无法唯一确定微观缺陷。',
        )}
      </small>
    </>
  )
}

function FitDetails({ s, residuals }) {
  const { t } = usePP(),
    d = s.diagnostics
  const fmt = (v) => Number(v.toPrecision(5))
  function download() {
    const rows = s.residuals.map((p) => [p.v, p.j, p.predicted, p.residual].join(','))
    save('PerovPilot-fit.csv', ['V,J_observed_mA_cm2,J_fitted_mA_cm2,residual_mA_cm2', ...rows].join('\n'))
  }
  return (
    <section className="flow">
      <div className="row">
        <h3>{residuals ? t('Fit residuals', '拟合残差') : t('Measured vs fitted', '导入曲线与拟合结果')}</h3>
        <button className="outline" onClick={download}>
          <Download size={16} /> CSV
        </button>
      </div>
      {residuals ? (
        <Plot
          key="residuals"
          yLabel="ΔJ (mA cm⁻²)"
          series={[{ curve: s.residuals.map((p) => ({ v: p.v, j: p.residual })) }]}
        />
      ) : (
        <Plot
          key="fit"
          series={[
            { label: t('Input', '导入'), curve: s.residuals },
            { label: t('Fitted', '拟合'), curve: s.residuals.map((p) => ({ v: p.v, j: p.predicted })) },
          ]}
        />
      )}
      {s.metrics.warnings?.map((w) => (
        <small key={w}>{w}</small>
      ))}
      <div className="stats">
        <span>R² {fmt(d.r2)}</span>
        <span>RMSE {fmt(d.rmse)}</span>
        <span>MAE {fmt(d.mae)}</span>
      </div>
      <small>
        {t('Held-out RMSE', '留出点 RMSE')} {fmt(d.holdout_rmse)} mA/cm² · n = {d.holdout_n}.{' '}
        {t(
          'Every fifth interior sample is withheld during validation. Final parameters use all points on this same sweep.',
          '验证时每五点留出一个内部点。最终参数使用同一条曲线的全部数据。',
        )}
      </small>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Jph (mA/cm²)</th>
              <th>J₀ (A/cm²)</th>
              <th>n</th>
              <th>Rₛ (Ω cm²)</th>
              <th>Rₛₕ (Ω cm²)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              {['jph', 'j0', 'n', 'rs', 'rsh'].map((k) => (
                <td key={k}>{fmt(s.parameters[k])}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {!!d.at_bounds.length && (
        <p className="notice">
          {t('Parameters at search bounds', '触及拟合边界的参数')} · {d.at_bounds.join(', ')}
        </p>
      )}
    </section>
  )
}
function LoopDetails({ s }) {
  const { t } = usePP()
  const up = t('Forward', '正扫'),
    down = t('Reverse', '反扫')
  function download() {
    const step = s.curve[1].v / s.parameters.scan_rate
    const rows = [s.curve, s.reverse.curve].flatMap((curve, i) =>
      curve.map((p, k) =>
        [i ? 'reverse' : 'forward', p.t ?? (k + i * (s.curve.length - 1)) * step, p.v, p.j].join(','),
      ),
    )
    save('PerovPilot-hysteresis.csv', ['scan,time_s,V,J_mA_cm2', ...rows].join('\n'))
  }
  return (
    <section className="flow">
      <div className="row">
        <h3>
          {t('Hysteresis', '迟滞')} · {s.hysteresis.toFixed(3)}%
        </h3>
        <button className="outline" onClick={download}>
          <Download size={16} /> CSV
        </button>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>{t('Scan', '方向')}</th>
              <th>Voc (V)</th>
              <th>Jsc (mA/cm²)</th>
              <th>FF (%)</th>
              <th>PCE (%)</th>
            </tr>
          </thead>
          <tbody>
            {[s.metrics, s.reverse.metrics].map((m, i) => (
              <tr key={i}>
                <td>{i ? down : up}</td>
                {['voc', 'jsc', 'ff', 'pce'].map((k) => (
                  <td key={k}>{m[k].toFixed(4)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        HI = 100 × (1 − PCE<sub>fwd</sub> / PCE<sub>rev</sub>) · {s.parameters.scan_rate} V/s · 0 →{' '}
        {s.curve.at(-1).v.toFixed(3)} → 0 V
      </small>
      {s.ion_turn && (
        <>
          <h3>{t('Ion redistribution in the absorber', '吸收层离子再分布')}</h3>
          <Plot
            xLabel="x (nm)"
            yLabel="c (10¹⁶ cm⁻³)"
            series={[
              [t('Start', '初始'), s.profile.map((c) => c.ion)],
              [t('Turn', '折返'), s.ion_turn],
              [t('End', '结束'), s.ion_end],
            ].map(([label, a]) => ({
              label,
              curve: s.profile.flatMap((c, i) => (c.layer === 'PVK' ? [{ v: c.x, j: a[i] / 1e16 }] : [])),
            }))}
          />
          <small>
            {t('Maximum relative ion conservation error', '最大离子数相对误差')}{' '}
            {s.ion_error.toExponential(2)}.{' '}
            {t(
              'Quasistatic electronic current only. The scan starts with uniform ions and turns at the first nonpositive current.',
              '仅统计准静态电子和空穴电流。离子从均匀分布起步，电流首次非正时折返。',
            )}
          </small>
        </>
      )}
    </section>
  )
}
export function DeviceExtras({ s, view }) {
  if (s.kind === 'jvfit') return <FitDetails s={s} residuals={view === 'residuals'} />
  if (s.reverse) return <LoopDetails s={s} />
  return null
}
