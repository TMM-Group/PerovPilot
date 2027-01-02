// Fresh role-scoped model calls share a bounded ledger of summaries. Keep raw files,
// measurement rows, abstracts, generated scripts and model credentials out of requests.
import { compareCSV, csvHeaders, metrics, trainingDefaults } from './analyst.js'
import { atlasTraining, cachedAtlas, searchAtlas } from './atlas.js'
import { analyzePOSCAR, examplePOSCAR } from './atom.js'
import { browserPlan, browserReview, exampleRequested } from './browserTeam.js'
import { fitJV } from './fit.js'
import { initialDD, reviewSweep, thicknessSeries } from './pilot.js'
import { findPapers, mergePapers, shanHaiPapers } from './scholar.js'
import { scanStack, solveStack } from './stack.js'
import { post } from './util.js'
import { personalTeam } from './personalTeam.js'
import { isPersonal } from './personalModel.js'

export { browserExamples } from './browserTeam.js'

const roles = {
  Planner: ['plan_study'],
  Reviewer: ['review_study'],
  Device: ['sweep', 'simulate', 'stack'],
  Scholar: ['search_papers', 'search_atlas'],
  Analyst: ['analyze_jv', 'train_csv', 'train_atlas', 'compare_pce'],
  Atom: ['inspect_structure'],
}
const maxRounds = 3
const maxTools = 7
const clipped = (text, max = 150) =>
  Array.from(String(text ?? ''))
    .slice(0, max)
    .join('')
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(3) : '—')

async function requestTurn(body, signal) {
  const timeout = AbortSignal.timeout(65000)
  const response = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    redirect: 'error',
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Start the PerovPilot Python service on localhost:8765.')
  const result = await response.json()
  if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : 'Agent request failed.')
  return result
}

function available(ctx) {
  const device = {}
  for (const key of Object.keys(initialDD)) {
    const value = Number((ctx.dd || initialDD)[key])
    if (Number.isFinite(value)) device[key] = value
  }
  const columns = ctx.mlFile?.text
    ? csvHeaders(ctx.mlFile.text)
        .filter((h) => h.length <= 80)
        .slice(0, 32)
    : []
  return {
    device,
    columns,
    has_jv: !!ctx.measured?.curve,
    has_poscar: !!ctx.atomFile?.text,
    shanhai: !!ctx.shanhai,
    paper_count: ctx.papers?.length || 0,
  }
}

// Check the numerical source independently of any proposed model conclusion.
function checkedMetrics(m) {
  const { voc, jsc, ff, pce, vmp, jmp, pin = 100 } = m
  if (
    ![voc, jsc, ff, pce, vmp, jmp, pin].every((n) => Number.isFinite(n) && n > 0) ||
    pce > 100 ||
    ff > 100 ||
    vmp > voc ||
    Math.abs((100 * vmp * jmp) / pin - pce) > 1e-5 ||
    Math.abs((100 * vmp * jmp) / (voc * jsc) - ff) > 1e-5
  )
    throw Error('Photovoltaic metrics failed consistency checks. Verify units and input power.')
  return { voc_V: voc, jsc_mA_cm2: jsc, ff_pct: ff, pce_pct: pce, pin_mW_cm2: pin, warnings: m.warnings }
}

function simulationEvidence(study) {
  const results = (study.series || [study]).map((r) => {
    if (![r.current_error, r.balance_error].every((v) => Number.isFinite(v) && v >= 0 && v <= 1e-3))
      throw Error('Current or generation balance exceeded 0.001 mA/cm².')
    return {
      thickness_nm: r.parameters.thickness_nm,
      generation: r.parameters.generation,
      ...checkedMetrics(r.metrics),
      current_error_mA_cm2: r.current_error,
      balance_error_mA_cm2: r.balance_error,
    }
  })
  const evidence = { simulation: study.model, parameters: study.parameters, results }
  if (study.reverse) {
    if (!Number.isFinite(study.ion_error) || study.ion_error > 1e-6 || !Number.isFinite(study.hysteresis))
      throw Error('Check ionic mass conservation and hysteresis.')
    evidence.reverse = checkedMetrics(study.reverse.metrics)
    evidence.hysteresis_pct = study.hysteresis
    evidence.relative_ion_error = study.ion_error
  }
  return evidence
}

async function compare(text, settings, signal) {
  if (typeof Worker === 'undefined') return compareCSV(text, settings.target, settings.features, settings)
  const { default: MLWorker } = await import('./ml.worker.js?worker&inline')
  signal?.throwIfAborted()
  const worker = new MLWorker()
  let cancel
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal?.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.fits))
      worker.onerror = () => reject(Error('Training worker failed.'))
      worker.postMessage({ text, settings })
    })
  } finally {
    worker.terminate()
    signal?.removeEventListener('abort', cancel)
  }
}

async function regression(text, options, source, signal, atlasSHA256) {
  const { target, features, group, folds } = options
  if (
    /pce|efficiency|效率/i.test(target) &&
    features.some((s) => /v_?oc|j_?sc|\bff\b|fill.?factor|p_?max|pce|efficiency|效率/i.test(s))
  )
    throw Error('Do not predict PCE using measured outputs or derived labels.')
  const comparison = await compare(text, { target, features, group, folds }, signal)
  const fit = comparison[0]
  if (!comparison.every((r) => [r.r2, r.mae, r.rmse].every(Number.isFinite)))
    throw Error('Undefined validation scores. Check the target and features.')
  const scores = comparison.map(({ method, r2, mae, rmse }) => ({ method, r2, mae, rmse }))
  const parameters = { source, target, features, group, folds: fit.folds, atlasSHA256 }
  const plotStride = Math.ceil(fit.n / 2500)
  const keep = (_, i) => i % plotStride === 0
  const summary = {
    ...fit,
    plotStride,
    actual: fit.actual.filter(keep),
    predicted: fit.predicted.filter(keep),
    shap: { ...fit.shap, samples: fit.shap.samples.slice(0, 3) },
  }
  const study = { kind: 'ml', model: fit.method, fit: summary, parameters, scores }
  return {
    study,
    detail: fit.method + ' · n = ' + fit.n + ' · R² ' + fmt(fit.r2) + ' · MAE ' + fmt(fit.mae),
    evidence: {
      ...parameters,
      n: fit.n,
      validation: scores,
      top_mean_abs_SHAP: fit.shap.importance.slice(0, 6),
      warnings: fit.warnings,
    },
  }
}

// A specialist can reference the ledger by ID. It cannot provide or rewrite the
// numerical inputs used for comparison.
function comparePCE({ simulation_id, measured_id }, observations, t) {
  const simulation = observations.find(
    (e) => e.ok && e.id === simulation_id && ['simulate', 'sweep'].includes(e.tool),
  )
  const source = observations.find((e) => e.ok && e.id === measured_id && e.tool === 'analyze_jv')
  const measured = source?.evidence.measured
  if (!simulation || (measured_id !== undefined && !measured))
    throw Error(t('Missing simulation or J–V evidence.', '缺少器件模拟或实测 J–V 证据。'))
  const data = simulation.evidence.results
  if (!data.length || (data.length < 2 && !measured))
    throw Error(t('Compare at least two PCE values.', '至少需要两个效率值才能比较。'))
  const pin = measured?.pin_mW_cm2 ?? data[0].pin_mW_cm2
  if (!data.every((r) => r.pin_mW_cm2 === pin))
    throw Error(t('Incident powers differ. Check measurement conditions.', '入射功率不同，请核对测量条件。'))
  const ranking = data
    .map(({ thickness_nm, pce_pct }) => ({
      thickness_nm,
      pce_pct,
      ...(measured && { simulated_minus_measured_pp: pce_pct - measured.pce_pct }),
    }))
    .sort((a, b) => b.pce_pct - a.pce_pct)
  const best = ranking[0]
  const detail =
    (ranking.length > 1
      ? t('Highest sampled PCE', '采样厚度中最高模拟效率')
      : t('Simulated PCE', '模拟效率')) +
    ' · ' +
    best.thickness_nm +
    ' nm · ' +
    fmt(best.pce_pct) +
    '%' +
    (measured
      ? t(' · simulated − measured ', ' · 模拟值减实测值 ') +
        fmt(best.simulated_minus_measured_pp) +
        t(' percentage points', ' 个百分点')
      : '')
  return {
    detail,
    evidence: {
      simulation_id,
      ranking,
      pin_mW_cm2: pin,
      ...(measured && { measured_id, measured_pce_pct: measured.pce_pct }),
    },
  }
}

async function execute(tool, args, ctx, base, t, observations) {
  switch (tool) {
    case 'simulate':
    case 'sweep':
    case 'stack': {
      const { scan, ...overrides } = args
      let study
      if (tool === 'sweep') study = await ctx.sweep(args.thicknesses, base, ctx.python)
      else if (tool === 'simulate') {
        const input =
          ctx.provider === 'browser' && overrides.thickness_nm
            ? thicknessSeries([overrides.thickness_nm], base)[0]
            : { ...base, ...overrides }
        study = await ctx.simulate(input, ctx.python)
      } else study = (scan ? scanStack : solveStack)({ ...base, ...overrides })
      const evidence = simulationEvidence(study)
      const detail =
        t('Simulated PCE', '模拟效率') +
        ' · ' +
        evidence.results.map((row) => row.thickness_nm + ' nm → ' + fmt(row.pce_pct) + '%').join(' / ') +
        (study.reverse ? t(' · reverse ', ' · 反扫 ') + fmt(study.reverse.metrics.pce) + '%' : '')
      return { study, evidence, detail }
    }
    case 'compare_pce':
      return comparePCE(args, observations, t)
    case 'search_papers': {
      if (ctx.provider === 'browser' && args.structure_id) {
        const query = observations.find(
          (e) => e.ok && e.id === args.structure_id && e.tool === 'inspect_structure',
        )?.evidence.formula
        if (!query) throw Error(t('Missing formula from Atom.', '未获得化学式。'))
        args = { query }
      }
      if (!/[\p{L}\p{N}]/u.test(args.query)) throw Error('Use a keyword or DOI.')
      const local = findPapers(ctx.papers || [], args.query)
      const response = ctx.shanhai ? await post('shanhai', { query: args.query }) : null
      const matches = response ? mergePapers(shanHaiPapers(response), local) : local
      if (!matches.length)
        throw Error(
          t(
            'No matching paper. Try a shorter keyword or import the paper in Scholar.',
            '没有匹配文献。请缩短关键词或在「文献助手」导入论文。',
          ),
        )
      const records = matches.slice(0, 5)
      const metadata = records.map((r) => ({
        title: r.source?.replace(/\.[^.]+$/, '') === r.title ? '' : clipped(r.title, 140),
        doi: clipped(r.doi, 100),
        year: clipped(r.year, 4),
      }))
      return {
        study: { kind: 'scholar', model: 'Scholar', records },
        evidence: {
          query: args.query,
          local: local.length,
          shanhai_matches: response?.count,
          merged_first_page: matches.length,
          metadata,
        },
        detail: args.query + t(' · matched papers ', ' · 匹配文献 ') + matches.length,
      }
    }
    case 'search_atlas':
    case 'train_atlas': {
      const rows = await searchAtlas(args.query)
      const atlasSHA256 = (await cachedAtlas())?.manifest.sha256
      if (!rows.length) throw Error(t('No matching Atlas devices.', '没有匹配的 Atlas 器件。'))
      if (tool === 'train_atlas') {
        if (
          ctx.provider === 'browser' &&
          !observations.some(
            (e) =>
              e.ok &&
              e.tool === 'search_atlas' &&
              e.evidence.query === args.query &&
              e.evidence.matches === rows.length &&
              e.evidence.atlasSHA256 === atlasSHA256,
          )
        )
          throw Error(t('Atlas changed. Repeat the search.', 'Atlas 缓存发生变化，请重新检索。'))
        const { text } = atlasTraining(rows)
        return regression(
          text,
          { ...trainingDefaults(text), group: 'doi' },
          'Atlas · ' + args.query,
          ctx.signal,
          atlasSHA256,
        )
      }
      const devices = rows.slice(0, 4).map((r) => ({
        id: clipped(r.id, 60),
        doi: clipped(r.doi, 100),
        composition: clipped(r.composition, 100),
        pce_pct: r.pce,
        voc_V: r.voc,
        jsc_mA_cm2: r.jsc,
        ff_pct: r.ff,
      }))
      return {
        evidence: { query: args.query, matches: rows.length, examples: devices, atlasSHA256 },
        detail: t('Matching Atlas devices', '匹配的 Atlas 器件') + ' · ' + rows.length,
      }
    }
    case 'analyze_jv': {
      const curve = ctx.measured?.curve
      if (!curve)
        throw Error(t('Load a measured J–V scan in Analyst first.', '请先在 Analyst 导入实测 J–V 曲线。'))
      const pin = ctx.measured.metrics?.pin || 100
      const measured = metrics(curve, pin)
      const evidence = { measured: checkedMetrics(measured), points: curve.length }
      const detail = t('Imported PCE ', '导入曲线效率 ') + fmt(measured.pce) + '%'
      if (!args.fit)
        return { study: { kind: 'jv', model: 'Imported J–V', curve, metrics: measured }, evidence, detail }
      const study = fitJV(curve, { temp: base.temperature_k, pin })
      return {
        study,
        detail: detail + ' · RMSE ' + fmt(study.diagnostics.rmse) + ' mA/cm²',
        evidence: {
          ...evidence,
          fitted: checkedMetrics(study.metrics),
          parameters: study.parameters,
          diagnostics: study.diagnostics,
        },
      }
    }
    case 'train_csv':
      if (!ctx.mlFile?.text)
        throw Error(t('Load a training CSV in Analyst first.', '请先在 Analyst 导入训练表。'))
      return regression(
        ctx.mlFile.text,
        ctx.provider === 'browser' ? trainingDefaults(ctx.mlFile.text) : args,
        'CSV',
        ctx.signal,
      )
    case 'inspect_structure': {
      const example = args.example === true
      if (example && !exampleRequested(ctx.prompt))
        throw Error(t('Example POSCAR was not requested.', '未指定使用示例 POSCAR。'))
      const text = example ? examplePOSCAR : !ctx.atomFile?.nonPeriodic && ctx.atomFile?.text
      if (!text) throw Error(t('Load a POSCAR in Atom first.', '请先在 Atom 导入 POSCAR。'))
      const { formula, lengths, angles, volume } = analyzePOSCAR(text)
      const parameters = {
        ...(example && { example: true }),
        formula: clipped(formula),
        lengths_A: lengths,
        angles_deg: angles,
        volume_A3: volume,
      }
      return {
        study: { kind: 'atom', model: 'POSCAR', parameters },
        evidence: parameters,
        detail:
          (example ? t('Example · ', '示例 · ') : '') + parameters.formula + ' · ' + fmt(volume) + ' Å³',
      }
    }
    default:
      throw Error('Unknown local tool.')
  }
}

/** One planner, <= 7 specialist calls and <= 3 independent reviews. No implicit fallback. */
export async function runAgents(ctx, request) {
  const { lang = 'en', provider, signal, onProgress } = ctx
  const t = (en, zh) => (lang === 'zh' ? zh : en)
  const prompt = ctx.prompt.trim()
  if (!prompt) throw Error(t('Enter a research question.', '请输入研究问题。'))
  const browser = provider === 'browser'
  request ??= isPersonal(provider) ? personalTeam(provider, t) : requestTurn
  // Device and Scholar must use browser solvers and local records even when a
  // Python solver, provider or full-text service is enabled for other modes.
  if (browser) ctx = { ...ctx, python: false, shanhai: false }
  const inputs = available(browser ? { dd: ctx.dd } : ctx)
  const trace = [],
    observations = [],
    studies = new Map(),
    seen = new Set()
  const emit = (event) => {
    trace.push(event)
    onProgress?.(event)
  }
  let round = 1,
    model,
    review,
    problem
  async function ask(role, task = '') {
    signal?.throwIfAborted()
    const response = await request(
      { provider, lang, prompt, role, task, round, available: inputs, observations: [...observations] },
      signal,
    )
    signal?.throwIfAborted()
    if (!Object.hasOwn(roles, role) || !roles[role].includes(response.tool))
      throw Error(t('Unexpected tool for this agent.', '该智能体请求了未授权工具。'))
    if (model && model !== response.model) throw Error(t('Configured model changed.', '配置的模型已变更。'))
    model = response.model
    return response
  }
  signal?.throwIfAborted()
  if (browser) model = t('Local rules', '本地规则')
  const plan = browser ? browserPlan(prompt, t) : (await ask('Planner')).args
  let tasks = plan.tasks
  emit({ role: 'Planner', round, tool: 'plan_study', ok: true, detail: plan.summary, evidence: { tasks } })
  let activeRole = 'Reviewer'
  try {
    for (; round <= maxRounds; round++) {
      for (const assignment of tasks.slice(0, maxTools - observations.length)) {
        const { agent, task, depends_on = [] } = assignment
        activeRole = agent
        const id = observations.length + 1
        // Give the UI a chance to paint and process Stop between synchronous tools.
        if (browser && typeof window !== 'undefined') await new Promise((resolve) => setTimeout(resolve, 0))
        signal?.throwIfAborted()
        if (
          !Object.hasOwn(roles, agent) ||
          agent === 'Reviewer' ||
          agent === 'Planner' ||
          !Array.isArray(depends_on) ||
          new Set(depends_on).size !== depends_on.length ||
          depends_on.some((n) => !Number.isInteger(n) || n <= 0 || n >= id)
        )
          throw Error(t('Invalid assignment or dependency.', '任务角色或依赖编号无效。'))
        const missing = depends_on.filter((n) => !observations[n - 1]?.ok)
        // Failed prerequisites skip only their descendants, even for model plans.
        const assignmentText =
          (depends_on.length ? '[' + depends_on.map((n) => '#' + n).join(', ') + '] ' : '') + task
        const { tool, args } = missing.length
          ? { tool: assignment.tool || 'blocked', args: {} }
          : browser
            ? assignment
            : await ask(agent, clipped(assignmentText, 320))
        const dependencies =
          tool === 'compare_pce'
            ? [...new Set([...depends_on, args.simulation_id, args.measured_id].filter(Boolean))]
            : depends_on
        let result,
          ok = true
        const signature = tool + JSON.stringify(args, Object.keys(args).sort())
        try {
          if (missing.length)
            throw Error(
              t('Skipped. Missing evidence ', '已跳过，缺少证据 ') + missing.map((n) => '#' + n).join(', '),
            )
          if (!roles[agent].includes(tool))
            throw Error(t('Unexpected tool for this agent.', '该智能体请求了未授权工具。'))
          if (seen.has(signature))
            throw Error(
              t(
                'Repeated identical tool inputs. Change the parameters.',
                '本次工具参数与之前相同。请调整参数。',
              ),
            )
          seen.add(signature)
          result = await execute(tool, args, ctx, inputs.device, t, observations)
          if (result.study) studies.set(id, result.study)
        } catch (error) {
          ok = false
          result = { detail: clipped(error.message, 300), evidence: {} }
        }
        signal?.throwIfAborted()
        const event = {
          id,
          role: agent,
          round,
          task,
          tool,
          ok,
          detail: '#' + id + ' · ' + clipped(result.detail, 500),
          evidence: {
            arguments: args,
            ...(dependencies.length && { depends_on: dependencies }),
            ...result.evidence,
          },
        }
        observations.push(event)
        emit(event)
      }
      activeRole = 'Reviewer'
      signal?.throwIfAborted()
      review = browser ? browserReview(observations, t) : (await ask('Reviewer')).args
      const ids = review.evidence_ids
      if (
        !ids.every((id) => observations.some((o) => o.id === id && o.ok)) ||
        (review.verdict === 'accept' && !ids.length)
      )
        throw Error(t('Review references missing evidence.', '复核引用的证据缺失。'))
      const pending = observations.filter(
        (o, i) =>
          !o.ok &&
          !observations
            .slice(i + 1)
            .some(
              (next) =>
                next.ok &&
                (o.tool === 'blocked' ? next.role === o.role && next.task === o.task : next.tool === o.tool),
            ),
      )
      const accepted = review.verdict === 'accept' && !pending.length
      if (review.verdict === 'accept' && pending.length)
        problem = t('Some tool errors were not resolved.', '部分工具错误尚未解决。')
      emit({
        role: 'Reviewer',
        round,
        tool: 'review_study',
        ok: accepted,
        detail: review.summary,
        evidence: { verdict: review.verdict, evidence_ids: ids, tasks: review.tasks },
      })
      if (review.verdict !== 'revise') break
      if (round === maxRounds || observations.length + review.tasks.length > maxTools) {
        problem = t('Review budget reached. Additional checks remain.', '已达复核次数上限，仍有检查待完成。')
        break
      }
      tasks = review.tasks
    }
  } catch (error) {
    signal?.throwIfAborted()
    problem = clipped(error.message, 300)
    emit({ role: activeRole, round, tool: '', detail: problem, ok: false })
  }
  const verified = !problem && review?.verdict === 'accept'
  const ids = review?.evidence_ids || []
  const selected = ids.find((id) => studies.has(id)) ?? Array.from(studies.keys()).at(-1)
  const study = studies.get(selected) || { kind: 'plan', model }
  const papers = browser && [...studies.values()].find((s) => s.kind === 'scholar')
  const steps = [
    ...(problem ? [problem] : []),
    ...(review?.steps || []),
    ...(study.kind === 'sweep' ? reviewSweep(study, prompt, lang).steps : []),
  ]
  const summary =
    verified || (browser && review && !problem) ? review.summary : t('Needs review', '需人工核对')
  const description = [model, study.model !== model ? study.model : '', selected ? '#' + selected : '']
    .filter(Boolean)
    .join(' · ')
  return {
    ...study,
    ...(papers && { records: papers.records }),
    provider,
    agentModel: model,
    trace,
    verified,
    prompt,
    title: t('Pilot study', '协同研究') + ' · ' + clipped(prompt, 52),
    description,
    plan: { summary, steps },
  }
}
