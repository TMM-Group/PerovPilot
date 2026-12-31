import React, { useState } from 'react'
import { Download, Play } from 'lucide-react'
import { solveDD } from './drift.js'
import { initialDD, initialDiode, diode, thicknessSeries } from './pilot.js'
import { JV, Plot } from './visuals.jsx'
import { usePP, post, save } from './util.js'
const ddNames = [
  ['thickness_nm', 'Thickness', '吸收层厚度', 'nm', 100, 1200],
  ['bandgap_ev', 'Bandgap', '带隙', 'eV', 1, 2.3],
  ['mobility', 'μₙ = μₚ', '电子/空穴迁移率', 'cm²/Vs', 0.1, 100],
  ['lifetime_ns', 'SRH lifetime', 'SRH 寿命', 'ns', 1, 2000],
  ['generation', 'Generation', '光生率', 'cm⁻³s⁻¹', 1e19, 1e22],
  ['epsilon_r', 'Permittivity εᵣ', '相对介电常数', '', 5, 80],
  ['temperature_k', 'Temperature', '温度', 'K', 250, 350],
]
const diodeNames = [
  ['jph', 'Jph', '光生电流密度', 'mA/cm²', 0.01, 60],
  ['j0', 'J₀', '饱和电流密度', 'A/cm²', 1e-30, 0.001],
  ['n', 'Ideality', '理想因子', '', 0.5, 4],
  ['temp', 'Temperature', '温度', 'K', 250, 350],
  ['rs', 'Rₛ', '串联电阻', 'Ω cm²', 0, 100],
  ['rsh', 'Rₛₕ', '并联电阻', 'Ω cm²', 0.1, 1e9],
]
export async function simulate(parameters, python) {
  const r = python ? await post('solve', parameters) : solveDD(parameters)
  return { ...r, kind: 'dd', parameters, model: r.model + ' · ' + (python ? 'Python' : 'JavaScript') }
}
export async function sweep(ds, base, python) {
  const series = []
  for (const p of thicknessSeries(ds, base)) {
    series.push({ ...(await simulate(p, python)), label: p.thickness_nm + ' nm' })
  }
  const best = series.reduce((a, b) => (a.metrics.pce > b.metrics.pce ? a : b))
  return { ...best, kind: 'sweep', series }
}
export function DeviceDetails({ s }) {
  const { t } = usePP()
  const [profile, setProfile] = useState('phi')
  const lines = profile === 'phi' ? ['phi'] : profile === 'band' ? ['ec', 'ev'] : ['n', 'p']
  const axis = profile === 'phi' ? 'φ (V)' : profile === 'band' ? 'E (eV)' : 'log₁₀ (cm⁻³)'
  const profileData = () =>
    save(
      'PerovPilot-short-circuit.csv',
      'x_nm,phi_V,n_cm-3,p_cm-3,Ec_eV,Ev_eV\n' +
        s.profile.map((r) => [r.x, r.phi, r.n, r.p, r.ec, r.ev].join(',')).join('\n'),
    )
  return (
    <>
      {s.series && (
        <section className="card flow">
          <h3>{t('Thickness comparison', '厚度对比')}</h3>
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
              'Effective absorption α = 5 × 10⁴ cm⁻¹. Volume-averaged generation scales as (1 − exp(−αd))/d. The profiles below show the highest-PCE sample only.',
              '采用有效吸收系数 α = 5 × 10⁴ cm⁻¹，平均光生率按 (1 − exp(−αd))/d 缩放。下图只展示扫描中效率最高的样品。',
            )}
          </small>
        </section>
      )}
      {s.profile && (
        <section className="card flow">
          <div className="row">
            <h3>{t('Short-circuit profile', '短路状态分布')}</h3>
            <button className="icon" title={t('Download profile', '下载分布数据')} onClick={profileData}>
              <Download />
            </button>
          </div>
          <div className="tabs">
            {[
              ['phi', t('Potential', '电势')],
              ['band', t('Band edges', '带边')],
              ['carriers', t('Carriers', '载流子')],
            ].map(([k, l]) => (
              <button key={k} className={profile === k ? 'selected' : ''} onClick={() => setProfile(k)}>
                {l}
              </button>
            ))}
          </div>
          <Plot
            xLabel="x (nm)"
            yLabel={axis}
            series={lines.map((k) => ({
              label: k,
              curve: s.profile.map((p) => ({ v: p.x, j: profile === 'carriers' ? Math.log10(p[k]) : p[k] })),
            }))}
          />
          <small>
            {s.model}. {t('Current variation', '电流守恒误差')} ≤ {s.current_error.toExponential(2)} mA/cm²
          </small>
        </section>
      )}
    </>
  )
}
export default function Device() {
  const { t, record, notify, dd, setDD, deviceRun, setDeviceRun, python, gapHint, setGapHint } = usePP()
  const [mode, setMode] = useState('dd'),
    [di, setDi] = useState(initialDiode),
    [busy, setBusy] = useState(false),
    [ds, setDs] = useState('300, 500, 700')
  const multi = mode === 'sweep',
    fast = mode === 'diode'
  const data = fast ? di : dd,
    update = fast ? setDi : setDD
  async function run(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const p = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Number(v)]))
      const result = multi
        ? await sweep(
            ds
              .trim()
              .split(/[,，、\s]+/)
              .map(Number),
            p,
            python,
          )
        : fast
          ? diode(p)
          : await simulate(p, python)
      const title = multi
        ? t('Thickness study', '厚度对比')
        : fast
          ? t('Single diode', '单二极管')
          : t('Absorber', '吸收层') + ' · ' + p.thickness_nm + ' nm'
      const item = record({ ...result, title, description: !fast && gapHint ? gapHint : '' })
      setDeviceRun(item)
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="split">
      <form className="card flow" onSubmit={run}>
        <h3>{t('Device model', '器件模型')}</h3>
        <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Device model">
          <option value="dd">{t('1D Poisson + drift–diffusion', '一维泊松 + 漂移扩散')}</option>
          <option value="sweep">{t('Thickness sweep · 1D', '一维厚度扫描')}</option>
          <option value="diode">{t('Single diode', '单二极管')}</option>
        </select>
        <small>
          {fast
            ? t('Equivalent circuit. No spatially resolved layers.', '等效电路，不解析空间分布。')
            : t(
                'Homogeneous absorber, selective contacts and SRH recombination. No explicit transport layers, mobile ions or ageing.',
                '均匀吸收层、理想选择性接触和 SRH 复合。未显式包含传输层、可移动离子和老化。',
              )}
        </small>
        {multi && (
          <label>
            {t('Compare thicknesses (nm)', '待比较的厚度 (nm)')}
            <input value={ds} onChange={(e) => setDs(e.target.value)} required />
          </label>
        )}
        <div className="formgrid">
          {(fast ? diodeNames : ddNames).map(([k, en, zh, u, min, max]) => (
            <label key={k}>
              {multi && k === 'thickness_nm' ? t('Reference d', '参考厚度') : t(en, zh)} {u && <em>{u}</em>}
              <input
                required
                type="number"
                min={min}
                max={max}
                step="any"
                value={data[k]}
                onChange={(e) => {
                  update({ ...data, [k]: e.target.value })
                  if (k === 'bandgap_ev') setGapHint('')
                }}
              />
            </label>
          ))}
        </div>
        {!fast && gapHint && <p className="notice">{gapHint}</p>}
        <small>
          {t('Incident power', '入射功率')} 100 mW/cm² ·{' '}
          {fast || !python ? t('Browser solver', '浏览器求解') : 'Python / SciPy'}
        </small>
        <button disabled={busy} className="primary">
          <Play size={16} />
          {busy ? t('Solving…', '计算中…') : t('Run simulation', '运行仿真')}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            update(fast ? initialDiode : initialDD)
            if (!fast) setGapHint('')
            setDs('300, 500, 700')
          }}
        >
          {t('Reset parameters', '恢复默认参数')}
        </button>
      </form>
      <div className="flow">
        <div className="row">
          <span className="muted">
            {t('Last result', '上次结果')} · {deviceRun.title}
          </span>
          <span className="badge">
            {deviceRun.kind === 'demo' ? t('DEMO', '示例') : t('SIMULATED', '模拟')}
          </span>
        </div>
        <JV s={deviceRun} />
        <DeviceDetails s={deviceRun} />
        <details className="card">
          <summary>{t('Parameters used for this result', '本次结果实际使用的参数')}</summary>
          <pre>{JSON.stringify(deviceRun.parameters, null, 2)}</pre>
        </details>
      </div>
    </div>
  )
}
