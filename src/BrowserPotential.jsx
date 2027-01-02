import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, Download, FileUp, Play, Square, ShieldCheck } from 'lucide-react'
import { usePP, save } from './util.js'
import { Plot } from './visuals.jsx'
import { directPOSCAR, analyzePOSCAR } from './atom.js'
import { displayFormula } from './atomStructures.js'
import AtomCrystal from './AtomCrystal.jsx'
import PotentialReferences from './PotentialReferences.jsx'
import { modelURL, modelSHA, checkSettings, historyCSV, exportPotential, trajectory } from './nepStudy.js'
import StudyWorker from './nepWorker.js?worker&inline'
import example from '../examples/POSCAR-CsPbI3-NEP89?raw'
import './nepStudy.css'

const names = {
  relax: ['Structure relaxation', '结构优化'],
  single: ['Single point', '单点能与原子受力'],
  md: ['Molecular dynamics · NVE', '分子动力学 · NVE'],
}
const outcomes = {
  converged: ['Force criterion met', '已满足受力阈值'],
  limit: ['Step limit · unconverged', '达到步数上限，尚未收敛'],
  stalled: ['Line search stalled · unconverged', '线搜索停滞，尚未收敛'],
  single: ['Single point', '单点计算完成'],
  complete: ['NVE run complete', 'NVE 计算完成'],
}
const problems = {
  'cell-size': [
    'Use a periodic cell with up to 96 atoms and a well-conditioned lattice.',
    '请使用不超过 96 个原子的周期结构，并检查晶胞是否过小或过于倾斜。',
  ],
  'md-size': ['NVE requires two or more atoms.', 'NVE 至少需要两个原子。'],
  constraint: [
    'This structure contains fixed coordinates. Use single point or a constrained solver.',
    '结构中有固定坐标，请选择单点计算或使用支持约束的求解器。',
  ],
  steps: ['Use 1–200 relaxation steps or 1–500 MD steps.', '优化步数应为 1–200，分子动力学步数应为 1–500。'],
  fmax: ['Use a threshold of 0.0001–1 eV/Å.', '请填写 0.0001–1 eV/Å 范围内的受力阈值。'],
  thermostat: ['Use 1–3000 K and 0.1–2 fs.', '请设置 1–3000 K 的初始温度和 0.1–2 fs 的时间步长。'],
  overlap: [
    'Atoms closer than 0.4 Å. Check the geometry and time step.',
    '原子间距小于 0.4 Å，请核对结构与时间步长。',
  ],
  unstable: [
    'Trajectory unstable. Decrease the time step and check the starting structure.',
    '轨迹不稳定。请减小步长，并检查起始结构。',
  ],
  download: [
    'Download failed. Select the original weights file below or try again.',
    '下载失败。请重试或手动选择下方链接对应的原始权重文件。',
  ],
  weights: [
    'The file does not match NEP89 (20250409). Use the unmodified text file.',
    '文件未通过 NEP89（20250409）校验，请使用未经修改的原始文本。',
  ],
  secure: [
    'Use HTTPS, localhost or the downloaded HTML to verify the model.',
    '请通过 HTTPS、localhost 或下载的 HTML 验证模型。',
  ],
}
function problem(key, t) {
  if (key.startsWith('No NEP weights for '))
    return t('Element outside model coverage', '模型不支持该元素') + ' · ' + key.slice(19).replace('.', '')
  return t(
    ...(problems[key] || [
      'Calculation failed. Check the cell or try a current desktop browser.',
      '计算失败，请检查晶胞或使用新版桌面浏览器。',
    ]),
  )
}

export default function BrowserPotential({ engines, cell, active, useGeometry, onOpen }) {
  const { t, record } = usePP()
  const worker = useRef(null)
  const upload = useRef()
  const [file, setFile] = useState(null)
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState(null)
  const [failure, fail] = useState('')
  const [progress, update] = useState(null)
  const [task, selectTask] = useState('relax')
  const [fields, setFields] = useState({ steps: 100, temperature: 300, dt: 1, fmax: 0.01 })
  const busy = progress !== null
  const settings = {
    task,
    ...(task === 'single' ? {} : { steps: +fields.steps }),
    ...(task === 'md'
      ? { temperature: +fields.temperature, dt: +fields.dt }
      : task === 'relax'
        ? { fmax: +fields.fmax }
        : {}),
  }
  const validation = checkSettings(cell, settings)
  const formula = displayFormula(cell.formula)
  function reset() {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => () => reset(), [])
  function stop() {
    reset()
    setReady(false)
    update(null)
  }
  function start() {
    if (validation || busy) return
    fail('')
    setResult(null)
    update(ready ? 0 : -1)
    function reject(message) {
      stop()
      fail(message)
    }
    try {
      const w = (worker.current ??= new StudyWorker())
      w.onerror = () => {
        if (worker.current === w) reject('worker')
      }
      w.onmessage = ({ data }) => {
        if (worker.current !== w) return
        if (data.failure) return reject(data.failure)
        if (data.ready) {
          setReady(true)
          update(0)
          return
        }
        if (data.progress != null) {
          update(data.progress)
          return
        }
        const r = data.result,
          last = r.frames.at(-1)
        setResult(r)
        update(null)
        record({
          kind: 'atom',
          title: formula + ' · NEP89 · ' + t(...names[task]),
          model: 'NEP89 (20250409)',
          parameters: {
            engine: 'nep89',
            formula: cell.formula,
            ...settings,
            energy_eV: last.energy,
            max_force_eV_A: last.fmax,
            status: r.status,
            completed_steps: last.step,
            model_sha256: modelSHA,
          },
          description:
            t(...outcomes[r.status]) +
            ' · ' +
            last.energy.toFixed(6) +
            ' eV · Fmax ' +
            last.fmax.toFixed(5) +
            ' eV/Å',
        })
      }
      w.postMessage({ cell, settings, file: ready ? null : file })
    } catch {
      reject('worker')
    }
  }
  function change(key, value) {
    setResult(null)
    fail('')
    setFields((prev) => ({ ...prev, [key]: value }))
  }
  const field = (key, title, min, max, step) => (
    <label>
      {title}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={fields[key]}
        onChange={(e) => change(key, e.target.value)}
        disabled={busy}
      />
    </label>
  )
  return (
    <div className="split atom-inputs nep-study">
      <section className="card flow">
        {engines(busy)}
        <div className="row">
          <h3>NEP89</h3>
          <button
            className="link"
            disabled={busy}
            onClick={() =>
              useGeometry({ text: example, name: t('Distorted CsPbI₃ example', 'CsPbI₃ 位移示例') }, false)
            }
          >
            {t('Try distorted CsPbI₃', '载入 CsPbI₃ 位移示例')}
          </button>
        </div>
        <label>
          {t('Calculation', '计算类型')}
          <select
            disabled={busy}
            value={task}
            onChange={(e) => {
              selectTask(e.target.value)
              change('steps', 100)
            }}
          >
            {Object.entries(names).map(([id, name]) => (
              <option value={id} key={id}>
                {t(...name)}
              </option>
            ))}
          </select>
        </label>
        {task !== 'single' && (
          <div className="nep-fields">
            {field(
              'steps',
              task === 'md' ? t('Steps', '模拟步数') : t('Step limit', '最大步数'),
              1,
              task === 'md' ? 500 : 200,
              1,
            )}
            {task === 'relax' ? (
              field('fmax', t('Max force', '受力阈值') + ' (eV/Å)', 0.0001, 1, 'any')
            ) : (
              <>
                {field('dt', t('Step', '时间步长') + ' (fs)', 0.1, 2, 'any')}
                {field('temperature', t('Initial T', '初始温度') + ' (K)', 1, 3000, 'any')}
                <div>
                  <small>{t('Duration', '模拟时长')}</small>
                  <strong>{!validation ? (settings.steps * settings.dt).toFixed(1) + ' fs' : '—'}</strong>
                </div>
              </>
            )}
          </div>
        )}
        <small>
          {task === 'md'
            ? t(
                'Fixed cell, no thermostat. Initial velocities are seeded. Use a short time step for light elements.',
                '固定晶格，不控温。初速度由固定种子生成，含轻元素时请减小时间步长。',
              )
            : task === 'relax'
              ? t(
                  'L-BFGS relaxes positions at fixed lattice. Zero force at a symmetric structure does not prove stability.',
                  'L-BFGS 固定晶格，仅优化原子位置。高对称结构受力为零也可能不稳定。',
                )
              : t(
                  'Evaluate the potential energy and Cartesian forces without moving the atoms.',
                  '保持原子坐标不变，计算势能与笛卡尔受力。',
                )}
        </small>
        <div className="flow nep-source">
          <div className="row">
            <small className="inline">
              <ShieldCheck size={15} />
              {t('On device · up to 96 atoms', '本机计算 · 最多 96 个原子')}
            </small>
            <button disabled={busy} className="link" onClick={() => upload.current.click()}>
              <FileUp size={14} />
              {t('Load weights', '导入权重')}
            </button>
          </div>
          <input
            hidden
            type="file"
            ref={upload}
            aria-label={t('NEP89 weight file', 'NEP89 权重文件')}
            onChange={(e) => {
              const f = e.target.files[0]
              e.target.value = ''
              if (!f) return
              stop()
              setFile(f)
              setResult(null)
              fail('')
            }}
          />
          <small>
            {ready
              ? t('Verified model in memory', '已校验，模型保存在本页内存中')
              : file
                ? file.name
                : t(
                    'First run downloads 15.6 MB from GitHub. Only the model is transferred.',
                    '首次运行从 GitHub 加载 15.6 MB 权重，结构不上传。',
                  )}{' '}
            <a href={modelURL} target="_blank" rel="noreferrer">
              NEP89 · 20250409 ↗
            </a>
          </small>
          {file && !busy && (
            <button
              className="link"
              onClick={() => {
                stop()
                setFile(null)
                fail('')
              }}
            >
              {t('Use online weights', '改用在线权重')}
            </button>
          )}
        </div>
        {validation && <small role="alert">{problem(validation, t)}</small>}
        {failure && <small role="alert">{problem(failure, t)}</small>}
        {busy ? (
          <div className="row" role="status">
            <small>
              {progress < 0
                ? t('Loading and verifying NEP89…', '正在读取并校验 NEP89…')
                : t('Running', '正在计算') + ' · ' + progress}
            </small>
            <button className="outline" onClick={stop}>
              <Square size={14} />
              {t('Stop', '停止')}
            </button>
          </div>
        ) : (
          <button disabled={!!validation} className="primary" onClick={start}>
            <Play size={16} />
            {t('Run NEP89', '运行 NEP89')}
          </button>
        )}
        <PotentialReferences engine="nep89" task={task} />
      </section>
      <section className="card flow atom-inspector">
        <div className="row atom-viewhead">
          <h3>
            {formula}{' '}
            <span>
              {cell.sites.length} {t('atoms', '个原子')}
            </span>
          </h3>
          <button className="outline" onClick={() => save('POSCAR', directPOSCAR(cell))}>
            <Download size={14} />
            {t('Input POSCAR', '初始 POSCAR')}
          </button>
        </div>
        {result ? (
          <Results {...{ cell, result, onOpen, useGeometry }} />
        ) : (
          active && <AtomCrystal cell={cell} />
        )}
      </section>
    </div>
  )
}

function Results({ cell, result: r, onOpen, useGeometry }) {
  const { t } = usePP()
  const {
    frames,
    settings: { task },
    status,
  } = r
  const first = frames[0],
    last = frames.at(-1)
  const md = task === 'md'
  const [axis, setAxis] = useState(md ? 'temperature' : 'fmax')
  const [view, setView] = useState(false)
  const text = directPOSCAR({
    ...cell,
    title: 'NEP89 ' + task + ' ' + status,
    sites: cell.sites.map((s, i) => ({ ...s, frac: r.positions[i] })),
  })
  const geometry = React.useMemo(() => analyzePOSCAR(text), [text])
  const resultFile = () => new File([exportPotential(cell, r)], 'nep.json', { type: 'application/json' })
  const drift = md
    ? (Math.max(...frames.map((f) => Math.abs(f.total - first.total))) * 1000) / cell.sites.length
    : 0
  const values = [
    [t('Potential energy', '势能'), last.energy.toFixed(6) + ' eV'],
    ['Fmax', last.fmax.toFixed(5) + ' eV/Å'],
    ...(md
      ? [
          [t('Final temperature', '末态温度'), last.temperature.toFixed(1) + ' K'],
          [t('Max |ΔEtotal| / atom', '总能最大偏差 / 原子'), drift.toPrecision(3) + ' meV'],
        ]
      : task === 'relax'
        ? [['ΔE', (last.energy - first.energy).toFixed(6) + ' eV']]
        : []),
  ]
  const options = md
    ? { temperature: t('Temperature', '温度') + ' (K)', total: 'ΔEtotal (meV/atom)', energy: 'Epot (eV)' }
    : { fmax: 'Fmax (eV/Å)', energy: 'Epot (eV)' }
  return (
    <>
      <div className="row">
        <strong className={['limit', 'stalled'].includes(status) ? 'nep-warning' : 'nep-ok'}>
          {t(...outcomes[status])}
          {task !== 'single' ? ' · ' + last.step + t(' steps', ' 步') : ''}
        </strong>
        {task !== 'single' && (
          <button className="link" onClick={() => setView(!view)}>
            {view ? t('Show results', '显示结果') : t('Inspect final structure', '查看末态结构')}
          </button>
        )}
      </div>
      <dl className="atom-metrics">
        {values.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {view ? (
        <AtomCrystal cell={geometry} />
      ) : frames.length > 1 ? (
        <>
          <select
            className="nep-variable"
            aria-label={t('Plot quantity', '绘图变量')}
            value={axis}
            onChange={(e) => setAxis(e.target.value)}
          >
            {Object.entries(options).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Plot
            key={axis}
            xLabel={md ? 't (fs)' : t('Step', '优化步数')}
            yLabel={options[axis]}
            fitY
            series={[
              {
                curve: frames.map((f) => ({
                  v: f.time ?? f.step,
                  j: axis === 'total' ? ((f.total - first.total) * 1000) / cell.sites.length : f[axis],
                })),
              },
            ]}
          />
        </>
      ) : (
        <>
          {status === 'converged' && (
            <small>
              {t(
                'The input already meets the force criterion. Try the displaced example to see relaxation.',
                '初始受力已达标。可载入位移示例查看优化过程。',
              )}
            </small>
          )}
          <div className="nep-force-list">
            <table>
              <thead>
                <tr>
                  <th>{t('Site', '原子')}</th>
                  {['Fx', 'Fy', 'Fz'].map((label) => (
                    <th key={label}>{label} (eV/Å)</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.forces.map((f, i) => (
                  <tr key={i}>
                    <td>
                      {cell.sites[i].element} {i + 1}
                    </td>
                    {f.map((v, k) => (
                      <td key={k}>{v.toFixed(5)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="row nep-exports">
        <button className="outline" onClick={() => save('nep.json', resultFile(), 'application/json')}>
          <Download size={14} />
          nep.json
        </button>
        {task !== 'single' && (
          <>
            <button className="outline" onClick={() => save('CONTCAR', text)}>
              CONTCAR
            </button>
            <button className="outline" onClick={() => save('NEP89.csv', historyCSV(r), 'text/csv')}>
              CSV
            </button>
            {frames.length > 1 && (
              <button className="outline" onClick={() => save('NEP89.extxyz', trajectory(cell, r))}>
                {t('Trajectory', '轨迹')} XYZ
              </button>
            )}
          </>
        )}
      </div>
      <small>
        {t(
          'NEP89 predictions need independent validation. Verify convergence and use DFT for critical structures.',
          'NEP89 结果为模型预测。请检查收敛性，关键结构用 DFT 复核。',
        )}
        {md &&
          t(
            ' Check energy drift. A short trajectory cannot establish thermal stability.',
            ' 请检查能量漂移。短轨迹不能证明热稳定性。',
          )}
      </small>
      <div className="row">
        <button className="link" onClick={() => onOpen(resultFile())}>
          {t('Analyze forces', '受力分析')} <ArrowRight size={15} />
        </button>
        {task !== 'single' && (
          <button
            className="primary"
            onClick={() => useGeometry({ name: 'NEP89 · ' + t(...outcomes[status]), text }, true)}
          >
            {t('Load final structure', '载入末态结构')}
            <ArrowRight size={15} />
          </button>
        )}
      </div>
    </>
  )
}
