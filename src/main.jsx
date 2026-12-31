import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Sparkle,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  Atom as AtomIcon,
  Layers3,
  FileText,
  FlaskConical,
  Settings,
  Download,
  Paperclip,
  ArrowRight,
  Search,
  Menu,
  X,
  ChartSpline,
  Database,
  Network,
  Trash2,
  ArrowUpRight,
} from 'lucide-react'
import { Logo, JV, Stack, Plot } from './visuals.jsx'
import { save, Context, usePP, readStore, writeStore } from './util.js'
import { planLocal, reviewSweep, report, baseline, initialDD, refs } from './pilot.js'
import { parseJV, metrics, csvHeaders } from './analyst.js'
import { analyzePOSCAR } from './atom.js'
import { mergePapers, findPapers } from './scholar.js'
import Device, { DeviceDetails, sweep, simulate } from './Device.jsx'
import Analysis from './Analysis.jsx'
import Atom from './Atom.jsx'
import Scholar, { Papers, readDocs } from './Scholar.jsx'
import { RuntimeSettings, Activity, providerNames } from './Connections.jsx'
import { Explain, methods, Residuals } from './Models.jsx'
import { runAgents } from './agents.js'
import { Messages, transcript } from './Messages.jsx'
import { hosted, respond, route, simulationOptions } from './conversation.js'
import { studyDoc } from './knowledge.js'
import { scanStack, solveStack } from './stack.js'
import { solveTandem } from './tandem.js'
import { clearAtlas } from './atlas.js'
import notices from '../THIRD_PARTY.md?raw'
import license from '../LICENSE?raw'
import './styles.css'

const agents = [
  ['Pilot', Sparkle],
  ['Scholar', BookOpen],
  ['Analyst', ChartNoAxesColumnIncreasing],
  ['Atom', AtomIcon],
  ['Device', Layers3],
]
const path = { scholar: 'Scholar', analyst: 'Analyst', atom: 'Atom', device: 'Device' }
const ff = (x) => (Number.isFinite(x) ? x.toFixed(3) : '—')
function Help() {
  const { t } = usePP()
  return (
    <section className="card flow">
      <h3>{t('How Pilot works', 'Pilot 如何工作')}</h3>
      <p>
        {t(
          'Run a supported task with keywords or a file. Try “Compare 300, 500 and 700 nm” or “Search papers about stability”. Pilot searches Atlas, the local library and method notes. Auto mode sends harder questions and selected evidence to DeepSeek. Choose DeepSeek or Kimi in Settings for planning, specialist tool calls and iterative review.',
          '通过关键词或附件执行任务，例如“比较 300、500 和 700 nm”或“检索 stability 论文”。优先检索 Atlas、本地文献和方法说明，自动模式将复杂问题及相关依据交给 DeepSeek。在设置中选用 DeepSeek 或 Kimi 后，智能体将分解任务、调用工具，并根据复核意见迭代。',
        )}
      </p>
      <h3>Scholar</h3>
      <p>
        {t(
          'Import a ShanHai RIS export, text, or a text-layer PDF directly in the browser. Candidate values are unverified matches with source context. Search a connected ShanHai index or query Crossref online.',
          '导入山海 RIS、文本，或在浏览器读取文字版 PDF。自动匹配的数值是带原文上下文的候选信息，需人工核对。可以搜索已连接的山海索引，或按需联网检索 Crossref。',
        )}
      </p>
      <h3>Analyst</h3>
      <p>
        {t(
          'Enter one scan in volts and mA/cm². Sign is normalized. Voc and Jsc use linear interpolation. MPP maximizes the piecewise quadratic VJ product. FF and PCE are percentages. Ridge regression scales features within each training fold. Keep related cells in the same group. Compare models with out-of-fold errors. SHAP attributes predictions to input features without establishing causality.',
          '每次导入一条扫描曲线，单位 V 和 mA/cm²，自动统一正负号。Voc 和 Jsc 用线性插值，MPP 由分段二次功率求极值。FF 和 PCE 以百分数表示。岭回归在各折训练集内标准化，同一论文或批次建议分组验证。用折外预测误差比较模型。SHAP 衡量特征对预测的贡献，不代表因果关系。',
        )}
      </p>
      <h3>Atom</h3>
      <p>
        {t(
          'Prepare VASP inputs and inspect sampled gaps. Check POTCAR, convergence, exchange-correlation and spin–orbit effects independently. No jobs are submitted.',
          '生成 VASP 输入草稿并检查采样带隙。请另行核对 POTCAR、收敛性、交换关联泛函与 SOC。平台不会提交计算任务。',
        )}
      </p>
      <h3>Device</h3>
      <p>
        {t(
          'The demo uses an illustrative single diode. The stack drawing is a schematic. The independent 1D solver couples Poisson and carrier continuity with Scharfetter–Gummel fluxes under ideal selective contacts. Assumptions include a homogeneous absorber, uniform generation, equal mobilities and midgap SRH recombination. For transport layers and interface traps, switch to the heterojunction solver. Sweep both directions to explore mobile ions. Experimental J–V fitting uses an equivalent circuit. Local SimSS and ZimT require separate installation. Compare results with multiple measured light intensities before interpreting material parameters.',
          '首页使用单二极管算例，叠层图仅作示意。独立的一维求解器使用 Scharfetter–Gummel 通量，自洽求解泊松方程与载流子连续性方程。假设为均匀吸收层、均匀光生率、等迁移率、禁带中部 SRH 复合和理想选择性接触。需要考虑传输层、界面缺陷时，请切换至多层模型。通过正反扫研究离子迁移。实测 J–V 拟合采用等效电路。SimSS 和 ZimT 需要另行安装。物性分析需多光强实测数据校准。',
        )}
      </p>
      <div className="inline">
        <a target="_blank" rel="noreferrer" href="https://github.com/TMM-Group/ShanHai-Library">
          ShanHai Library ↗
        </a>
        <a target="_blank" rel="noreferrer" href="https://tmm-group.github.io/Perovskite-Atlas/">
          Perovskite Atlas ↗
        </a>
        <a target="_blank" rel="noreferrer" href="https://doi.org/10.34894/EDG5SI">
          {t('Validation dataset', '验证数据集')} ↗
        </a>
      </div>
      <details>
        <summary>{t('License and software notices', '许可与第三方软件声明')}</summary>
        <pre>{license + '\n' + notices}</pre>
      </details>
    </section>
  )
}
function Options() {
  const { api, t, python, setPython, clear, lang, setLang } = usePP()
  return (
    <div className="flow">
      <RuntimeSettings />
      <section className="card flow">
        <h3>{t('Workspace language', '工作区语言')}</h3>
        <div className="tabs">
          {['en', 'zh'].map((l) => (
            <button className={lang === l ? 'selected' : ''} onClick={() => setLang(l)} key={l}>
              {l === 'en' ? 'English' : '简体中文'}
            </button>
          ))}
        </div>
        <h3>{t('Computation', '计算设置')}</h3>
        <p>
          {api.ok
            ? t('Local Python service is connected.', '已连接本地 Python 服务。')
            : t(
                'Browser mode supports local simulations, J–V fitting and machine learning. Connect the Python service for additional tools.',
                '浏览器模式支持器件仿真、J–V 拟合及机器学习。启动本地 Python 服务可使用更多工具。',
              )}
        </p>
        <label className="inline">
          <input
            type="checkbox"
            checked={python}
            disabled={!api.ok}
            onChange={(e) => setPython(e.target.checked)}
          />
          {t('Use Python / SciPy for 1D simulations', '使用 Python / SciPy 完成一维仿真')}
        </label>
        <h3>{t('Local data', '本地数据')}</h3>
        <p>
          {t(
            'Recent studies and library entries, including imported values and excerpts, are stored in this browser when space permits. Export important reports separately. New study resets the working inputs but keeps recent results and the library.',
            '空间允许时，最近任务和文献保存在当前浏览器中，包含导入的数值和摘录。重要结果请另行导出。新建研究会重置工作输入并保留历史和文献库。',
          )}
        </p>
        <button className="outline" onClick={clear}>
          <Trash2 size={17} />
          {t('Clear studies, library and Atlas cache', '清除历史、导入的文献及 Atlas 缓存')}
        </button>
      </section>
    </div>
  )
}
function Result({ s }) {
  const { t, visit } = usePP()
  const demo = s.kind === 'demo'
  const badges = {
    demo: t('DEMO', '示例'),
    ...Object.fromEntries(
      ['dd', 'stack', 'tandem', 'hysteresis', 'simss', 'zimt'].map((k) => [k, t('SIMULATED', '模拟')]),
    ),
    jvfit: t('FITTED', '拟合'),
    sweep: t('SIMULATED', '模拟'),
    diode: t('SIMULATED', '模拟'),
    jv: t('IMPORTED', '导入'),
    scholar: 'Scholar',
    ml: 'Analyst',
    atom: 'Atom',
    plan: 'Pilot',
  }
  return (
    <section className="result">
      <div className="inline title">
        <h2>{demo ? t('Baseline cell', '基准器件') : s.title}</h2>
        <span className="badge">{badges[s.kind]}</span>
      </div>
      {!demo && <p className="muted resultnote">{s.description || s.model}</p>}
      <Activity events={s.trace} verified={s.verified} provider={s.provider} />
      {(s.curve || s.kind === 'tandem') && (
        <div className={demo ? 'charts' : 'flow'}>
          {s.curve && <JV s={s} />}
          {demo ? <Stack /> : <DeviceDetails s={s} />}
        </div>
      )}
      {demo && (
        <small className="demoNote">
          {t(
            'Single-diode example at 100 mW/cm². The layer drawing is illustrative.',
            '单二极管示例，入射功率 100 mW/cm²。器件叠层图仅作示意。',
          )}
        </small>
      )}
      {s.records && (
        <div className="card">
          <Papers items={s.records} />
          {!s.records.length && (
            <p>
              {t(
                'No local match. Search Crossref from Scholar.',
                '本地无匹配，可在 Scholar 中使用 Crossref。',
              )}
            </p>
          )}
          <button className="link" onClick={() => visit('Scholar')}>
            {t('Open library', '打开文献库')} <ArrowUpRight size={16} />
          </button>
        </div>
      )}
      {s.fit && (
        <div className="card flow">
          {(s.scores || s.fit.leaderboard) && (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Model', '模型')}</th>
                    <th>MAE</th>
                    <th>RMSE</th>
                    <th>R²</th>
                  </tr>
                </thead>
                <tbody>
                  {(s.scores || s.fit.leaderboard).map((r) => (
                    <tr key={r.method} className={r.method === s.fit.method ? 'best' : ''}>
                      <td>{t(...methods[r.method])}</td>
                      <td>{ff(r.mae)}</td>
                      <td>{ff(r.rmse)}</td>
                      <td>{ff(r.r2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h3>
            R² {ff(s.fit.r2)} · MAE {ff(s.fit.mae)} · RMSE {ff(s.fit.rmse)}
          </h3>
          <Plot
            scatter
            series={[{ curve: s.fit.actual.map((v, i) => ({ v, j: s.fit.predicted[i] })) }]}
            xLabel={t('Observed', '实测')}
            yLabel={t('Predicted', '预测')}
          />
        </div>
      )}
      {s.fit?.shap && (
        <>
          <small>
            {t(
              'History retains a sample of predictions and local explanations. Global SHAP and validation scores are from the original analysis.',
              '历史记录按需抽样保留预测点和单样本解释，全局 SHAP 和验证指标来自原分析。',
            )}
          </small>
          <Residuals fit={s.fit} />
          <Explain key={s.time} fit={s.fit} />
        </>
      )}
      {s.plan && (
        <div className="card flow">
          <h3>{s.plan.summary}</h3>
          <ol>
            {s.plan.steps.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
          <div className="inline">
            {agents.slice(1).map(([name]) => (
              <button className="outline" key={name} onClick={() => visit(name)}>
                {name} <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
        </div>
      )}
      {s.parameters && !demo && (
        <details className="card">
          <summary>{t('Inputs and provenance', '输入与来源')}</summary>
          <pre>{JSON.stringify(s.parameters, null, 2)}</pre>
        </details>
      )}
    </section>
  )
}
function Pilot() {
  const {
    t,
    visit,
    study,
    record,
    api,
    model,
    enableShanhai,
    python,
    dd,
    setDeviceRun,
    setPapers,
    papers,
    setQuery,
    notify,
    setAnalysisTab,
    mlFile,
    setMlFile,
    atomFile,
    setAtomFile,
    measured,
    setMeasured,
    lang,
    gapHint,
    turns,
    setTurns,
    history,
  } = usePP()
  const [pending, setPending] = useState(''),
    [status, setStatus] = useState(''),
    [share, setShare] = useState(false),
    [force, setForce] = useState(false)
  function add(m) {
    setTurns((old) => [...old, m].slice(-20))
  }
  function note(result, question, simulation) {
    const doc = studyDoc(result)
    add({
      question,
      source: result.provider || doc?.page || 'Scholar',
      answer: [
        result.plan?.summary,
        doc?.text || result.description,
        result.records?.map((p) => p.title).join(' · '),
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1800),
      private: true,
      simulation,
    })
  }
  const localAgent = model && model !== 'auto'

  const [text, setText] = useState(''),
    [file, setFile] = useState(null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState([])
  const controller = useRef(null)
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    setProgress([])
  }, [study])
  async function run(prompt = text) {
    if (busy) return
    prompt = prompt.trim()
    if (!prompt && !file) {
      notify(t('Ask a question or attach a file.', '请输入问题或添加文件。'))
      return
    }
    if (/sk-[a-z0-9_-]{16,}/i.test(prompt)) {
      notify(t('Remove the API key from your question.', '请从问题中移除 API 密钥。'))
      return
    }
    const replyLang = /[一-鿿]/.test(prompt) ? 'zh' : lang
    setPending(prompt || file?.name)
    setStatus('')
    const task = new AbortController()
    controller.current = task
    setBusy(true)
    setProgress([])
    notify('')
    try {
      const plan = prompt ? planLocal(prompt, lang) : {}
      const action = route(prompt, plan, turns.at(-1), force)
      if (
        localAgent &&
        prompt &&
        (!file || share) &&
        !force &&
        (file ||
          action === 'run' ||
          action === 'papers' ||
          (/训练|拟合|回归|执行|train |fit |run a study|analy[sz]e my/i.test(prompt) &&
            !force &&
            !/什么|为何|怎么|如何|what|how|why/i.test(prompt)))
      ) {
        const context = share
          ? { papers, measured, atomFile, mlFile }
          : { papers: refs, measured: null, atomFile: null, mlFile: null }
        if (file) {
          if (file.size > 10 * 1024 * 1024) throw Error('10 MiB maximum')
          const name = file.name
          if (
            /\.(ris|pdf)$/i.test(name) ||
            (/\.txt$/i.test(name) && !/poscar|\bj[–-]?v\b/i.test(name + ' ' + prompt))
          ) {
            context.papers = mergePapers(await readDocs(file, api.ok), papers)
            task.signal.throwIfAborted()
            setPapers(context.papers)
          } else {
            const raw = await file.text()
            task.signal.throwIfAborted()
            if (/poscar|contcar|\.vasp|结构|晶格/i.test(name + ' ' + prompt)) {
              analyzePOSCAR(raw)
              context.atomFile = { text: raw, name }
              setAtomFile(context.atomFile)
            } else if (/ridge|机器学习|回归|train|模型|shap|forest|boost/i.test(prompt)) {
              csvHeaders(raw)
              context.mlFile = { text: raw, name }
              setMlFile(context.mlFile)
            } else {
              const curve = parseJV(raw)
              context.measured = {
                kind: 'jv',
                title: name,
                curve,
                metrics: metrics(curve),
                model: 'Imported J–V · Pin 100 mW/cm²',
              }
              setMeasured(context.measured)
            }
          }
        }
        const result = await runAgents({
          prompt,
          lang,
          provider: model,
          shanhai: share && api.shanhai && enableShanhai,
          dd,
          python,
          sweep,
          simulate,
          ...context,
          signal: task.signal,
          onProgress: (event) => setProgress((old) => [...old, event]),
        })
        task.signal.throwIfAborted()
        const item = record({ ...result, provider: model, prompt })
        note(item, prompt)
        if (['dd', 'sweep', 'stack', 'hysteresis', 'tandem', 'jvfit'].includes(item.kind)) setDeviceRun(item)
        setFile(null)
        setText('')
        setProgress([])
        return
      }
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw Error('10 MiB maximum')
        const name = file.name
        if (
          /\.(ris|pdf)$/i.test(name) ||
          (/\.txt$/i.test(name) && !/poscar|\bj[–-]?v\b/i.test(name + ' ' + prompt))
        ) {
          const records = await readDocs(file, api.ok)
          task.signal.throwIfAborted()
          setPapers((old) => mergePapers(records, old))
          const question =
            prompt || t('What parameters are in my uploaded paper?', '我上传的论文中有哪些参数？')
          const reply = await respond({
            question,
            lang: replyLang,
            turns,
            papers: records,
            attached: true,
            studies: [],
            model,
            force,
            share,
            signal: task.signal,
            status: setStatus,
          })
          task.signal.throwIfAborted()
          add({ ...reply, private: true })
          setQuery('')
          record({
            kind: 'scholar',
            title: name,
            model: 'Scholar',
            description: t(
              'Unverified candidates. Check each source before use.',
              '候选数据待核对，请查阅原文。',
            ),
            records: records.slice(0, 12),
            prompt,
          })
        } else {
          const raw = await file.text()
          task.signal.throwIfAborted()
          if (/poscar|contcar|\.vasp|结构|晶格/i.test(name + ' ' + prompt)) {
            const c = analyzePOSCAR(raw)
            setAtomFile({ text: raw, name })
            record({
              title: c.formula,
              kind: 'atom',
              model: 'POSCAR',
              parameters: { file: name, a_b_c: c.lengths, volume: c.volume, angles: c.angles },
              description: c.formula + ' · ' + c.volume.toFixed(3) + ' Å³',
            })
            visit('Atom')
          } else if (/ridge|机器学习|回归|train|模型/i.test(prompt)) {
            csvHeaders(raw)
            setMlFile({ text: raw, name })
            setAnalysisTab(1)
            visit('Analyst')
          } else {
            const curve = parseJV(raw)
            const imported = record({
              kind: 'jv',
              title: name,
              model: 'Imported J–V · Pin 100 mW/cm²',
              curve,
              metrics: metrics(curve),
              prompt,
              description: t(
                'Assumed 100 mW/cm². Adjust input power in Analyst.',
                '假定入射功率为 100 mW/cm²，可在 Analyst 中修改。',
              ),
            })
            setMeasured(imported)
            note(imported, prompt || name)
          }
        }
        setFile(null)
        setText('')
        return
      }
      if (action === 'run') {
        const simulation = simulationOptions(prompt, turns.at(-1))
        const params = Object.fromEntries(Object.entries(dd).map(([k, v]) => [k, Number(v)]))
        const stack = { ...params, architecture: simulation?.architecture, alpha_cm: 50000 }
        if (plan.thicknesses.length === 1) stack.thickness_nm = plan.thicknesses[0]
        if (simulation && (plan.thicknesses.length > 1 || (simulation.connection && plan.thicknesses.length)))
          throw Error(t('Set separate layer thicknesses in Device.', '请在 Device 中分别指定各层厚度。'))
        const result = simulation?.connection
          ? solveTandem(simulation)
          : simulation
            ? (simulation.scan ? scanStack : solveStack)(stack)
            : plan.action === 'sweep'
              ? await sweep(plan.thicknesses, params, python)
              : await simulate(params, python)
        task.signal.throwIfAborted()
        const title = simulation
          ? result.model
          : result.series
            ? t('Thickness study', '厚度对比')
            : t('Absorber', '吸收层') + ' · ' + params.thickness_nm + ' nm'
        const item = record({
          ...result,
          title,
          plan: result.series ? reviewSweep(result, prompt, lang) : undefined,
          prompt,
          description: [
            simulation
              ? t(
                  'Device simulation with illustrative stack parameters. Check the input details below.',
                  'Device 示范参数仿真。请核对下方输入参数。',
                )
              : t(
                  '1D simulation with Device inputs. Only thicknesses in nm override the form.',
                  '采用 Device 表单参数的一维仿真，仅以 nm 指定的厚度覆盖表单。',
                ),
            gapHint,
          ]
            .filter(Boolean)
            .join(' '),
        })
        setDeviceRun(item)
        note(item, prompt, simulation || {})
      } else if (action === 'papers') {
        const q = prompt
          .replace(/(?:search|find|papers?|literature|scholar|about|检索|搜索|论文|文献|查找|关于)/gi, ' ')
          .trim()
        setQuery(q)
        const records = findPapers(papers, q).slice(0, 12)
        const item = record({
          kind: 'scholar',
          title: t('Local literature', '本地文献检索'),
          model: 'Scholar · ' + q,
          records,
          prompt,
          description: records.length + t(' matches', ' 条匹配'),
        })
        note(item, prompt)
      } else if (action === 'open')
        visit(
          path[plan.action] ||
            (/器件|device/i.test(prompt) ? 'Device' : /数据|analyst/i.test(prompt) ? 'Analyst' : 'Scholar'),
        )
      else {
        const reply = await respond({
          question: prompt,
          lang: replyLang,
          turns,
          papers,
          studies: [study, ...history.filter((x) => x.time !== study.time)],
          model,
          force,
          share,
          signal: task.signal,
          status: setStatus,
        })
        task.signal.throwIfAborted()
        add(reply)
      }
      setText('')
    } catch (e) {
      if (!task.signal.aborted) notify(e.message)
      else setProgress([])
    } finally {
      setForce(false)
      setShare(false)
      controller.current = null
      setBusy(false)
    }
  }
  return (
    <>
      <Messages busy={busy} pending={pending} status={status} retry={setText} />
      <div className="prompt" aria-busy={busy}>
        <textarea
          rows="2"
          disabled={busy}
          maxLength="1800"
          aria-label="Pilot"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && !e.shiftKey && e.key === 'Enter') {
              e.preventDefault()
              run()
            }
          }}
          placeholder={
            turns.length
              ? t('Ask a follow-up…', '继续追问…')
              : t(
                  'Ask about materials, compare Atlas devices or run a simulation…',
                  '提问、对比 Atlas 器件数据，或运行仿真…',
                )
          }
        />
        <div className="row">
          <div className="prompt-controls">
            {file ? (
              <button className="link" onClick={() => setFile(null)}>
                {file.name} <X size={16} />
              </button>
            ) : (
              <label className="btn plain">
                <Paperclip size={19} />
                {t('Attach file', '添加文件')}
                <input
                  disabled={busy}
                  type="file"
                  hidden
                  onChange={(e) => {
                    setFile(e.target.files[0])
                    e.target.value = ''
                  }}
                />
              </label>
            )}
            <button className="link engine" disabled={busy} onClick={() => visit('Settings')}>
              <Network size={17} />
              {model ? providerNames[model] : t('Set up DeepSeek / Kimi', '接入 DeepSeek / Kimi')}
            </button>
          </div>
          {busy ? (
            <button onClick={() => controller.current?.abort()}>
              <X size={16} />
              {t('Stop', '停止')}
            </button>
          ) : (
            <button className="primary" disabled={busy} onClick={() => run()}>
              {busy ? t('Running…', '运行中…') : t('Run study', '开始研究')} <ArrowRight size={18} />
            </button>
          )}
        </div>
        {model && (
          <div className="toggles">
            <label>
              <input
                type="checkbox"
                checked={force}
                disabled={busy}
                onChange={(e) => setForce(e.target.checked)}
              />
              {t('Ask the model this turn', '本轮直接问模型')}
            </label>
            <label>
              <input
                type="checkbox"
                checked={share}
                disabled={busy}
                onChange={(e) => setShare(e.target.checked)}
              />
              {t(
                'Include local excerpts and study summaries this turn',
                '本轮允许发送本地文献摘录与研究摘要',
              )}
            </label>
          </div>
        )}
        {model === 'auto' ? (
          <p className="privacy">
            {t(
              'Local search first. Difficult questions send up to five recent exchanges and selected evidence to DeepSeek. 10 requests per browser daily.',
              '优先本地检索。复杂问题会将最近最多 5 轮对话及相关依据发送至 DeepSeek。每个浏览器每天 10 次。',
            )}
          </p>
        ) : (
          model && (
            <p className="privacy">
              {file && !text.trim()
                ? t(
                    'Attachment only · import locally. Add a question for agent analysis.',
                    '仅附件会在本地导入，输入问题后可由智能体分析。',
                  )
                : t('Sends your question and tool summaries to ', '问题及工具结果摘要将发送至 ') +
                  providerNames[model] +
                  t('. Usage charges may apply.', '，可能产生调用费用。')}
            </p>
          )
        )}
      </div>
      {!file && !busy && (
        <div className="samples">
          {(turns.at(-1)?.filter
            ? [
                t('Only certified devices', '只看认证器件'),
                t('What about Voc?', '那 Voc 呢？'),
                t('Why is there a difference?', '为什么会有差异？'),
              ]
            : [
                t(
                  'Compare p-i-n and n-i-p median PCE in Atlas',
                  '比较 Atlas 中 p-i-n 和 n-i-p 的 PCE 中位数',
                ),
                t('Simulate a 2T tandem', '模拟两端叠层电池'),
                t('What is SLME?', '什么是 SLME？'),
              ]
          ).map((q) => (
            <button key={q} className="link" onClick={() => run(q)}>
              {q} ↗
            </button>
          ))}
        </div>
      )}
      <div className="shortcuts">
        <button
          disabled={busy}
          onClick={() => {
            if (file) {
              notify(t('Remove the attachment before starting a sweep.', '请先移除附件再运行扫描。'))
              return
            }
            run('Compare 300, 500 and 700 nm')
          }}
        >
          <Layers3 />
          {t('Compare thicknesses', '对比吸收层厚度')}
        </button>
        <button
          onClick={() => {
            setAnalysisTab(0)
            visit('Analyst')
          }}
        >
          <ChartSpline />
          {t('Analyze a J–V curve', '分析 J–V 曲线')}
        </button>
        <button onClick={() => visit('Scholar')}>
          <Search />
          {t('Search papers', '检索文献')}
        </button>
        <button
          onClick={() => {
            setAnalysisTab(2)
            visit('Analyst')
          }}
        >
          <Database />
          {t('Perovskite Atlas', '钙钛矿 Atlas')}
        </button>
      </div>
      {(busy && localAgent) || progress.length ? (
        <Activity events={progress} running={busy} provider={model} />
      ) : (
        (!turns.length || study.kind !== 'demo') && <Result s={study} />
      )}
    </>
  )
}
const pages = { Pilot, Scholar, Analyst: Analysis, Atom, Device, Methodology: Help, Settings: Options }
function App() {
  const [lang, langChange] = useState(() => readStore('lang', 'en')),
    t = (a, b) => (lang === 'zh' ? b : a)
  const [page, setPage] = useState('Pilot'),
    [open, setOpen] = useState(false),
    [session, setSession] = useState(0)
  const [history, historyChange] = useState(() => readStore('history', [])),
    [study, setStudy] = useState(baseline)
  const [papers, setPapers] = useState(() => readStore('papers', refs)),
    [query, setQuery] = useState('')
  const [deviceRun, setDeviceRun] = useState(baseline),
    [dd, setDD] = useState(initialDD),
    [gapHint, setGapHint] = useState('')
  const [analysisTab, setAnalysisTab] = useState(0),
    [mlFile, setMlFile] = useState(null),
    [atomFile, setAtomFile] = useState(null),
    [measured, setMeasured] = useState(null)
  const [error, notify] = useState(''),
    [api, setApi] = useState({}),
    [model, changeModel] = useState(() => (hosted && readStore('online', true) ? 'auto' : '')),
    [turns, setTurns] = useState(() => readStore('turns', [])),
    [enableShanhai, setEnableShanhai] = useState(false),
    [python, setPython] = useState(false)
  function setModel(value) {
    if (hosted) writeStore('online', value === 'auto')
    changeModel(value)
  }
  useEffect(() => {
    if (!writeStore('turns', turns))
      notify(t('Chat not saved. Browser storage full.', '存储空间不足，对话未保存。'))
  }, [turns])
  async function refresh() {
    if (
      !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) ||
      !['8765', '5173'].includes(location.port)
    )
      return
    try {
      const response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      const info = await response.json()
      if (!response.ok || !info.ok) throw Error()
      setApi(info)
      if (!info.shanhai) setEnableShanhai(false)
      setModel((old) => (info.providers?.some((p) => p.id === old) ? old : ''))
    } catch {
      setApi({})
      setEnableShanhai(false)
      setPython(false)
      setModel('')
    }
  }
  useEffect(() => {
    refresh()
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
    writeStore('lang', lang)
  }, [lang])
  useEffect(() => {
    if (!writeStore('history', history) || !writeStore('papers', papers))
      notify(
        t(
          'Browser storage unavailable or full. Export your results before leaving.',
          '浏览器存储不足或不可用，退出前请导出结果。',
        ),
      )
  }, [history, papers])
  const titles = {
    Pilot: t('Research workspace', '科研工作台'),
    Scholar: t('Scholar', '文献与知识'),
    Analyst: t('Analyst', '数据与机器学习'),
    Atom: t('Atom', '原子尺度计算'),
    Device: t('Device', '器件仿真'),
    Settings: t('Settings', '设置'),
    Methodology: t('Methodology', '方法与边界'),
  }
  function visit(p) {
    setPage(p)
    setOpen(false)
    notify('')
    window.scrollTo(0, 0)
  }
  function record(r) {
    const item = { ...r, time: new Date().toISOString() }
    if (r.fit?.shap && !r.fit.plotStride) {
      const stride = Math.ceil(r.fit.actual.length / 2500) || 1
      const keep = (_, i) => i % stride === 0
      item.fit = {
        ...r.fit,
        actual: r.fit.actual.filter(keep),
        predicted: r.fit.predicted.filter(keep),
        shap: { ...r.fit.shap, samples: r.fit.shap.samples.slice(0, 3) },
        plotStride: stride,
      }
    }
    setStudy(item)
    historyChange((old) => [item, ...old].slice(0, 12))
    return item
  }
  function reset() {
    setTurns([])
    setDD(initialDD)
    setGapHint('')
    setDeviceRun(baseline)
    setStudy(baseline)
    setMlFile(null)
    setMeasured(null)
    setAtomFile(null)
    setQuery('')
    setSession((n) => n + 1)
    setAnalysisTab(0)
    visit('Pilot')
  }
  async function clear() {
    if (
      !window.confirm(
        t(
          'Remove all studies, imported papers and the Atlas cache from this browser?',
          '从本浏览器删除全部研究记录、导入的文献和 Atlas 缓存？',
        ),
      )
    )
      return
    historyChange([])
    setEnableShanhai(false)
    setPapers(refs)
    reset()
    try {
      await clearAtlas()
    } catch {
      notify(
        t(
          'Could not clear Atlas storage. Close other tabs and try again.',
          '未能清除 Atlas 缓存，请关闭其他标签页后重试。',
        ),
      )
    }
  }
  const sendGap = (gap) => {
    setDD({ ...dd, bandgap_ev: gap })
    setGapHint(
      t(
        'Uncalibrated sampled EIGENVAL gap. Check SOC and quasiparticle corrections.',
        '未校准的 EIGENVAL 采样带隙，请检查 SOC 和准粒子修正。',
      ),
    )
    visit('Device')
  }
  const content = {
    t,
    lang,
    setLang: langChange,
    refresh,
    api,
    model,
    setModel,
    enableShanhai,
    setEnableShanhai,
    python,
    setPython,
    clear,
    visit,
    record,
    study,
    turns,
    setTurns,
    history,
    papers,
    setPapers,
    query,
    setQuery,
    deviceRun,
    setDeviceRun,
    dd,
    setDD,
    gapHint,
    setGapHint,
    analysisTab,
    setAnalysisTab,
    mlFile,
    setMlFile,
    atomFile,
    setAtomFile,
    measured,
    setMeasured,
    sendGap,
    notify,
  }
  const Page = pages[page]
  return (
    <Context.Provider value={content}>
      {open && <div className="overlay" onClick={() => setOpen(false)} />}
      <aside className={open ? 'visible' : ''}>
        <button className="brand" onClick={() => visit('Pilot')}>
          <Logo />
          PerovPilot
        </button>
        <button className="new" onClick={reset}>
          <Plus size={19} />
          {t('New study', '新建研究')}
        </button>
        <div className="navtitle">{t('AGENTS', '智能体')}</div>
        <nav>
          {agents.map(([name, I]) => (
            <button
              key={name}
              aria-current={page === name ? 'page' : undefined}
              className={page === name ? 'active' : ''}
              onClick={() => visit(name)}
            >
              <I />
              {name}
            </button>
          ))}
        </nav>
        <div className="navtitle recent">{t('RECENT', '最近研究')}</div>
        <div className="history">
          {[...history, baseline].map((s, i) => (
            <button
              key={i}
              title={s.title}
              onClick={() => {
                setStudy(s)
                visit('Pilot')
              }}
            >
              <FileText size={18} />
              <span>{s === baseline ? t('Baseline cell', '基准器件') : s.title}</span>
            </button>
          ))}
        </div>
        <footer>
          {[
            ['Methodology', FlaskConical],
            ['Settings', Settings],
          ].map(([name, I]) => (
            <button key={name} className={page === name ? 'active' : ''} onClick={() => visit(name)}>
              <I />
              {titles[name]}
            </button>
          ))}
        </footer>
      </aside>
      <main>
        <header>
          <div className="inline">
            <button className="icon mobile" aria-label="Menu" onClick={() => setOpen(true)}>
              <Menu />
            </button>
            <span className="crumb">
              {t('Workspace', '工作区')} <em>/</em>
            </span>
            <b>{page}</b>
          </div>
          <div className="inline">
            <button className="mode" onClick={() => visit('Settings')}>
              <i />
              {model ? providerNames[model] : t('Local rules', '本地规则')}
            </button>
            <div className="lang">
              <button className={lang === 'en' ? 'on' : ''} onClick={() => langChange('en')}>
                EN
              </button>{' '}
              /{' '}
              <button className={lang === 'zh' ? 'on' : ''} onClick={() => langChange('zh')}>
                中文
              </button>
            </div>
          </div>
        </header>
        <div className="workspace">
          <div className="row top">
            <h1>{titles[page]}</h1>
            {page === 'Pilot' && (
              <button
                title={t('Export report', '导出报告')}
                className="export"
                onClick={() =>
                  save(
                    'PerovPilot-report.md',
                    (turns.length ? transcript(turns) + '\n\n' : '') +
                      (study.kind === 'demo' && turns.length ? '' : report(study)),
                  )
                }
              >
                <Download size={18} />
                {t('Export report', '导出报告')}
              </button>
            )}
          </div>
          {error && (
            <div role="alert" className="notice row">
              <span>{error}</span>
              <button className="icon" onClick={() => notify('')}>
                <X size={16} />
              </button>
            </div>
          )}
          <Page key={page + session} />
        </div>
      </main>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
