import { isPotentialQuestion, potentialGuide, potentialSources } from './potentialSources.js'
import { simulateDiode, metrics } from './analyst.js'

export const initialDD = {
  thickness_nm: 500,
  mobility: 10,
  lifetime_ns: 100,
  generation: 3e21,
  epsilon_r: 25,
  bandgap_ev: 1.55,
  temperature_k: 300,
}
export const initialDiode = { jph: 24.2, j0: 2e-16, n: 1.4, rs: 1.5, rsh: 5000, temp: 300 }
export function diode(parameters = initialDiode) {
  const curve = simulateDiode(parameters)
  return { model: 'Single diode', parameters, curve, metrics: metrics(curve), kind: 'diode' }
}
export const baseline = { ...diode(), kind: 'demo', title: 'Baseline cell' }
export const refs = [
  [
    '10.1021/acsami.9b04991',
    'Consistent Device Simulation Model Describing Perovskite Solar Cells in Steady-State, Transient, and Frequency Domain',
    'Neukom',
    'ACS Applied Materials & Interfaces',
    '2019',
  ],
  [
    '10.1038/s41467-023-40585-3',
    'Stability follows efficiency based on the analysis of a large perovskite solar cells ageing dataset',
    'Hartono',
    'Nature Communications',
    '2023',
  ],
  [
    '10.1038/s41560-021-00941-3',
    'An open-access database and analysis tool for perovskite solar cells based on the FAIR data principles',
    'Jacobsson',
    'Nature Energy',
    '2022',
  ],
  [
    '10.1002/adfm.202506672',
    'Data-Driven Molecular Encoding for Efficient Screening of Organic Additives in Perovskite Solar Cells',
    'Pu',
    'Advanced Functional Materials',
    '2026',
  ],
].map(([doi, title, name, journal, year]) => ({
  doi,
  title,
  authors: [name + ' et al.'],
  journal,
  year,
  source: 'Reference',
  abstract: '',
  evidence: [],
}))

export function planLocal(input, lang = 'en') {
  const q = input.trim().toLowerCase(),
    zh = lang === 'zh'
  const t = (a, b) => (zh ? b : a)
  if (!q) throw Error(t('Enter a research question or attach a file.', '请输入研究问题或添加文件。'))
  const match = q.match(
    /(?:\d+(?:\.\d+)?\s*(?:(?:nm|纳米)\s*)?(?:,|，|、|\/|and|和|与|vs\.?|\s)\s*)*\d+(?:\.\d+)?\s*(?:nm|纳米)/gi,
  )
  const thicknesses = [...new Set((match || []).flatMap((s) => s.match(/\d+(?:\.\d+)?/g).map(Number)))]
  const sweep = /thickness|厚度|膜厚|纳米|\bnm\b|\dnm/.test(q)
  let action = 'plan'
  if (/paper|literature|doi|文献|检索|论文|scholar/.test(q)) action = 'scholar'
  else if (isPotentialQuestion(q)) action = 'atom'
  else if (sweep) action = 'sweep'
  else if (/poscar|eigenval|晶体|晶格|vasp|原子|\batom\b|dft/.test(q)) action = 'atom'
  else if (/csv|machine learning|模型训练|回归|拟合|机器学习|ridge|analyst|分析.*[j曲]|analy[sz]e/.test(q))
    action = 'analyst'
  else if (/模拟|仿真|计算.*效率|drift|diode|simulat|泊松|device|j[-–]?v/.test(q)) action = 'device'
  const steps = [
    t(
      'Scholar · Identify a comparable device and record the source and test conditions.',
      'Scholar · 查找可比器件并记录文献来源和测试条件。',
    ),
    t(
      'Atom · Check the structure and bandgap assumptions before using a material parameter.',
      'Atom · 核对晶体结构与带隙假设，标明材料参数的来源。',
    ),
    t(
      'Device · Compare one variable at a time under the same illumination.',
      'Device · 在相同光照条件下做单变量仿真对照。',
    ),
    t(
      'Analyst · Validate on independent batches and compare the full J–V trace.',
      'Analyst · 用独立批次验证，并对照整条 J–V 曲线。',
    ),
  ]
  if (/寿命|稳定|t80|stability|retention|hours|小时/.test(q))
    steps.push(
      t(
        'Measure MPPT under fixed temperature, humidity and encapsulation. Report censored lifetimes if the target is never crossed. A steady-state J–V curve cannot establish lifetime.',
        '固定温湿度与封装条件测量 MPPT。未达到衰减阈值的样品按删失数据记录。稳态 J–V 不能给出寿命。',
      ),
    )
  return {
    action,
    thicknesses,
    summary: t('Suggested study design · local rules', '建议研究方案 · 本地规则'),
    steps,
  }
}
export function thicknessSeries(values, parameters = initialDD) {
  const ds = values?.length ? [...new Set(values)] : [300, 500, 700]
  if (ds.length > 7 || ds.some((n) => !Number.isFinite(n) || n < 100 || n > 1200))
    throw Error('Use 1–7 thicknesses between 100 and 1200 nm.')
  // One effective absorption coefficient. Uniform volume-average generation.
  const alpha = 0.005
  const absorbed = (d) => -Math.expm1(-alpha * d)
  return ds.map((d) => ({
    ...parameters,
    thickness_nm: d,
    generation:
      (((parameters.generation * parameters.thickness_nm) / d) * absorbed(d)) /
      absorbed(parameters.thickness_nm),
  }))
}
export function report(s) {
  const m = s.metrics
  // Render generated prose and imported metadata as text even in rich Markdown viewers.
  const plain = (v) =>
    String(v ?? '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/[\\`<>\[\]!]/g, '\\$&')
  const lines = [
    '# PerovPilot · ' + plain(s.title),
    '',
    'Study time (UTC) ' + (s.time || new Date().toISOString()),
    '',
    'Source / method — ' + plain(s.model || s.kind),
    '',
    plain(s.prompt),
    plain(s.description),
  ]
  if (m && m.voc != null)
    lines.push(
      '',
      '| Voc (V) | Jsc (mA/cm²) | FF (%) | PCE (%) | Vmp (V) | Jmp (mA/cm²) |',
      '|---|---|---|---|---|---|',
      '| ' + [m.voc, m.jsc, m.ff, m.pce, m.vmp, m.jmp].map((x) => x.toFixed(5)).join(' | ') + ' |',
      '',
      'Incident power ' + (m.pin || 100) + ' mW/cm².',
      ...(m.warnings || []),
    )
  if (s.parameters) lines.push('', '## Inputs', '', '```json', JSON.stringify(s.parameters, null, 2), '```')
  if (s.kind === 'atom' && s.parameters) {
    const entries = Array.isArray(s.parameters.files) ? s.parameters.files : [s.parameters]
    const sources = new Map()
    for (const entry of entries) {
      if (!['nep89', 'nep', 'mace'].includes(entry?.engine)) continue
      for (const [name, url, work] of potentialSources(entry.engine, entry.model_sha256, entry.task))
        sources.set(url, '- [' + name + ' · ' + work + '](' + url + ')')
    }
    if (sources.size)
      lines.push(
        '',
        '## ML potential references',
        '',
        'Verify imported metadata. Cite the actual checkpoint and training data. [Citation guide](' +
          potentialGuide +
          ')',
        '',
        ...sources.values(),
      )
  }
  if (s.kind === 'sweep')
    lines.push(
      '',
      'Uniform average generation with effective α = 5×10⁴ cm⁻¹. Only the sampled thicknesses are compared.',
      '',
      '| d (nm) | G (cm⁻³ s⁻¹) | PCE (%) | Voc (V) | Jsc (mA/cm²) | FF (%) |',
      '|---|---|---|---|---|---|',
      ...s.series.map(
        (r) =>
          '| ' +
          [
            r.parameters.thickness_nm,
            r.parameters.generation,
            ...['pce', 'voc', 'jsc', 'ff'].map((k) => r.metrics[k].toFixed(5)),
          ].join(' | ') +
          ' |',
      ),
    )
  if (s.profile)
    lines.push(
      '',
      ['stack', 'hysteresis'].includes(s.kind)
        ? 'Multilayer heterojunction with neutral interface SRH traps. Electronic current excludes displacement and ion currents.'
        : 'Ideal selective contacts, homogeneous absorber and SRH recombination. This simulation omits mobile ions, transport layers and ageing.',
      'Max current variation (mA/cm²) ' + s.current_error,
    )
  if (s.kind === 'tandem') {
    lines.push(
      '',
      '## ' + s.connection + ' tandem',
      '',
      'PCE ' + s.metrics.pce.toFixed(4) + '% · |ΔJsc| ' + s.mismatch_mA_cm2.toFixed(4) + ' mA/cm²',
      ...s.subcells.map(
        (c, i) =>
          (i ? 'Bottom' : 'Top') +
          ' · Jsc ' +
          c.metrics.jsc.toFixed(4) +
          ' mA/cm² · Voc ' +
          c.metrics.voc.toFixed(4) +
          ' V · PCE ' +
          c.metrics.pce.toFixed(4) +
          '%',
      ),
    )
  }
  if (s.reverse)
    lines.push(
      '',
      'Forward metrics above. Reverse PCE ' +
        s.reverse.metrics.pce.toFixed(5) +
        '%, HI = 100 × (1 − PCEfwd/PCErev) = ' +
        s.hysteresis.toFixed(5) +
        '%.',
      'Bias range 0 → ' + s.curve.at(-1).v + ' → 0 V.',
    )
  if (s.kind === 'jvfit')
    lines.push(
      '',
      'Single-diode fit. Holdout points are on the same sweep. Microscopic parameters are not uniquely determined.',
      JSON.stringify(s.diagnostics, null, 2),
    )
  if (s.kind === 'demo' || s.kind === 'diode')
    lines.push(
      '',
      'Illustrative equivalent-circuit simulation. Layer geometry is schematic and does not enter this model.',
    )
  if (s.plan) lines.push('', plain(s.plan.summary), ...s.plan.steps.map((line) => '- ' + plain(line)))
  if (s.trace) {
    lines.push(
      '',
      '## Agent activity',
      '',
      plain(s.provider) + ' · ' + plain(s.agentModel),
      s.verified
        ? s.provider === 'browser'
          ? 'Browser rule checks passed. Experimental validation is still required.'
          : 'Agent reviewed. Experimental validation is still required.'
        : 'Needs manual review.',
      '',
      '```json',
      JSON.stringify(s.trace, null, 2),
      '```',
    )
  }
  if (s.records)
    for (const r of s.records)
      lines.push(
        '',
        plain(r.title) + ' (' + plain(r.year) + ') ' + plain(r.doi),
        ...r.evidence.map(
          (e) => '• Candidate, ' + (e.page ? 'p. ' + e.page : 'abstract') + ' ' + plain(e.snippet),
        ),
      )
  if (s.fit) {
    const { actual, predicted, shap, ...details } = s.fit
    lines.push(
      '',
      '## Out-of-fold validation',
      '',
      ...(shap ? ['SHAP describes the final refit on all rows. It does not establish causality.', ''] : []),
      '```json',
      JSON.stringify(
        {
          ...details,
          scores: s.scores,
          shap: shap ? { ...shap, samples: undefined, retainedExamples: shap.samples.length } : undefined,
        },
        null,
        2,
      ),
      '```',
    )
  }
  return lines.join('\n')
}

// Keep the decision trace independent of model text. Only computed values enter this summary.
export function reviewSweep(s, question, lang = 'en') {
  const t = (a, b) => (lang === 'zh' ? b : a)
  const sorted = [...s.series].sort((a, b) => b.metrics.pce - a.metrics.pce)
  const top = sorted[0],
    runner = sorted[1]
  const d = top.parameters.thickness_nm
  const goal = question.match(/(?:pce|efficiency|效率)[^\d%]{0,14}(\d+(?:\.\d+)?)\s*[%％]/i)?.[1]
  const steps = []
  if (goal) {
    const hits = sorted.filter((r) => r.metrics.pce >= Number(goal)).length
    steps.push(
      t(
        'At the ' +
          goal +
          '% screening threshold, ' +
          hits +
          ' of ' +
          sorted.length +
          ' simulated cases meet or exceed the target.',
        '以 ' + goal + '% 为筛选阈值，' + sorted.length + ' 个模拟样品中有 ' + hits + ' 个达到或超过该值。',
      ),
    )
  }
  if (runner) {
    const delta = (top.metrics.pce - runner.metrics.pce).toFixed(3)
    steps.push(
      t(
        'The estimated lead over ' +
          runner.label +
          ' is ' +
          delta +
          ' percentage points. Repeat both thicknesses on independent batches.',
        '相对 ' + runner.label + ' 的模拟效率高出 ' + delta + ' 个百分点。建议在独立批次中复测这两个厚度。',
      ),
    )
    const span = sorted.map((r) => r.parameters.thickness_nm)
    if (d === Math.min(...span) || d === Math.max(...span))
      steps.push(
        t(
          'The leading sample lies on the boundary. Test a wider feasible range before inferring an optimum.',
          '最高效率出现在扫描边界，建议扩大可行厚度范围后再判断最优值。',
        ),
      )
  }
  steps.push(
    t(
      'Measure stabilized output and J–V at several light intensities. Keep the composition, contacts and temperature fixed.',
      '保持组分、接触层和温度不变，测量稳态输出及不同光强下的 J–V 曲线。',
    ),
  )
  return { summary: t('Pilot · Experimental follow-up', 'Pilot · 后续对照实验'), steps }
}
