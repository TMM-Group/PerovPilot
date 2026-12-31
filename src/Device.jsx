import React, { useState } from 'react'
import { Download, Play } from 'lucide-react'
import { scanStack, solveStack, stackDefaults } from './stack.js'
import { fitJV } from './fit.js'
import { DeviceExtras, FitFields, StackFields, externalStack } from './DeviceExtras.jsx'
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
      'x_nm,phi_V,n_cm-3,p_cm-3,Ec_eV,Ev_eV' +
        (s.profile[0].layer ? ',layer,ion_initial_cm-3,ion_turn_cm-3,ion_end_cm-3' : '') +
        '\n' +
        s.profile
          .map((r, i) =>
            [
              r.x,
              r.phi,
              r.n,
              r.p,
              r.ec,
              r.ev,
              ...(r.layer ? [r.layer, r.ion, s.ion_turn?.[i], s.ion_end?.[i]] : []),
            ].join(','),
          )
          .join('\n'),
    )
  return (
    <>
      <DeviceExtras s={s} />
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
  const { measured, api } = usePP()
  const output = React.useRef(null)
  function showResult(item) {
    setDeviceRun(item)
    requestAnimationFrame(() => {
      const box = output.current?.getBoundingClientRect()
      if (box && (box.top < 60 || box.top > window.innerHeight / 2))
        output.current.scrollIntoView({ block: 'start' })
    })
  }
  const [mode, setMode] = useState(measured ? 'jvfit' : 'stack'),
    [extra, setExtra] = useState({ ...stackDefaults, vmax: 1.3 }),
    [source, setSource] = useState(measured),
    [fit, setFit] = useState({ temp: 300, pin: measured?.metrics.pin || 100 }),
    [di, setDi] = useState(initialDiode),
    [busy, setBusy] = useState(false),
    [ds, setDs] = useState('300, 500, 700')
  const multi = mode === 'sweep',
    fast = mode === 'diode',
    fitting = mode === 'jvfit',
    external = mode === 'simss' || mode === 'zimt',
    stack = external || mode === 'stack' || mode === 'hysteresis'
  const names = {
    stack: t('Multilayer heterojunction', '多层异质结'),
    hysteresis: t('Ion migration & hysteresis', '离子迁移与迟滞'),
    jvfit: t('Fit experimental J–V', '实验 J–V 拟合'),
    simss: 'SIMsalabim · SimSS',
    zimt: 'SIMsalabim · ZimT',
  }
  const data = fast ? di : dd,
    update = fast ? setDi : setDD
  async function run(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const p = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Number(v)]))
      notify('')
      if (stack || fitting) {
        const { vmax, ...extras } = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, Number(v)]))
        const inputs = { ...extras, ...p }
        const out = fitting
          ? fitJV(source.curve, { temp: +fit.temp, pin: +fit.pin })
          : external
            ? await externalStack(mode, inputs, vmax)
            : mode === 'stack'
              ? solveStack(inputs)
              : scanStack(inputs)
        const item = record({
          ...out,
          title: names[mode] + ' · ' + (fitting ? source.title : p.thickness_nm + ' nm'),
          description: fitting ? out.model : gapHint || out.model,
        })
        showResult(item)
        return
      }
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
      showResult(item)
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
        <select
          disabled={busy}
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          aria-label="Device model"
        >
          {Object.entries(names).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
          <option value="dd">{t('1D Poisson + drift–diffusion', '一维泊松 + 漂移扩散')}</option>
          <option value="sweep">{t('Thickness sweep · 1D', '一维厚度扫描')}</option>
          <option value="diode">{t('Single diode', '单二极管')}</option>
        </select>
        {fitting ? (
          <FitFields source={source} setSource={setSource} data={fit} update={setFit} />
        ) : (
          <>
            <small>
              {stack
                ? mode === 'hysteresis'
                  ? t(
                      'HTL / perovskite / ETL. Quasistatic electrons and holes coupled to time-dependent ionic drift and diffusion.',
                      '空穴层 / 钙钛矿 / 电子层。准静态电子、空穴与随时间演化的离子漂移扩散耦合。',
                    )
                  : external
                    ? t(
                        'Run a local SIMsalabim 5.37 binary. Use a maximum bias above Voc. ZimT uses an equilibrium initial state.',
                        '调用本机 SIMsalabim 5.37，最高偏压须高于开路电压。ZimT 从稳态开始扫描。',
                      )
                    : t(
                        'HTL / perovskite / ETL. Coupled Poisson and carrier transport with bulk and interface SRH recombination.',
                        '空穴层 / 钙钛矿 / 电子层。自洽求解泊松方程与载流子输运，包含体相及界面 SRH 复合。',
                      )
                : fast
                  ? t('Equivalent circuit. No spatially resolved layers.', '等效电路，不解析空间分布。')
                  : t(
                      'Homogeneous absorber, selective contacts and SRH recombination. No explicit transport layers, mobile ions or ageing.',
                      '均匀吸收层、理想选择性接触和 SRH 复合。未显式包含传输层、可移动离子和老化。',
                    )}
            </small>
            {external && !api.simsalabim?.[mode] && (
              <p className="notice">
                {t(
                  'Local only. Install SIMsalabim 5.37 and set PEROVPILOT_SIMSALABIM to its root folder before starting PerovPilot.',
                  '仅限本地服务。安装 SIMsalabim 5.37，将 PEROVPILOT_SIMSALABIM 设为其根目录后启动 PerovPilot。',
                )}{' '}
                <a
                  href="https://github.com/TMM-Group/PerovPilot/blob/main/docs/drift.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('Setup', '配置说明')} ↗
                </a>
              </p>
            )}
            {stack && <h3>{t('Absorber', '吸收层')}</h3>}
            {multi && (
              <label>
                {t('Compare thicknesses (nm)', '待比较的厚度 (nm)')}
                <input value={ds} onChange={(e) => setDs(e.target.value)} required />
              </label>
            )}
            <div className="formgrid">
              {(fast ? diodeNames : ddNames).map(([k, en, zh, u, min, max]) => (
                <label key={k}>
                  {multi && k === 'thickness_nm' ? t('Reference d', '参考厚度') : t(en, zh)}{' '}
                  {u && <em>{u}</em>}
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
            {stack && <StackFields mode={mode} data={extra} update={setExtra} />}
            <small>
              {t('Incident power', '入射功率')} 100 mW/cm² ·{' '}
              {external
                ? names[mode]
                : stack || fast || !python
                  ? t('Browser solver', '浏览器求解')
                  : 'Python / SciPy'}
            </small>
          </>
        )}
        <button
          disabled={busy || (fitting && !source) || (external && !api.simsalabim?.[mode])}
          className="primary"
        >
          <Play size={16} />
          {busy
            ? t('Solving…', '计算中…')
            : fitting
              ? t('Fit curve', '拟合曲线')
              : t('Run simulation', '运行仿真')}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            if (fitting) {
              setSource(measured)
              setFit({ temp: 300, pin: measured?.metrics.pin || 100 })
              return
            }
            if (stack) setExtra({ ...stackDefaults, vmax: 1.3 })
            update(fast ? initialDiode : initialDD)
            if (!fast) setGapHint('')
            setDs('300, 500, 700')
          }}
        >
          {t('Reset parameters', '恢复默认参数')}
        </button>
      </form>
      <div className="flow" ref={output} style={{ scrollMarginTop: 76 }}>
        <div className="row">
          <span className="muted">
            {t('Last result', '上次结果')} · {deviceRun.title}
          </span>
          <span className="badge">
            {deviceRun.kind === 'jvfit'
              ? t('FITTED', '拟合')
              : deviceRun.kind === 'demo'
                ? t('DEMO', '示例')
                : t('SIMULATED', '模拟')}
          </span>
        </div>
        {deviceRun.reverse && (
          <small>{t('Forward scan · see both directions below', '正向扫描 · 下方对照正反扫')}</small>
        )}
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
