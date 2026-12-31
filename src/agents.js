// Fresh role-scoped model calls share a bounded ledger of summaries. Keep raw files,
// measurement rows, abstracts, generated scripts and model credentials out of requests.
import { compareCSV, csvHeaders, metrics, trainingDefaults } from './analyst.js'
import { atlasTraining, cachedAtlas, searchAtlas } from './atlas.js'
import { analyzePOSCAR } from './atom.js'
import { fitJV } from './fit.js'
import { initialDD, reviewSweep } from './pilot.js'
import { findPapers, mergePapers, shanHaiPapers } from './scholar.js'
import { scanStack, solveStack } from './stack.js'
import { post } from './util.js'

const roles = {
  Planner: ['plan_study'],
  Reviewer: ['review_study'],
  Device: ['sweep', 'simulate', 'stack'],
  Scholar: ['search_papers', 'search_atlas'],
  Analyst: ['analyze_jv', 'train_csv', 'train_atlas'],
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

async function execute(tool, args, ctx, base, t) {
  switch (tool) {
    case 'simulate':
    case 'sweep':
    case 'stack': {
      const { scan, ...overrides } = args
      let study
      if (tool === 'sweep') study = await ctx.sweep(args.thicknesses, base, ctx.python)
      else if (tool === 'simulate') study = await ctx.simulate({ ...base, ...overrides }, ctx.python)
      else study = (scan ? scanStack : solveStack)({ ...base, ...overrides })
      const evidence = simulationEvidence(study)
      const detail =
        t('Simulated PCE', '模拟效率') +
        ' · ' +
        evidence.results.map((row) => row.thickness_nm + ' nm → ' + fmt(row.pce_pct) + '%').join(' / ') +
        (study.reverse ? t(' · reverse ', ' · 反扫 ') + fmt(study.reverse.metrics.pce) + '%' : '')
      return { study, evidence, detail }
    }
    case 'search_papers': {
      if (!/[\p{L}\p{N}]/u.test(args.query)) throw Error('Use a keyword or DOI.')
      const local = findPapers(ctx.papers || [], args.query)
      const response = ctx.shanhai ? await post('shanhai', { query: args.query }) : null
      const matches = response ? mergePapers(shanHaiPapers(response), local) : local
      if (!matches.length)
        throw Error(
          t(
            'No matching paper. Try a shorter keyword or sync ShanHai in Scholar.',
            '没有匹配文献。请缩短关键词或在 Scholar 同步山海文献。',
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
      return regression(ctx.mlFile.text, args, 'CSV', ctx.signal)
    case 'inspect_structure': {
      if (!ctx.atomFile?.text) throw Error(t('Load a POSCAR in Atom first.', '请先在 Atom 导入 POSCAR。'))
      const { formula, lengths, angles, volume } = analyzePOSCAR(ctx.atomFile.text)
      const parameters = {
        formula: clipped(formula),
        lengths_A: lengths,
        angles_deg: angles,
        volume_A3: volume,
      }
      return {
        study: { kind: 'atom', model: 'POSCAR', parameters },
        evidence: parameters,
        detail: parameters.formula + ' · ' + fmt(volume) + ' Å³',
      }
    }
    default:
      throw Error('Unknown local tool.')
  }
}

/** One planner, <= 7 specialist calls and <= 3 independent reviews. No implicit fallback. */
export async function runAgents(ctx, request = requestTurn) {
  const { lang = 'en', provider, signal, onProgress } = ctx
  const t = (en, zh) => (lang === 'zh' ? zh : en)
  const prompt = ctx.prompt.trim()
  if (!prompt) throw Error(t('Enter a research question.', '请输入研究问题。'))
  const inputs = available(ctx)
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
  const { args: plan } = await ask('Planner')
  let tasks = plan.tasks
  emit({ role: 'Planner', round, tool: 'plan_study', ok: true, detail: plan.summary, evidence: { tasks } })
  let activeRole = 'Reviewer'
  try {
    for (; round <= maxRounds; round++) {
      for (const { agent, task } of tasks.slice(0, maxTools - observations.length)) {
        activeRole = agent
        const { tool, args } = await ask(agent, task)
        const id = observations.length + 1
        let result,
          ok = true
        const signature = tool + JSON.stringify(args, Object.keys(args).sort())
        try {
          if (seen.has(signature))
            throw Error(
              t(
                'Repeated identical tool inputs. Change the parameters.',
                '本次工具参数与之前相同。请调整参数。',
              ),
            )
          seen.add(signature)
          result = await execute(tool, args, ctx, inputs.device, t)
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
          evidence: { arguments: args, ...result.evidence },
        }
        observations.push(event)
        emit(event)
      }
      activeRole = 'Reviewer'
      review = (await ask('Reviewer')).args
      const ids = review.evidence_ids
      if (
        !ids.every((id) => observations.some((o) => o.id === id && o.ok)) ||
        (review.verdict === 'accept' && !ids.length)
      )
        throw Error(t('Review references missing evidence.', '复核引用的证据缺失。'))
      const pending = observations.filter(
        (o, i) => !o.ok && !observations.slice(i + 1).some((next) => next.ok && next.tool === o.tool),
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
  const steps = [
    ...(problem ? [problem] : []),
    ...(review?.steps || []),
    ...(study.kind === 'sweep' ? reviewSweep(study, prompt, lang).steps : []),
  ]
  const summary = verified ? review.summary : t('Needs review', '需人工核对')
  const description = [model, study.model !== model ? study.model : '', selected ? '#' + selected : '']
    .filter(Boolean)
    .join(' · ')
  return {
    ...study,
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
