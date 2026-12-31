import React, { useState } from 'react'
import { Play, RotateCcw } from 'lucide-react'
import { scanStack, solveStack, stackDefaults } from './stack.js'
import { solveTandem, matchTandem } from './tandem.js'
import { DeviceDetails } from './DeviceResults.jsx'
import {
  deviceDefaults,
  tandemInputs,
  stackInput,
  tandemInput,
  OpticalFields,
  Structure,
  TandemFields,
} from './DeviceStructures.jsx'
import { fitJV } from './fit.js'
import { Fields, FitFields, StackFields, externalStack } from './DeviceExtras.jsx'
import { solveDD } from './drift.js'
import { initialDD, initialDiode, diode, thicknessSeries } from './pilot.js'
import { usePP, post } from './util.js'
export { DeviceDetails }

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
function revealFields({ currentTarget: panel, target: group }) {
  // Keep the summary and first controls together when opening a section near the scroll boundary.
  if (
    !group.open ||
    group.firstElementChild !== document.activeElement ||
    panel.scrollHeight <= panel.clientHeight
  )
    return
  const visible = panel.getBoundingClientRect().bottom - group.getBoundingClientRect().top
  const desired = Math.min(group.offsetHeight, panel.clientHeight * 0.7)
  if (visible < desired) panel.scrollTop += desired - visible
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
    [extra, setExtra] = useState(deviceDefaults),
    [pair, setPair] = useState(tandemInputs),
    [source, setSource] = useState(measured),
    [fit, setFit] = useState({ temp: 300, pin: measured?.metrics.pin || 100 }),
    [di, setDi] = useState(initialDiode),
    [busy, setBusy] = useState(false),
    [ds, setDs] = useState('300, 500, 700')
  const multi = mode === 'sweep',
    fast = mode === 'diode',
    tandem = mode === '2T' || mode === '4T',
    fitting = mode === 'jvfit',
    external = mode === 'simss' || mode === 'zimt',
    stack = external || mode === 'stack' || mode === 'hysteresis'
  const names = {
    stack: t('Multilayer heterojunction', '多层异质结'),
    '2T': t('2T tandem · series', '2T 叠层 · 串联'),
    '4T': t('4T tandem · independent', '4T 叠层 · 独立输出'),
    hysteresis: t('Ion migration & hysteresis', '离子迁移与迟滞'),
    jvfit: t('Fit experimental J–V', '实验 J–V 拟合'),
    simss: 'SIMsalabim · SimSS',
    zimt: 'SIMsalabim · ZimT',
  }
  const fields = fast
    ? diodeNames
    : stack
      ? ddNames.slice(0, 4)
      : multi
        ? [['thickness_nm', 'Reference d', '参考厚度', ...ddNames[0].slice(3)], ...ddNames.slice(1)]
        : ddNames
  const data = fast ? di : dd,
    update = fast ? setDi : setDD
  async function run(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const p = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Number(v)]))
      notify('')
      if (tandem) {
        const solve = e.nativeEvent.submitter?.value === 'match' ? matchTandem : solveTandem
        const out = solve(tandemInput(pair, mode))
        if (out.matched)
          setPair({ ...pair, top: { ...pair.top, thickness_nm: out.parameters.top.thickness_nm } })
        const title =
          names[mode] + ' · ' + out.subcells.map((s) => s.parameters.bandgap_ev).join(' / ') + ' eV'
        showResult(record({ ...out, title, description: out.model }))
        return
      }
      if (stack || fitting) {
        const inputs = external
          ? { ...Object.fromEntries(Object.keys(stackDefaults).map((k) => [k, Number(extra[k])])), ...p }
          : { ...stackInput(extra), ...p }
        const out = fitting
          ? fitJV(source.curve, { temp: +fit.temp, pin: +fit.pin })
          : external
            ? await externalStack(mode, inputs, +extra.vmax)
            : mode === 'stack'
              ? solveStack(inputs)
              : scanStack(inputs)
        const item = record({
          ...out,
          title:
            names[mode] +
            ' · ' +
            (fitting
              ? source.title
              : (external ? '' : inputs.architecture === 'pin' ? 'p-i-n · ' : 'n-i-p · ') +
                p.thickness_nm +
                ' nm'),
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
      const translations = {
        'Use a wider bandgap for the top cell.': '顶电池带隙必须大于底电池带隙。',
        'No Jsc match bracketed at 100 and 1200 nm. Adjust optical inputs.':
          '顶电池厚度在 100 和 1200 nm 两端未形成电流匹配区间，请调整带隙或吸收系数。',
        'Generation exceeds 100 mW/cm². Reduce generation or thickness.':
          '光生率超过 100 mW/cm² 的入射功率预算。请降低光生率或减小厚度。',
        '2T needs decreasing subcell J(V). Check the stack, offsets or bias grid.':
          '2T 要求子电池电流随电压单调下降，请检查层序、带边偏移或偏压步长。',
      }
      notify(t(err.message, translations[err.message] || err.message))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="split device-workbench">
      <form
        className="card device-controls"
        onSubmit={run}
        onInvalidCapture={(e) => {
          // Give native form validation a visible target inside collapsed sections.
          for (let el = e.target.closest('details'); el; el = el.parentElement.closest('details'))
            el.open = true
        }}
      >
        <div className="row">
          <h3>{t('Device model', '器件模型')}</h3>
          <button
            type="button"
            className="link device-reset"
            disabled={busy}
            onClick={() => {
              if (fitting) {
                setSource(measured)
                setFit({ temp: 300, pin: measured?.metrics.pin || 100 })
                return
              }
              if (tandem) {
                setPair(tandemInputs)
                return
              }
              if (stack) setExtra(deviceDefaults)
              update(fast ? initialDiode : initialDD)
              if (!fast) setGapHint('')
              setDs('300, 500, 700')
            }}
          >
            <RotateCcw size={14} /> {t('Reset parameters', '恢复默认参数')}
          </button>
        </div>
        <select
          disabled={busy}
          value={mode}
          onChange={(e) => {
            const next = e.target.value
            if (next === '2T')
              setPair({ ...pair, bottom: { ...pair.bottom, architecture: pair.top.architecture } })
            setMode(next)
          }}
          aria-label={t('Device model', '器件模型')}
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
        <div className="flow device-fields" key={mode} onToggleCapture={revealFields}>
          {tandem ? (
            <TandemFields data={pair} update={setPair} connection={mode} absorberFields={ddNames} />
          ) : fitting ? (
            <FitFields source={source} setSource={setSource} data={fit} update={setFit} />
          ) : (
            <>
              <small>
                {stack
                  ? mode === 'hysteresis'
                    ? t(
                        'Quasistatic electrons and holes coupled to time-dependent ionic drift and diffusion.',
                        '准静态电子、空穴与随时间演化的离子漂移扩散耦合。',
                      )
                    : external
                      ? t(
                          'Local SIMsalabim 5.37 · fixed HTL / PVK / ETL only, uniform generation. Use a maximum bias above Voc. ZimT uses an equilibrium initial state.',
                          '本机 SIMsalabim 5.37 仅支持固定的 HTL / PVK / ETL 三层结构、均匀光生率。最高偏压须高于开路电压。ZimT 从稳态开始扫描。',
                        )
                      : t(
                          'Coupled Poisson and carrier transport with bulk and interface SRH recombination.',
                          '自洽求解泊松方程与载流子输运，包含体相及界面 SRH 复合。',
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
              {stack && !external && <Structure data={{ ...extra, ...dd }} update={setExtra} />}
              {stack && <h3>{t('Absorber', '吸收层')}</h3>}
              {multi && (
                <label>
                  {t('Compare thicknesses (nm)', '待比较的厚度 (nm)')}
                  <input value={ds} onChange={(e) => setDs(e.target.value)} required />
                </label>
              )}
              <Fields
                fields={fields}
                data={data}
                update={update}
                onFieldChange={(k) => {
                  if (k === 'bandgap_ev') setGapHint('')
                }}
              />
              {!fast && gapHint && <p className="notice">{gapHint}</p>}
              {stack && (
                <>
                  <details className="device-group">
                    <summary>
                      {external
                        ? t('Generation, permittivity and temperature', '光生率、介电常数与温度')
                        : t('Area, optics and absorber properties', '面积、光学与吸收层参数')}
                    </summary>
                    <div className="flow">
                      <Fields fields={ddNames.slice(4)} data={dd} update={setDD} />
                      {!external && <OpticalFields data={extra} update={setExtra} />}
                    </div>
                  </details>
                  <StackFields mode={mode} data={extra} update={setExtra} />
                </>
              )}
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
        </div>
        <div className="device-submit">
          <button
            disabled={busy || (fitting && !source) || (external && !api.simsalabim?.[mode])}
            className="primary full"
          >
            <Play size={16} />
            {busy
              ? t('Solving…', '计算中…')
              : fitting
                ? t('Fit curve', '拟合曲线')
                : t('Run simulation', '运行仿真')}
          </button>
          {mode === '2T' && (
            <button type="submit" value="match" disabled={busy} className="outline full">
              {t('Match Jsc by varying top thickness', '调节顶电池厚度匹配短路电流')}
            </button>
          )}
        </div>
      </form>
      <div className="flow device-output" ref={output}>
        <DeviceDetails s={deviceRun} standalone />
      </div>
    </div>
  )
}
