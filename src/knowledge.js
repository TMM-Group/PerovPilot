// Compact bilingual answers are also evidence for free-form follow-ups.
// Each entry is scoped to the corresponding PerovPilot module.
import { paperSummary } from './paperSummary.js'
import { isPotentialQuestion, potentialGuide } from './potentialSources.js'
import { rankDocs, numerical } from './retrieval.js'
const cards = [
  [
    'Pilot',
    /^(你好|您好|hello|hi|help|你是谁|你能做什么|你有哪些功能|你知道什么|怎么用|功能介绍|what can you do)[!！ .?？]*$/i,
    'Ask about perovskite cells or run a study. Try “Compare median PCE of p-i-n and n-i-p in Atlas”, then “Only 2020”. I can also look up imported papers, explain VASP inputs or simulate a two-terminal tandem.',
    '可以直接问钙钛矿光伏问题，或交给我做研究。试试“比较 Atlas 中 p-i-n 和 n-i-p 的 PCE 中位数”，接着问“只看 2020 年呢”。我也能查导入的论文、解释 VASP 输入和模拟两端叠层。',
  ],
  [
    'Analyst',
    /数据库有哪些|有哪些.*数据|哪些.*数据库|atlas.*(介绍|来源|收录|包含|哪些|sources|coverage|datasets)|what.*atlas|perovskite database project|数据来源|剑桥|cambridge|ageing dataset|perla.*稳定性/i,
    'Atlas combines Perovskite Database Project, NOMAD and PERLA device records. In Analyst, open Perovskite Atlas for device filters, DOI groups and model training. Curves include Cambridge J–V and EQE, ageing MPPT and PERLA stability. Different protocols require separate comparisons.',
    'Atlas 器件表整合了 Perovskite Database Project、NOMAD 和 PERLA。进入「数据分析」的「文献数据」 可筛选器件、按 DOI 分组并训练模型。曲线包括剑桥 J–V 和 EQE、老化实验 MPPT 及 PERLA 稳定性记录。不同测试协议应分开比较。',
  ],
  [
    'Device',
    /p[- ]?i[- ]?n|n[- ]?i[- ]?p|倒置|正置|反式|传输层|ETL|HTL/i,
    'From the illuminated side, p-i-n has a hole-selective contact, absorber and electron-selective contact. n-i-p reverses this order. Keep optical generation, contacts and thickness comparable when switching orientation. Use the Device multilayer solver to vary interface defects and offsets separately.',
    '按入光方向，倒置 p-i-n 依次为空穴选择层、吸收层、电子选择层，正置 n-i-p 的选择层顺序相反。比较时要控制光生分布、接触和厚度。「器件仿真」多层模型可分别调整界面缺陷和能带偏移。',
  ],
  [
    'Device',
    /叠层|串联子电池|电流匹配|tandem|[24]t\b/i,
    'In 2T the subcells carry the same current, so add voltages at a common J and find the maximum of J·V. A 4T stack has separate circuits, so add the two maximum powers under the split spectrum. There is no unique total 4T J–V curve.',
    '两端叠层（2T）中子电池串联，需在相同电流密度下相加电压，再求 J·V 的最大值。四端（4T）各自工作，在分配光谱后相加两个子电池的最大功率，因此没有唯一的总 J–V 曲线。',
  ],
  [
    'Device',
    /离子迁移|迟滞|滞后|hysteresis|ion migration|扫速/i,
    'Mobile ionic charge can reshape the field during a scan. In Device compare forward and reverse sweeps at the same scan rate, then vary the rate and initial conditions. Also check interfaces and measurement delays before attributing hysteresis to ions.',
    '可移动离子在扫描期间重新分布，会改变内建电场。可在「器件仿真」中先按同一扫速比较正反扫，再改变扫速和初始条件。归因前也要检查界面复合及仪器延时。',
  ],
  [
    'Analyst',
    /开路电压|短路电流|填充因子|\b(?:pce|voc|jsc|ff|mpp)\b|转换效率|光电效率|[ij][-–]?v.*曲线/i,
    'Jsc is the current density at zero voltage. Voc is the zero-current crossing. FF = Pmax / |Voc·Jsc| and PCE = Pmax / Pin. Multiply fractions by 100 for %. Analyst interpolates the crossings and finds the maximum of V·J on each segment. Convert I to J using active area.',
    'Jsc 是零电压处的电流密度，Voc 是电流为零时的电压。FF = Pmax / |Voc·Jsc|，PCE = Pmax / Pin，换成百分数需乘 100。「数据分析」通过插值求交点，在每段上求 V·J 最大值。若输入为电流 I，先除以有效面积换成 J。',
  ],
  [
    'Analyst',
    /shap|机器学习|交叉验证|模型训练|回归模型|machine learning|cross.validation/i,
    'In Analyst, select a numeric target and predictors known before measurement. Group folds by DOI or batch to limit leakage. Compare out-of-fold MAE, RMSE and R². SHAP explains the fitted prediction relative to its baseline. Correlated features can share attribution and the sign alone does not establish causality.',
    '在「数据分析」选择数值目标和实测前可知的特征，按 DOI 或批次分组交叉验证，比较折外 MAE、RMSE 和 R²。SHAP 给出各特征相对基线对模型预测的贡献。相关特征可能分摊贡献，正负号不能证明因果。',
  ],
  [
    'Analyst',
    /t80|mppt|寿命|稳态跟踪|稳定性|retention|stability/i,
    'T80 is the time when efficiency reaches 80% of a stated baseline. Document illumination, temperature, humidity, encapsulation, MPPT and the choice of initial or stabilized PCE. If it never crosses the threshold, report a right-censored duration.',
    'T80 是效率衰减到所选基准 80% 的时间。需说明初始或稳定后的基准、光照、温湿度、封装和 MPPT 条件。测试结束仍未越过阈值的记录应按右删失处理。',
  ],
  [
    'Atom',
    /slme|极限效率|吸收系数|spectroscopic limited/i,
    'SLME combines energy-dependent absorption, film thickness, the fundamental gap and the lowest allowed direct gap in a detailed-balance model. In Atom supply optical data and check both gaps and thickness. A band gap alone is insufficient. This is an absorber limit, not a measured device efficiency.',
    'SLME 在详细平衡模型中引入吸收谱、膜厚、基本带隙与最低允许直接跃迁能。可在「晶体计算」导入光学结果，核对两个能隙和膜厚。仅凭一个带隙无法确定 SLME，计算值是吸收层效率上限，不能当作器件实测效率。',
  ],
  [
    'Atom',
    /vasp|kpoints|kspacing|incar|poscar|dft|晶体|建模|第一性原理|outcar|eigenval/i,
    'Use Atom to search Alexandria or load a structure file, inspect its geometry and download VASP inputs. Choose KPOINTS or KSPACING. Remove old KPOINTS when using KSPACING. Supply licensed POTCAR locally in the POSCAR species order, check convergence and upload results for plots.',
    '在「晶体计算」中查 Alexandria 或导入 CIF、POSCAR 等结构文件，查看晶胞并下载 VASP 输入。KPOINTS 与 KSPACING 二选一，使用后者时移走旧 KPOINTS。请在本地按 POSCAR 元素顺序配好授权 POTCAR、验证收敛性，算完再导入结果画图。',
  ],
  [
    'Scholar',
    /pdf|ris\b|山海|shanhai|scholar|曲线重构|提取.*参数|digitiz/i,
    'Open a text PDF or an RIS export in Scholar. Check each extracted candidate against its page. Verify units, scan direction and the device identity. A curve reconstructed from scalar metrics is approximate. Calibrate axes for a figure and send the checked trace to Analyst.',
    '在「文献助手」打开文字版 PDF 或 RIS，按页核验器件、工艺和结构候选值，确认单位、扫向与样品对应关系。仅靠标量重构的曲线属于近似。可对原图标定坐标，再把核对后的曲线传给「数据分析」。',
  ],
  [
    'Device',
    /simsalabim|simss|zimt|异质结|漂移扩散|多层/i,
    'Device has a browser drift–diffusion solver for multilayer stacks with interface traps. The separate SIMsalabim adapter requires a local installation of SimSS for steady states or ZimT for transients. Compare all boundary conditions before comparing curves.',
    '「器件仿真」的浏览器漂移扩散模型可设置多层结构及界面陷阱。独立的 SIMsalabim 接口需在本机安装稳态 SimSS 或瞬态 ZimT。比较两套曲线前，应统一各层参数和边界条件。',
  ],
]
export function guide(q, lang) {
  if (isPotentialQuestion(q)) {
    return {
      title: lang === 'zh' ? '晶体计算 · 机器学习势与引用' : 'Atom · ML potentials & citations',
      page: 'Atom',
      url: potentialGuide,
      text:
        lang === 'zh'
          ? '进入「晶体计算 → VASP 与机器学习势 → 机器学习势」。浏览器可用 NEP89（Liang 等，2026）对不超过 96 个原子的周期晶胞做单点能与力、固定晶胞结构优化或短时 NVE 分子动力学。校验权重后在本机计算。配置 Python 后可用自己的 NEP 或 MACE 势做单点计算。请核对适用范围、收敛性及能量漂移，引用实际模型及训练数据。'
          : 'In Atom → VASP & ML potentials → ML potentials, load NEP89 (Liang et al., 2026) for energy and forces, fixed-cell relaxation or short NVE molecular dynamics in periodic cells of up to 96 atoms. Local Python profiles also support single points with your own NEP or MACE checkpoints. Check model coverage, convergence and energy drift. Cite the actual model and training data.',
    }
  }
  const item = cards.find(([, re]) => re.test(q))
  return item && { title: item[0], text: item[lang === 'zh' ? 3 : 2], page: item[0] }
}
export function paperDocs(papers, lang = 'en') {
  return papers.map((p) => ({
    title: (p.title || p.doi || 'Scholar').slice(0, 200),
    page: 'Scholar',
    text:
      p.evidence?.some((e) => e.group) && p.title
        ? paperSummary(p, lang).slice(p.title.length).trim().slice(0, 1400)
        : [
            p.year,
            p.doi,
            ...Array.from(
              new Set(
                (p.evidence || []).map((e) =>
                  [e.field, e.value, e.unit, e.page ? 'p.' + e.page : ''].join(' '),
                ),
              ),
            ).slice(0, 14),
            (p.abstract || '').slice(0, 700),
          ]
            .filter(Boolean)
            .join(' · '),
    url: /^10\.\d+\//.test(p.doi) ? 'https://doi.org/' + encodeURI(p.doi) : undefined,
    private: p.source !== 'Reference' || !!p.abstract || !!p.evidence?.length,
  }))
}
export function studyDoc(s) {
  if (!s || ['demo', 'plan', 'scholar'].includes(s.kind)) return null
  const values = (m) =>
    m
      ? Object.entries({
          PCE: [m.pce, '%'],
          Voc: [m.voc, ' V'],
          Jsc: [m.jsc, ' mA/cm²'],
          FF: [m.ff, '%'],
          Pin: [m.pin, ' mW/cm²'],
        })
          .filter(([, a]) => Number.isFinite(a[0]))
          .map(([k, [v, u]]) => k + ' ' + numerical(v) + u)
          .join(' · ')
      : ''
  return {
    page: s.kind === 'atom' ? 'Atom' : s.fit || ['jv', 'eqe', 'age'].includes(s.kind) ? 'Analyst' : 'Device',
    title: s.title,
    private: true,
    text: [
      s.model,
      s.description,
      values(s.metrics),
      s.series?.map((r) => r.parameters?.thickness_nm + ' nm ' + values(r.metrics)).join('\n'),
      s.fit &&
        'R² ' + numerical(s.fit.r2) + ' · MAE ' + numerical(s.fit.mae) + ' · RMSE ' + numerical(s.fit.rmse),
      s.kind === 'atom' && JSON.stringify(s.parameters),
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1100),
  }
}
export function docMatches(q, papers, studies, lang) {
  const docs = paperDocs(papers, lang)
  const studiesDocs = studies.map(studyDoc).filter(Boolean)
  const latest = studiesDocs[0]
  const local =
    /我的|本次|刚才|当前的?(?:研究结果|仿真结果|模拟结果|这次测量)|上传|上次|这篇|该文|这条|这个结果|这组|论文中|我的文献|my |this result|uploaded|my paper|previous study|current (?:study|simulation|measurement|result)/i.test(
      q,
    )
  const doc = guide(q, lang)
  const ranked = rankDocs(q, docs, 4)
  const paper = /文献|论文|pdf|paper|scholar|文章/i.test(q)
  const candidate = paper ? docs.find((d) => d.private) : latest
  const selected = local && candidate ? [candidate] : []
  return [...new Set([...selected, ...(doc ? [doc] : []), ...ranked, ...rankDocs(q, studiesDocs, 2)])].slice(
    0,
    5,
  )
}
