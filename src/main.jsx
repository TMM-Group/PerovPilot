import React, { useEffect, useState } from 'react'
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
  Trash2,
  ArrowUpRight,
} from 'lucide-react'
import { Logo, JV, Stack, Plot } from './visuals.jsx'
import { save, Context, usePP, readStore, writeStore, post } from './util.js'
import { planLocal, reviewSweep, report, baseline, initialDD, refs } from './pilot.js'
import { parseJV, metrics, csvHeaders } from './analyst.js'
import { analyzePOSCAR } from './atom.js'
import { mergePapers, findPapers } from './scholar.js'
import Device, { DeviceDetails, sweep, simulate } from './Device.jsx'
import Analysis from './Analysis.jsx'
import Atom from './Atom.jsx'
import Scholar, { Papers, readDocs } from './Scholar.jsx'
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
          'Run a supported task with keywords or a file. Try “Compare 300, 500 and 700 nm” or “Search papers about stability”. General questions return a planning checklist. Local routing uses rules. Optional model routing is enabled separately in Settings.',
          '通过关键词或附件执行任务，例如“比较 300、500 和 700 nm”或“检索 stability 论文”。一般问题返回研究清单。本地使用规则路由，可在设置中单独启用大模型。',
        )}
      </p>
      <h3>Scholar</h3>
      <p>
        {t(
          'Import a ShanHai RIS export, text, or a text-layer PDF with the local service. Candidate values are unverified matches with source context. Search Crossref explicitly to go online.',
          '导入山海 RIS、文本，或通过本地服务读取文字版 PDF。自动匹配的数值是带原文上下文的候选信息，需人工核对。Crossref 按需联网。',
        )}
      </p>
      <h3>Analyst</h3>
      <p>
        {t(
          'Enter one scan in volts and mA/cm². Sign is normalized. Voc and Jsc use linear interpolation. MPP maximizes the piecewise quadratic VJ product. FF and PCE are percentages. Ridge regression scales features within each training fold. Keep related cells in the same group.',
          '每次导入一条扫描曲线，单位 V 和 mA/cm²，自动统一正负号。Voc 和 Jsc 用线性插值，MPP 由分段二次功率求极值。FF 和 PCE 以百分数表示。岭回归在各折训练集内标准化，同一论文或批次建议分组验证。',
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
          'The demo uses an illustrative single diode. The stack drawing is a schematic. The independent 1D solver couples Poisson and carrier continuity with Scharfetter–Gummel fluxes under ideal selective contacts. Assumptions include a homogeneous absorber, uniform generation, equal mobilities and midgap SRH recombination. Transport layers, ions, realistic optics, hysteresis and lifetime degradation are excluded. Compare results with multiple measured light intensities before interpreting material parameters.',
          '首页使用单二极管算例，叠层图仅作示意。独立的一维求解器使用 Scharfetter–Gummel 通量，自洽求解泊松方程与载流子连续性方程。假设为均匀吸收层、均匀光生率、等迁移率、禁带中部 SRH 复合和理想选择性接触。未考虑传输层、离子、实际光场、迟滞与老化。物性分析需多光强实测数据校准。',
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
    </section>
  )
}
function Options() {
  const { api, t, python, setPython, model, setModel, clear, lang, setLang } = usePP()
  return (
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
              'Standalone mode. Use the source package and start the Python service to add PDF text extraction, a second solver and optional model planning.',
              '当前为独立版。使用源码包启动本地 Python 服务，可启用 PDF 文本提取、第二套求解器与可选大模型规划。',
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
      <label className="inline">
        <input
          type="checkbox"
          checked={model}
          disabled={!api.planner}
          onChange={(e) => setModel(e.target.checked)}
        />
        {t('Send Pilot prompts to the configured model', '发送 Pilot 输入的文字至配置的大模型')}{' '}
        {api.model || t('(not configured)', '（未配置）')}
      </label>
      <small>
        {t(
          'Model routing sends the prompt only. Configure a trusted endpoint on the server. Do not enter credentials here.',
          '大模型仅接收文本指令。请在本地服务端配置可信的模型接口，不要在页面输入密钥。',
        )}
      </small>
      <h3>{t('Local data', '本地数据')}</h3>
      <p>
        {t(
          'Recent studies and library entries, including imported values and excerpts, are stored in this browser when space permits. Export important reports separately. New study resets the working inputs but keeps recent results and the library.',
          '空间允许时，最近任务和文献保存在当前浏览器中，包含导入的数值和摘录。重要结果请另行导出。新建研究会重置工作输入并保留历史和文献库。',
        )}
      </p>
      <button className="outline" onClick={clear}>
        <Trash2 size={17} />
        {t('Clear history and imported references', '清除历史和导入的文献')}
      </button>
    </section>
  )
}
function Result({ s }) {
  const { t, visit } = usePP()
  const demo = s.kind === 'demo'
  const badges = {
    demo: t('DEMO', '示例'),
    dd: t('SIMULATED', '模拟'),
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
      {s.curve && (
        <div className={demo ? 'charts' : 'flow'}>
          <JV s={s} />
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
        <div className="card">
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
    python,
    dd,
    setDeviceRun,
    setPapers,
    papers,
    setQuery,
    notify,
    setAnalysisTab,
    setMlFile,
    setAtomFile,
    setMeasured,
    lang,
    gapHint,
  } = usePP()
  const [text, setText] = useState(''),
    [file, setFile] = useState(null),
    [busy, setBusy] = useState(false)
  async function run(prompt = text) {
    if (busy) return
    setBusy(true)
    notify('')
    try {
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw Error('10 MiB maximum')
        const name = file.name
        if (
          /\.(ris|pdf)$/i.test(name) ||
          (/\.txt$/i.test(name) && !/poscar|\bj[–-]?v\b/i.test(name + ' ' + prompt))
        ) {
          const records = await readDocs(file, api.ok)
          setPapers((old) => mergePapers(records, old))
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
            setMeasured(
              record({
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
              }),
            )
          }
        }
        setFile(null)
        setText('')
        return
      }
      const plan = model ? await post('plan', { prompt, lang }) : planLocal(prompt, lang)
      if (plan.action === 'sweep' || plan.action === 'device') {
        const params = Object.fromEntries(Object.entries(dd).map(([k, v]) => [k, Number(v)]))
        const result =
          plan.action === 'sweep'
            ? await sweep(plan.thicknesses, params, python)
            : await simulate(params, python)
        const title =
          plan.action === 'sweep'
            ? t('Thickness study', '厚度对比')
            : t('Absorber', '吸收层') + ' · ' + params.thickness_nm + ' nm'
        const follow = result.series ? reviewSweep(result, prompt, lang) : undefined
        if (follow && model) follow.steps.push(plan.summary, ...plan.steps)
        setDeviceRun(
          record({
            ...result,
            title,
            plan: follow || (model ? plan : undefined),
            prompt,
            description: [
              t(
                'Device · 1D model with current Device inputs. Only explicit thickness values in nm override the form.',
                'Device · 一维模型使用 Device 表单参数，指令中仅识别以 nm 表示的厚度。',
              ),
              gapHint,
            ]
              .filter(Boolean)
              .join(' '),
          }),
        )
      } else if (plan.action === 'scholar') {
        const q = prompt
          .replace(/(?:search|find|papers?|literature|scholar|about|检索|搜索|论文|文献|查找|关于)/gi, ' ')
          .trim()
        setQuery(q)
        record({
          kind: 'scholar',
          title: t('Local literature', '本地文献检索'),
          model: 'Scholar · ' + q,
          records: findPapers(papers, q).slice(0, 12),
          prompt,
          plan: model ? plan : undefined,
        })
      } else if (path[plan.action]) {
        if (model)
          record({ title: t('Study plan', '研究方案'), model: api.model, kind: 'plan', prompt, plan })
        setAnalysisTab(/岭回归|训练|回归|模型|机器学习|train|machine|ridge|\bml\b/i.test(prompt) ? 1 : 0)
        visit(path[plan.action])
      } else
        record({
          kind: 'plan',
          title: t('Study plan', '研究方案'),
          model: model ? api.model : t('Rules · review before use', '本地规则 · 执行前请核对'),
          plan,
          prompt,
          description: prompt,
        })
      setText('')
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="prompt">
        <textarea
          rows="2"
          maxLength="4000"
          aria-label="Pilot"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run()
          }}
          placeholder={t('What would you like to investigate?', '你希望研究什么问题？')}
        />
        <div className="row">
          {file ? (
            <button className="link" onClick={() => setFile(null)}>
              {file.name} <X size={16} />
            </button>
          ) : (
            <label className="btn plain">
              <Paperclip size={19} />
              {t('Attach file', '添加文件')}
              <input
                type="file"
                hidden
                onChange={(e) => {
                  setFile(e.target.files[0])
                  e.target.value = ''
                }}
              />
            </label>
          )}
          <button className="primary" disabled={busy} onClick={() => run()}>
            {busy ? t('Running…', '运行中…') : t('Run study', '开始研究')} <ArrowRight size={18} />
          </button>
        </div>
      </div>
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
      </div>
      <Result s={study} />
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
    [model, setModel] = useState(false),
    [python, setPython] = useState(false)
  useEffect(() => {
    if (
      ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) &&
      ['8765', '5173'].includes(location.port)
    ) {
      fetch('/api/health')
        .then((r) => r.json())
        .then(setApi)
        .catch(() => setApi({}))
    }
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
    setStudy(item)
    historyChange((old) => [item, ...old].slice(0, 12))
    return item
  }
  function reset() {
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
  function clear() {
    if (
      !window.confirm(
        t(
          'Remove all studies and imported papers from this browser?',
          '从本浏览器删除全部研究记录和导入的文献？',
        ),
      )
    )
      return
    historyChange([])
    setPapers(refs)
    reset()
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
    api,
    model,
    setModel,
    python,
    setPython,
    clear,
    visit,
    record,
    study,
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
              {model ? api.model : t('Local mode', '本地模式')}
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
                onClick={() => save('PerovPilot-report.md', report(study))}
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
