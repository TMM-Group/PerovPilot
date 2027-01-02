// Explicit, deterministic workflows. The browser planner cannot fall through to chat,
// sync a dataset, read the local full-text index or launch an external solver.
import { isPotentialQuestion } from './potentialSources.js'
import { planLocal, thicknessSeries } from './pilot.js'

export function browserExamples(lang = 'en') {
  return lang === 'zh'
    ? [
        '查找“simulation”文献，比较 300、500、700 nm 吸收层的 PCE 并排序。',
        '检查示例 POSCAR，查找“perovskite”文献并比较 400、600 nm 器件效率。',
        '拟合我的 J–V 曲线，并与当前器件仿真的效率对比。',
      ]
    : [
        'Find papers on “simulation” and rank PCE at 300, 500 and 700 nm.',
        'Inspect the example POSCAR, find “perovskite” papers and compare 400 and 600 nm devices.',
        'Fit my J–V curve and compare its PCE with the current device simulation.',
      ]
}

export const exampleRequested = (prompt) =>
  /(?:示例|example|demo)\s*POSCAR|POSCAR\s*(?:示例|example|demo)/i.test(prompt.normalize('NFKC'))

export function browserPlan(prompt, t) {
  const tasks = []
  const add = (agent, task, tool, args = {}, depends_on = []) =>
    tasks.push({ agent, task, tool, args, depends_on })

  // Quoted keywords are literal data. They never activate a simulation or file read.
  const q = prompt.normalize('NFKC')
  const keywords = [...q.matchAll(/["“「‘]([^"”」’\n]+)["”」’]/gu)]
  const match = keywords[0] || q.match(/10\.\d{4,9}\/[^\s，。;,]+/i)
  const query = match?.[1]?.trim() || match?.[0]?.replace(/\.$/, '')
  if (keywords.length > 1 || query?.length > 160)
    throw Error(t('Enter one search term up to 160 characters.', '请指定一个不超过 160 字的检索词。'))
  const goal = match ? q.slice(0, match.index) + ' ' + q.slice(match.index + match[0].length) : q
  if (
    isPotentialQuestion(goal) ||
    /\b(?:vasp|dft|qe|lammps|slme|neb|soc|scf|gpu)\b|提交任务|能带|态密度|结构弛豫|计算带隙|band ?structure|ab initio/i.test(
      goal,
    )
  )
    throw Error(
      t(
        'Use Atom for electronic structure or force-field jobs. This team cannot submit jobs.',
        '电子结构和力场任务请进入「晶体计算」。智能体协同不会提交计算作业。',
      ),
    )

  const atlas = /atlas|器件数据库/i.test(goal)
  const papers =
    /文献|论文|文章|papers?|literature|scholar|doi/i.test(goal) ||
    (!!query && !atlas && /search|find|搜索|检索|查询|查找/i.test(goal))
  const train = /训练|回归|机器学习|\b(?:train|regression|shap)\b|machine learning/i.test(goal)
  const csv = /csv|训练表/i.test(goal) && !/[ji][–−-]?v\b/i.test(goal)
  const crystal = /POSCAR|CONTCAR|晶格|晶胞|晶体结构|晶体计算|检查结构|\b(?:crystal|lattice|atom)\b/i.test(
    goal,
  )
  const thickness = /(?:\d\s*(?:nm|纳米)|膜厚|厚度|thickness)/i.test(goal)
  const device =
    thickness ||
    /器件模拟|模拟器件|仿真|模拟值|模拟效率|漂移扩散|simulate|device simulation|drift.diffusion/i.test(goal)
  const fit = /拟合|\bfit(?:ting)?\b/i.test(goal)
  const measured =
    /[ji][–−-]?v\b|实测曲线|测量曲线|measured curve|(?:实测|测量|实验|measured).{0,6}(?:效率|PCE)/i.test(
      goal,
    ) &&
    (!device ||
      fit ||
      /我的|实验|导入|上传|实测|测量|\b(?:my|measured|imported|uploaded|experimental)\b/i.test(goal))

  let atomID
  if (crystal) {
    const example = exampleRequested(goal)
    atomID = add(
      'Atom',
      example
        ? t('Inspect the example CsPbI₃ POSCAR', '检查 CsPbI₃ 示例 POSCAR')
        : t('Inspect the loaded POSCAR', '检查已载入的 POSCAR'),
      'inspect_structure',
      example ? { example } : {},
    )
  }
  if (papers) {
    if (atomID && !query) {
      add(
        'Scholar',
        t('Find local papers using the formula from Atom', '按晶体计算给出的化学式检索本地文献'),
        'search_papers',
        { structure_id: atomID },
        [atomID],
      )
    } else {
      const keyword =
        query ||
        goal.match(/\b(?:simulation|perovskite|stability|ageing|hysteresis|efficiency|additives)\b/i)?.[0]
      if (!keyword)
        throw Error(
          t(
            'Put one paper keyword in quotes, e.g. “simulation”.',
            '请用引号标注文献关键词，例如“simulation”。',
          ),
        )
      add('Scholar', t('Find local papers matching ', '检索本地文献关键词 ') + keyword, 'search_papers', {
        query: keyword,
      })
    }
  }
  if (atlas) {
    const filter = { query: query || '' }
    const source = add(
      'Scholar',
      t('Count cached Atlas records', '检索 Atlas 缓存记录') + (query ? ' · ' + query : ''),
      'search_atlas',
      filter,
    )
    if (train && !csv)
      add(
        'Analyst',
        t('Train PCE models on these records, grouped by DOI', '按 DOI 分组，在匹配记录中训练效率模型'),
        'train_atlas',
        filter,
        [source],
      )
  }
  if (csv || (train && !atlas))
    add(
      'Analyst',
      t('Compare models using the default CSV columns', '使用训练表默认列对比回归模型'),
      'train_csv',
    )
  const measuredID =
    measured &&
    add(
      'Analyst',
      fit
        ? t('Fit the imported J–V scan', '拟合导入的 J–V 曲线')
        : t('Measure the imported J–V scan', '分析导入的 J–V 曲线'),
      'analyze_jv',
      { fit },
    )
  if (device) {
    const { thicknesses } = planLocal(goal.replace(/,\s*and\b/gi, ',').replace(/以及|分别为/g, '和'))
    if (
      /\d\s*(?:μm|µm|um\b|微米|mm|eV\b|K\b|ns\b|cm[²2]|mW)|[−-]\s*\d+(?:\.\d+)?\s*(?:nm|纳米)|\d\s*(?:nm|纳米)?\s*(?:到|至|~|–|—|to|-)\s*\d|叠层|多层|迟滞|离子迁移|tandem|multilayer|hysteresis/i.test(
        goal,
      )
    )
      throw Error(
        t(
          'List individual thicknesses in nm. Set other conditions in Device before running the single-absorber model.',
          '请列出各个厚度（nm）。仅支持单吸收层，其他参数请先在「器件仿真」中设置。',
        ),
      )
    if (thickness && !thicknesses.length && /\d/.test(goal))
      throw Error(t('Specify each thickness in nm.', '请用 nm 指定吸收层厚度。'))
    const ds = thickness ? thicknessSeries(thicknesses).map((p) => p.thickness_nm) : []
    const simulationID =
      ds.length > 1
        ? add(
            'Device',
            t('Sweep absorber thickness', '扫描吸收层厚度') + ' · ' + ds.join(', ') + ' nm',
            'sweep',
            { thicknesses: ds },
          )
        : add(
            'Device',
            t('Simulate a single absorber', '模拟单吸收层器件') + (ds.length ? ' · ' + ds[0] + ' nm' : ''),
            'simulate',
            ds.length ? { thickness_nm: ds[0] } : {},
          )
    if (measuredID || ds.length > 1) {
      add(
        'Analyst',
        measuredID
          ? t('Compare simulated and measured PCE', '对比模拟与实测效率')
          : t('Rank the simulated efficiencies', '按模拟效率排序'),
        'compare_pce',
        { simulation_id: simulationID, ...(measuredID && { measured_id: measuredID }) },
        [simulationID, measuredID].filter(Boolean),
      )
    }
  }
  if (!tasks.length || tasks.length > 7)
    throw Error(
      t(
        'Try a four-agent example or split the request into smaller studies.',
        '请试用智能体协同示例，或将问题拆成更小的研究任务。',
      ),
    )
  return {
    summary: t('Local rules · ', '本地规则 · ') + tasks.map(({ agent }) => agent).join(' → '),
    tasks,
  }
}

export function browserReview(events, t) {
  const good = events.filter((e) => e.ok)
  const bad = events.filter((e) => !e.ok)
  const main = good.find((e) => e.role === 'Device') || good.find((e) => e.role === 'Analyst') || good[0]
  const comparison = good.find((e) => e.tool === 'compare_pce')
  const steps = [...bad, ...good].map((e) => e.role + ' · ' + e.detail)
  if (good.some((e) => e.role === 'Atom') && main?.role === 'Device')
    steps.push(
      t(
        'The structure was inspected separately. The device uses the current model settings. No band gap or transport parameter was inferred from the lattice.',
        '结构检查独立进行。器件采用当前模型参数，未从晶格推断带隙或输运参数。',
      ),
    )
  if (good.some((e) => e.tool === 'search_papers'))
    steps.push(
      t(
        'Check the original papers before using their results. A keyword match only identifies candidate references.',
        '关键词匹配仅用于筛选候选文献，使用前请核对论文原文。',
      ),
    )
  if (comparison?.evidence.measured_id)
    steps.push(
      t(
        'Check that composition, temperature and measurement conditions match before interpreting the difference.',
        '解释效率差异前请核对组分、温度及测试条件是否一致。',
      ),
    )
  return {
    verdict: bad.length ? 'insufficient' : 'accept',
    summary: bad.length
      ? t('Incomplete study · ', '任务未完成 · ') + bad[0].detail
      : (comparison || main).detail,
    steps,
    evidence_ids: [...new Set([main, ...good].filter(Boolean).map((e) => e.id))],
    tasks: [],
  }
}
