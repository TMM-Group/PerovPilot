import { temporary } from './session.js'
import { SessionSettings } from './SessionControls.jsx'
import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { X, Trash2, ArrowUpRight, Copy, Check, Mail, Globe2 } from 'lucide-react'
import CurveMethods from './CurveMethods.jsx'
import Navigation from './Navigation.jsx'
import { readProjects, forgetChat, addStudy, storeStudies } from './historyProjects.js'
import {
  agents,
  agentName,
  displayTitle,
  getChats,
  saveChat,
  dropChat,
  appendTurn,
  listRecent,
  studyAgent,
} from './dialogs.js'
import { isPersonal, removeConnection } from './personalModel.js'
import { paperSummary } from './paperSummary.js'
import { JV, Stack, Plot } from './visuals.jsx'
import { save, Context, usePP, readStore, writeStore } from './util.js'
import { planLocal, reviewSweep, report, baseline, initialDD, refs } from './pilot.js'
import { parseJV, metrics, csvHeaders } from './analyst.js'
import { analyzePOSCAR } from './atom.js'
import { mergePapers, findPapers } from './scholar.js'
import Device, { DeviceDetails, sweep, simulate } from './Device.jsx'
import Analysis, { AnalysisPlot } from './Analysis.jsx'
import Atom from './Atom.jsx'
import Scholar, { Papers, readDocs } from './Scholar.jsx'
import { RuntimeSettings, Activity } from './Connections.jsx'
import { Explain, methods, Residuals } from './Models.jsx'
import { runAgents } from './agents.js'
import { Messages, Composer, transcript } from './Messages.jsx'
import { limitedToLocal, wantsOnline } from './research.js'
import { hosted, respond, route, simulationOptions } from './conversation.js'
import { studyDoc } from './knowledge.js'
import { scanStack, solveStack } from './stack.js'
import { solveTandem } from './tandem.js'
import { clearAtlas } from './atlas.js'
import notices from '../THIRD_PARTY.md?raw'
import { potentialCredits, potentialGuide } from './potentialSources.js'
import license from '../LICENSE?raw'
import './styles.css'
import './shell.css'
import './theme.css'

const path = { scholar: 'Scholar', analyst: 'Analyst', atom: 'Atom', device: 'Device' }
const ff = (x) => (Number.isFinite(x) ? x.toFixed(3) : '—')
function Help() {
  const { t } = usePP()
  return (
    <section className="card flow">
      <h3>{t('How Pilot works', '如何使用科研助手')}</h3>
      <p>
        {t(
          'Choose Research Q&A or Agent team above the logo. The menu beside Send remembers a separate choice for each mode. In Q&A, Auto may send complex questions and relevant context to DeepSeek. In Agent team, use local rules or select a tool-capable personal or Python model for planning and review. Try “Rank PCE at 300, 500 and 700 nm”.',
          '在图标上方选择「科研问答」或「智能体协同」，两种模式可在发送键旁分别选择模型。问答选择「自动」时，复杂问题和相关上下文可能发往 DeepSeek。协同默认使用本地规则，也可选择支持工具调用的个人 API 或 Python 服务模型，让模型规划任务并复核工具结果。例如「对比 300、500、700 nm 吸收层的效率并排序」。',
        )}
      </p>
      <h3>{agentName('Scholar', t)}</h3>
      <p>
        {t(
          'Import RIS, text, or a text-layer PDF directly in the browser. Candidate values are unverified matches with source context. Search a connected ShanHai index or query Crossref online.',
          '导入 RIS、文本，或在浏览器读取文字版 PDF。自动匹配的数值是带原文上下文的候选信息，需人工核对。可以搜索已连接的山海索引，或按需联网检索 Crossref。',
        )}
      </p>
      <CurveMethods />
      <h3>{agentName('Analyst', t)}</h3>
      <p>
        {t(
          'Enter one scan in volts and mA/cm². Sign is normalized. Voc and Jsc use linear interpolation. MPP maximizes the piecewise quadratic VJ product. FF and PCE are percentages. Ridge regression scales features within each training fold. Keep related cells in the same group. Compare models with out-of-fold errors. SHAP attributes predictions to input features without establishing causality.',
          '每次导入一条扫描曲线，单位 V 和 mA/cm²，自动统一正负号。Voc 和 Jsc 用线性插值，MPP 由分段二次功率求极值。FF 和 PCE 以百分数表示。岭回归在各折训练集内标准化，同一论文或批次建议分组验证。用折外预测误差比较模型。SHAP 衡量特征对预测的贡献，不代表因果关系。',
        )}
      </p>
      <h3>{agentName('Atom', t)}</h3>
      <p>
        {t(
          'Inspect structures, prepare VASP inputs, plot spectra and estimate SLME. Check POTCAR, convergence, exchange-correlation and spin–orbit effects. In ML potentials, NEP89 supports single points, fixed-cell relaxation and short molecular dynamics in your browser. Submitting external VASP, NEP or MACE jobs requires a configured local service and your confirmation.',
          '导入结构后可导出图像或生成 VASP 输入草稿。在“结果可视化”绘制能带、态密度、声子谱和光学吸收，在“SLME 预测”中估算效率上限。请核对 POTCAR、收敛性、交换关联泛函与 SOC。浏览器可用 NEP89 做单点计算、固定晶胞优化和短时分子动力学。提交外部 VASP、NEP 或 MACE 作业需配置本机服务并由用户确认。',
        )}
      </p>
      <a href={potentialGuide} target="_blank" rel="noreferrer">
        {t('ML potentials, simulation methods & citations', '机器学习势、模拟方法与引用')} ↗
      </a>
      <h3>{agentName('Device', t)}</h3>
      <p>
        {t(
          'The demo uses an illustrative single diode. The stack drawing is a schematic. The independent 1D solver couples Poisson and carrier continuity with Scharfetter–Gummel fluxes under ideal selective contacts. Assumptions include a homogeneous absorber, uniform generation, equal mobilities and midgap SRH recombination. For transport layers and interface traps, switch to the heterojunction solver. Sweep both directions to explore mobile ions. Experimental J–V fitting uses an equivalent circuit. Local SimSS and ZimT require separate installation. Compare results with multiple measured light intensities before interpreting material parameters.',
          '首页使用单二极管算例，叠层图仅作示意。独立的一维求解器使用 Scharfetter–Gummel 通量，自洽求解泊松方程与载流子连续性方程。假设为均匀吸收层、均匀光生率、等迁移率、禁带中部 SRH 复合和理想选择性接触。需要考虑传输层、界面缺陷时，请切换至多层模型。通过正反扫研究离子迁移。实测 J–V 拟合采用等效电路。SimSS 和 ZimT 需要另行安装。物性分析需多光强实测数据校准。',
        )}
      </p>
      <div className="inline">
        <a target="_blank" rel="noreferrer" href="https://github.com/TMM-Group/ShanHai-Library">
          {t('ShanHai Library', '山海文献库')} ↗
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
function Credits() {
  const { t } = usePP()
  const repo = 'https://github.com/TMM-Group/PerovPilot'
  const groups = [
    [
      t('Device data & experiments', '器件与实验数据'),
      [
        [
          'Perovskite Atlas',
          'https://tmm-group.github.io/Perovskite-Atlas/',
          t('Device tables and curves', '器件数据与实验曲线索引'),
        ],
        ['Perovskite Database Project', 'https://doi.org/10.1038/s41560-021-00941-3', 'Nature Energy · 2022'],
        [
          'NOMAD · PERLA',
          repo + '/blob/main/docs/data.md',
          t('Device data and stability series', '器件参数与稳定性记录'),
        ],
        [
          t('Cambridge J–V & EQE', '剑桥大学 J–V 与 EQE'),
          'https://doi.org/10.17863/CAM.120938',
          t(
            'D. Kim et al. · CC BY-NC 4.0 · Non-commercial only',
            'D. Kim 等 · CC BY-NC 4.0 · 仅限非商业用途',
          ),
        ],
        [
          t('Ageing dataset', '老化测试数据集'),
          'https://doi.org/10.5281/zenodo.8185883',
          t('N. T. P. Hartono et al. · CC BY 4.0', 'N. T. P. Hartono 等 · CC BY 4.0'),
        ],
      ],
    ],
    [
      t('Structures, computation & literature', '结构、计算与文献工具'),
      [
        [
          'Alexandria PBE',
          'https://alexandria.icams.rub.de/',
          t('Reference crystal structures · CC BY 4.0', '参考晶体结构 · CC BY 4.0'),
        ],
        [
          t('Perovskite and 2D libraries', '钙钛矿与二维结构库'),
          repo + '/blob/main/docs/structure-sources.md',
          t('Data sources, licensing and display presets', '数据出处、许可与显示风格'),
        ],
        [
          'MatterViz',
          'https://matterviz.org/',
          t('Structure viewer design reference', '晶体结构交互设计参考'),
        ],
        ['moyo', 'https://github.com/spglib/moyo', t('Crystal symmetry analysis', '晶体对称性与空间群分析')],
        [
          'SIMsalabim',
          'https://github.com/kostergroup/SIMsalabim',
          t('Optional local SimSS and ZimT solvers', '可选本地求解器 SimSS 和 ZimT'),
        ],
        [
          t('ShanHai Library', '山海文献库'),
          'https://github.com/TMM-Group/ShanHai-Library',
          t('Local literature index', '本地文献索引'),
        ],
        [
          'PDF.js · Crossref · Europe PMC',
          repo + '/blob/main/docs/agents.md',
          t('PDF reading, metadata and literature search', 'PDF 解析、文献元数据与在线检索'),
        ],
      ],
    ],
    ...potentialCredits(t),
  ]
  const [copied, setCopied] = useState('')
  const [oops, setOops] = useState(false)
  const email = 'gtang@bit.edu.cn'
  const platform = 'https://tmm-group.github.io/PerovPilot-Web/'
  const acknowledgement = t(
    'We acknowledge the use of PerovPilot (v0.11.0), an open-source multi-agent platform for perovskite solar cell research developed by TMM Group (' +
      platform +
      ').',
    '本研究使用了 TMM Group 开发的钙钛矿太阳能电池研究多智能体平台 PerovPilot（v0.11.0，' +
      platform +
      '）。特此致谢。',
  )
  function copyButton(key, value, label) {
    return (
      <button
        className="link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setOops(false)
            setCopied(key)
            setTimeout(() => setCopied((current) => (current === key ? '' : current)), 2000)
          } catch {
            setOops(true)
          }
        }}
      >
        {copied === key ? <Check size={15} /> : <Copy size={15} />}
        {copied === key ? t('Copied', '已复制') : label}
      </button>
    )
  }
  return (
    <div className="flow credit-page">
      <section className="card flow">
        <div className="row">
          <h2>PerovPilot</h2>
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={14} />
          </a>
        </div>
        <b>© 2026 TMM Group · MIT</b>
        <p>
          {t(
            'You may use, modify and redistribute the code, including commercially. Keep the copyright and MIT notice. Third-party code, papers, datasets, model weights and services retain their own terms.',
            '项目代码采用 MIT 许可，允许使用、修改、商用与再分发，请保留版权和许可声明。第三方代码、论文、数据集、模型权重和服务适用各自的使用条款。',
          )}
        </p>
        <p>
          {t(
            'We thank the contributors below. When publishing results, cite the original sources and document your processing steps.',
            '感谢以下项目的作者、数据提供者和开源社区。发表研究成果时，请引用实际使用的原始数据、论文与软件，并说明数据处理方法。',
          )}
        </p>
      </section>
      <section className="card flow platform-credit">
        <div className="row">
          <h3>{t('Acknowledging PerovPilot', '平台致谢')}</h3>
          {copyButton('text', acknowledgement, t('Copy text', '复制致谢语'))}
        </div>
        <small>
          {t(
            'Adjust the version for your work. For ML potentials, also cite the calculator, checkpoint and training data used.',
            '请按实际使用的版本调整。用机器学习势计算时，另请引用所用计算器、模型权重及训练数据。',
          )}
        </small>
        <blockquote>{acknowledgement}</blockquote>
        <div className="row contact-row">
          <h3>{t('Contact', '联系方式')}</h3>
          <a href={'mailto:' + email}>
            <Mail size={16} />
            {email}
          </a>
          {copyButton('email', email, t('Copy email', '复制邮箱'))}
          <a
            className="team-home"
            href="https://tmm-group.github.io/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Globe2 size={16} />
            {t('TMM Group homepage', 'TMM Group 主页')}
            <ArrowUpRight size={14} />
          </a>
        </div>
        {oops && (
          <small role="alert">
            {t('Please select and copy the text manually.', '剪贴板不可用，请选中文字复制。')}
          </small>
        )}
      </section>
      <div className="credit-grid">
        {groups.map(([name, links]) => (
          <section className="card" key={name}>
            <h3>{name}</h3>
            {links.map(([title, url, detail]) => (
              <a key={title} href={url} target="_blank" rel="noreferrer">
                <span>
                  {title} <ArrowUpRight size={13} />
                </span>
                <small>{detail}</small>
              </a>
            ))}
          </section>
        ))}
      </div>
      <section className="card flow">
        <details>
          <summary>{t('MIT license', 'MIT 许可全文')}</summary>
          <pre>{license}</pre>
        </details>
        <details>
          <summary>{t('Third-party notices', '第三方软件、字体与参考数据声明')}</summary>
          <pre>{notices}</pre>
        </details>
      </section>
    </div>
  )
}

function Options() {
  const { api, t, python, setPython, clear, lang, setLang } = usePP()
  return (
    <div className="flow">
      <RuntimeSettings />
      <section className="card flow">
        <h3>{t('Interface language', '界面语言')}</h3>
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
      </section>
      <SessionSettings
        clear={
          <button className="outline" onClick={clear}>
            <Trash2 size={17} />
            {t('Clear studies, library and Atlas cache', '清除历史、导入的文献及 Atlas 缓存')}
          </button>
        }
      />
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
    eqe: 'EQE',
    age: t('Stability', '寿命测试'),
    scholar: agentName('Scholar', t),
    ml: agentName('Analyst', t),
    atom: agentName('Atom', t),
    plan: agentName('Pilot', t),
  }
  return (
    <section className="result">
      <div className="inline title">
        <h2>{demo ? t('Baseline cell', '基准器件') : displayTitle({ ...s, study: true }, t('en', 'zh'))}</h2>
        <span className="badge">{badges[s.kind]}</span>
      </div>
      {!demo && <p className="muted resultnote">{s.description || s.model}</p>}
      <Activity events={s.trace} verified={s.verified} provider={s.provider} />
      {s.analysis && <AnalysisPlot s={s} />}
      {(s.curve || s.kind === 'tandem') && (
        <div className={demo ? 'charts' : 'flow'}>
          {demo && <JV s={s} />}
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
                '本地无匹配，可在「文献助手」中使用 Crossref。',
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
            {agents.slice(1).map((name) => (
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
function Pilot({ onBusy }) {
  const contextValue = usePP()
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
    append,
    share,
    history,
    teamModel,
    setTeamModel,
  } = contextValue
  const [pending, setPending] = useState(''),
    [status, setStatus] = useState('')
  function add(m) {
    append(m)
  }
  function note(result, question, simulation) {
    const doc = studyDoc(result)
    add({
      question,
      source: isPersonal(result.provider) ? result.agentModel : result.provider || doc?.page || 'Scholar',
      provider: result.provider,
      agent: studyAgent(result),
      studyTime: result.time,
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
  async function readPaper(file, backend = api.ok) {
    setStatus(t('File received · Parsing…', '文件导入成功 · 开始解析…'))
    const records = await readDocs(file, backend, (n, total) =>
      setStatus(t('Parsing PDF', '正在解析 PDF') + ' · ' + n + '/' + total),
    )
    setStatus(t('Parsed · ', '解析成功 · ') + records.length + t(' papers', ' 篇文献'))
    return records
  }
  const localAgent = model && model !== 'auto' && !isPersonal(model)

  // Choosing a Q&A provider is not consent to a multi-request study.
  const [team, setTeam] = useState(false)
  const mode = !team ? 'chat' : teamModel ? 'agent' : 'browser'
  function setMode(next) {
    if (next === 'browser') setTeamModel('')
    setTeam(next !== 'chat')
  }
  const [text, setText] = useState(''),
    [file, setFile] = useState(null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState([])
  const controller = useRef(null)
  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    setProgress([])
  }, [study])
  async function run(prompt = text, selectedMode = mode) {
    const inBrowser = selectedMode === 'browser'
    const explicitModel = selectedMode === 'agent'
    if (busy) return
    prompt = prompt.trim()
    if (!prompt && (!file || selectedMode !== 'chat')) {
      notify(
        selectedMode === 'chat'
          ? t('Ask a question or attach a file.', '请输入问题或添加文件。')
          : t('Describe the study to run.', '请输入要执行的研究任务。'),
      )
      return
    }
    if (/sk-[a-z0-9_-]{16,}/i.test(prompt)) {
      notify(t('Remove the API key from your question.', '请从问题中移除 API 密钥。'))
      return
    }
    const replyLang = /[一-鿿]/.test(prompt) ? 'zh' : lang
    setPending(prompt || file?.name)
    setStatus(
      selectedMode === 'agent' ? t('Planner · Preparing the study…', 'Planner · 正在规划研究任务…') : '',
    )
    const task = new AbortController()
    controller.current = task
    setBusy(true)
    setProgress([])
    notify('')
    try {
      if (explicitModel && (!teamModel || temporary))
        throw Error(t('Choose a team model first.', '请先选择协同模型。'))
      const plan = prompt && !inBrowser && !explicitModel ? planLocal(prompt, lang) : {}
      const action = inBrowser || explicitModel ? 'team' : route(prompt, plan, turns.at(-1))
      if (explicitModel && file && !share && !limitedToLocal(prompt))
        throw Error(
          t(
            'For attachments, allow local summaries in Model settings, or choose Local rules.',
            '如需使用附件，请在「模型设置」中允许发送资料摘要，或改用「本地规则」。',
          ),
        )
      if (explicitModel && limitedToLocal(prompt))
        throw Error(
          t(
            'Select Local rules beside Send to keep the task and your files on this device.',
            '请点击发送键旁的模型菜单，选择「本地规则」，在本机处理文件和任务。',
          ),
        )
      if (
        inBrowser ||
        explicitModel ||
        (localAgent &&
          prompt &&
          !limitedToLocal(prompt) &&
          !wantsOnline(prompt, turns.at(-1)) &&
          (!file || share) &&
          (file ||
            action === 'run' ||
            action === 'papers' ||
            (/训练|拟合|回归|执行|train |fit |run a study|analy[sz]e my/i.test(prompt) &&
              !/什么|为何|怎么|如何|what|how|why/i.test(prompt))))
      ) {
        const context =
          share || inBrowser
            ? { papers, measured, atomFile: atomFile?.nonPeriodic ? null : atomFile, mlFile }
            : { papers: refs, measured: null, atomFile: null, mlFile: null }
        if (file) {
          if (file.size > 10 * 1024 * 1024) throw Error('10 MiB maximum')
          const name = file.name
          if (
            /\.(ris|pdf)$/i.test(name) ||
            (/\.txt$/i.test(name) &&
              !/poscar|contcar|[ji][–−-]?v\b|训练|train|regression|回归/i.test(name + ' ' + prompt))
          ) {
            context.papers = mergePapers(await readPaper(file, !inBrowser && api.ok), papers)
            task.signal.throwIfAborted()
            setPapers(context.papers)
          } else {
            const raw = await file.text()
            task.signal.throwIfAborted()
            if (!/\.(csv|tsv)$/i.test(name) && /poscar|contcar|\.vasp|结构|晶格/i.test(name + ' ' + prompt)) {
              analyzePOSCAR(raw)
              context.atomFile = { text: raw, name }
              setAtomFile(context.atomFile)
            } else if (
              /ridge|机器学习|回归|训练|\bcsv\b|train|模型|shap|forest|boost/i.test(prompt) &&
              !/[ji][–−-]?v\b/i.test(prompt)
            ) {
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
        const provider = inBrowser ? 'browser' : explicitModel ? teamModel : model
        const result = await runAgents({
          prompt,
          lang: replyLang,
          provider,
          shanhai: !inBrowser && share && api.shanhai && enableShanhai,
          dd,
          python: !inBrowser && python,
          sweep,
          simulate,
          ...context,
          signal: task.signal,
          onProgress: (event) => {
            setStatus('')
            setProgress((old) => [...old, event])
          },
        })
        task.signal.throwIfAborted()
        const item = record({ ...result, provider, prompt })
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
          (/\.txt$/i.test(name) &&
            !/poscar|contcar|[ji][–−-]?v\b|训练|train|regression|回归/i.test(name + ' ' + prompt))
        ) {
          const records = await readPaper(file)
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
            share,
            signal: task.signal,
            status: setStatus,
          })
          task.signal.throwIfAborted()
          setQuery('')
          const saved = record({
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
          const doc = records[0]
          add({
            ...reply,
            agent: 'Scholar',
            studyTime: saved.time,
            question: prompt ? name + ' · ' + prompt : name,
            paperTitle: doc?.title || name,
            answer: doc && !reply.provider ? paperSummary(doc, replyLang, prompt) : reply.answer,
            private: true,
          })
        } else {
          const raw = await file.text()
          task.signal.throwIfAborted()
          if (!/\.(csv|tsv)$/i.test(name) && /poscar|contcar|\.vasp|结构|晶格/i.test(name + ' ' + prompt)) {
            const c = analyzePOSCAR(raw)
            setAtomFile({ text: raw, name })
            const item = record({
              title: c.formula,
              kind: 'atom',
              model: 'POSCAR',
              parameters: { file: name, a_b_c: c.lengths, volume: c.volume, angles: c.angles },
              description: c.formula + ' · ' + c.volume.toFixed(3) + ' Å³',
            })
            note(item, prompt || name)
            visit('Atom')
          } else if (/ridge|机器学习|训练|回归|train|模型/i.test(prompt) && !/[ji][–−-]?v\b/i.test(prompt)) {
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
                '假定入射功率为 100 mW/cm²，可在「数据分析」中修改。',
              ),
            })
            setAnalysisTab(0)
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
                  '「器件仿真」示范参数仿真。请核对下方输入参数。',
                )
              : t(
                  '1D simulation with Device inputs. Only thicknesses in nm override the form.',
                  '采用「器件仿真」表单参数的一维仿真，仅以 nm 指定的厚度覆盖表单。',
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
          papers: study.records?.length ? mergePapers(study.records, papers) : papers,
          studies: [study, ...history.filter((x) => !x.thread && x.time !== study.time)],
          model,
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
      controller.current = null
      setBusy(false)
    }
  }
  return (
    <>
      <Messages
        mode={mode}
        setMode={setMode}
        localAgent={!!teamModel}
        run={file ? (q) => setText(q) : run}
        busy={busy}
        pending={pending}
        status={status}
        retry={setText}
        Result={Result}
      >
        {busy && progress.length > 0 && (
          <Activity events={progress} running={busy} provider={team ? teamModel || 'browser' : model} />
        )}
      </Messages>
      <Context.Provider
        value={
          team
            ? { ...contextValue, teamSettings: true, model: teamModel, setModel: setTeamModel }
            : contextValue
        }
      >
        <Composer
          mode={mode}
          setMode={setMode}
          localAgent={!!teamModel}
          text={text}
          setText={setText}
          file={file}
          setFile={setFile}
          busy={busy}
          run={run}
          stop={() => controller.current?.abort()}
        />
      </Context.Provider>
    </>
  )
}
const pages = {
  Pilot,
  Scholar,
  Analyst: Analysis,
  Atom,
  Device,
  Methodology: Help,
  Settings: Options,
  Credits,
}
function App() {
  const [lang, langChange] = useState(() => readStore('lang', 'en')),
    t = (a, b) => (lang === 'zh' ? b : a)
  const [pilotBusy, setPilotBusy] = useState(false)
  const [page, setPage] = useState('Pilot'),
    [session, setSession] = useState(0)
  const [projects, setProjects] = useState(() => readProjects(readStore('historyProjects', null)))
  // A tool call can finish after the user has reorganised the sidebar.
  const currentProjects = useRef(projects)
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
    [model, changeModel] = useState(() => (!temporary && hosted && readStore('online', true) ? 'auto' : '')),
    [teamModel, setTeamModel] = useState(''),
    [chats, changeChats] = useState([]),
    [ready, setReady] = useState(false),
    [active, setActive] = useState(() => readStore('activeChat', null) || crypto.randomUUID()),
    [share, setShare] = useState(false),
    [enableShanhai, setEnableShanhai] = useState(false),
    [python, setPython] = useState(false)
  function setModel(value) {
    if (temporary) return
    if (hosted && !isPersonal(value)) writeStore('online', value === 'auto')
    changeModel(value)
  }
  function forgetModel(id) {
    removeConnection(id)
    changeModel((old) => (old === id ? '' : old))
    setTeamModel((old) => (old === id ? '' : old))
  }
  // A response can finish after a rename or deletion in the sidebar.
  const jumpTo = useRef(null)
  const currentChats = useRef(chats)
  currentChats.current = chats
  const recents = listRecent(chats, history)
  const turns = chats.find((x) => x.id === active)?.turns || []
  const origin = history.find((x) => x.time === active)
  const linked = history.find((x) => x.thread === active || x.time === active) || baseline
  useEffect(() => {
    getChats(lang)
      .then((all) => {
        changeChats(all)
        if (readStore('activeChat', null) === null && all[0]?.id === 'legacy') {
          setActive('legacy')
          saveChat(all[0])
        }
        setReady(true)
      })
      .catch(() => setReady(true))
  }, [])
  useEffect(() => {
    if (ready) writeStore('activeChat', active)
  }, [ready, active])
  function persist(items, changed) {
    changeChats(items)
    saveChat(changed).then((ok) => {
      if (!ok) notify(t('Storage full. Export your chat.', '存储已满，请导出对话。'))
    })
  }
  function append(m) {
    const items = appendTurn(currentChats.current, active, m, lang, undefined, origin)
    persist(items, items[0])
  }
  function select(item, index) {
    jumpTo.current = index
    setActive(item.id)
    setStudy(history.find((x) => x.time === item.id || x.thread === item.id) || baseline)
    setSession((n) => n + 1)
    visit('Pilot')
  }
  function rename(item, title) {
    const changed = { ...(chats.find((c) => c.id === item.id) || item), title, manual: true }
    if (changed.turns)
      persist(
        chats.map((c) => (c.id === item.id ? changed : c)),
        changed,
      )
    if (item.study || history.some((x) => x.time === item.id))
      historyChange((old) => old.map((s) => (s.time === item.id ? { ...s, title, manual: true } : s)))
  }
  function organize(next) {
    if (!writeStore('historyProjects', next)) {
      notify(
        t(
          'Browser storage is unavailable or full. The change could not be saved.',
          '浏览器存储空间不足或不可用，本次更改未保存。',
        ),
      )
      return false
    }
    currentProjects.current = next
    setProjects(next)
    return true
  }
  function remove(item) {
    organize(forgetChat(currentProjects.current, item.id))
    dropChat(item.id).then((ok) => {
      if (!ok) notify(storageFailure())
    })
    changeChats((old) => old.filter((x) => x.id !== item.id))
    historyChange((old) => old.filter((x) => x.thread !== item.id && x.time !== item.id))
    if (active === item.id) reset()
  }
  async function refresh() {
    if (temporary) return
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
      const available = (old) => (isPersonal(old) || info.providers?.some((p) => p.id === old) ? old : '')
      changeModel(available)
      setTeamModel(available)
    } catch {
      setApi({})
      setEnableShanhai(false)
      setPython(false)
      changeModel((old) => (isPersonal(old) ? old : ''))
      setTeamModel((old) => (isPersonal(old) ? old : ''))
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
    const stored = storeStudies(history, currentProjects.current, (rows) => writeStore('history', rows))
    if (!writeStore('papers', papers) || stored === 'full')
      notify(
        t(
          'Browser storage unavailable or full. Export your results before leaving.',
          '浏览器存储不足或不可用，退出前请导出结果。',
        ),
      )
    else if (stored === 'reduced')
      notify(
        t(
          'Storage is low. Older unfiled results are available only until you leave. Export them or add them to a project.',
          '存储空间不足，部分未归档的较早记录只能在本次访问中查看。请及时导出或移入项目。',
        ),
      )
  }, [history, papers, projects])
  const titles = {
    ...Object.fromEntries(agents.map((name) => [name, agentName(name, t)])),
    Credits: t('Credits & license', '版权与致谢'),
    Settings: t('Settings', '设置'),
    Methodology: t('Methods & guide', '方法说明'),
  }
  function visit(p) {
    setPage(p)

    notify('')
    window.scrollTo(0, 0)
  }
  function record(r) {
    const item = {
      ...r,
      agent: page === 'Pilot' ? studyAgent(r) : page,
      time: new Date().toISOString(),
      thread: page === 'Pilot' ? active : undefined,
    }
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
    historyChange((old) => addStudy(item, old, currentProjects.current))
    return item
  }
  function reset() {
    setActive(crypto.randomUUID())
    setStudy(baseline)
    setSession((n) => n + 1)
    visit('Pilot')
  }
  function resetTools() {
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
  function storageFailure() {
    return t(
      'Could not confirm deletion in browser storage. Close other PerovPilot tabs and clear site data before sharing this computer.',
      '无法确认浏览器记录已删除。共用电脑前请关闭其他 PerovPilot 标签页，并清除本站数据。',
    )
  }
  async function clear() {
    if (temporary) return
    if (
      !window.confirm(
        t(
          'Remove all conversations, project folders, studies, imported papers and the Atlas cache from this browser?',
          '从本浏览器删除全部对话、项目文件夹、研究记录、导入的文献和 Atlas 缓存？',
        ),
      )
    )
      return
    const cleared = await dropChat()
    try {
      sessionStorage.removeItem('perovpilot.compute.v1')
    } catch {}
    changeChats([])
    resetTools()
    setShare(false)
    historyChange([])
    organize(readProjects(null))
    setEnableShanhai(false)
    setPapers(refs)
    reset()
    if (!cleared) notify(storageFailure())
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
    teamModel,
    setTeamModel,
    forgetModel,
    enableShanhai,
    setEnableShanhai,
    python,
    setPython,
    clear,
    visit,
    record,
    active,
    jumpTo,
    study: page === 'Pilot' ? linked : study,
    turns,
    append,
    share,
    setShare,
    origin,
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
      <Navigation
        {...{ page, titles, active, recents, select, reset, rename, remove, projects, organize }}
        pilotBusy={pilotBusy}
        hasReport={!!turns.length || linked !== baseline}
        exportReport={() =>
          save(
            'PerovPilot-report.md',
            [turns.length && transcript(turns), linked !== baseline && report(linked)]
              .filter(Boolean)
              .join('\n\n'),
          )
        }
      >
        {error && (
          <div role="alert" className="notice row">
            <span>{error}</span>
            <button className="icon" aria-label={t('Close', '关闭')} onClick={() => notify('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {ready && <Page key={page + session} onBusy={setPilotBusy} />}
      </Navigation>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
