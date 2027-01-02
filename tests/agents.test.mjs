import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runAgents, browserExamples } from '../src/agents.js'
import { refs, initialDD, report, thicknessSeries } from '../src/pilot.js'
import { solveDD } from '../src/drift.js'
import { demoCSV, metrics, simulateDiode } from '../src/analyst.js'
import { examplePOSCAR } from '../src/atom.js'

const task = (agent, task = 'Get evidence') => ({ agent, task })
const call = (tool, args) => ({ tool, args, model: 'mock-model' })
const plan = (...tasks) => call('plan_study', { summary: 'Study plan', tasks })
const review = (ids, tasks = [], verdict = tasks.length ? 'revise' : 'accept') =>
  call('review_study', {
    summary: 'Use the observed ranking to choose controls.',
    steps: ['Check reproducibility.'],
    evidence_ids: ids,
    verdict,
    tasks,
  })
const simulate = (parameters) => ({ ...solveDD(parameters), parameters, kind: 'dd' })
const ctx = {
  prompt: 'Compare 300 and 500 nm. Target PCE 24%.',
  lang: 'en',
  provider: 'deepseek',
  papers: refs,
  dd: initialDD,
  simulate,
  sweep: (ds, base) => {
    const series = thicknessSeries(ds, base).map((p) => ({ ...simulate(p), label: p.thickness_nm + ' nm' }))
    return { ...series.reduce((a, b) => (a.metrics.pce > b.metrics.pce ? a : b)), kind: 'sweep', series }
  },
}

async function run(context, ...responses) {
  const requests = []
  const events = []
  const study = await runAgents({ ...ctx, ...context, onProgress: (e) => events.push(e) }, (body) => {
    requests.push(body)
    return responses.shift()
  })
  assert.deepEqual(events, study.trace)
  assert.equal(responses.length, 0)
  return { study, requests }
}

test('Planner delegates distinct tasks, reviewer resolves a failed query and retains primary evidence', async () => {
  const papers = refs.map((r) => ({ ...r, abstract: 'private abstract' }))
  const { study, requests } = await run(
    { papers },
    plan(task('Scholar'), task('Device')),
    call('search_papers', { query: 'no such paper' }),
    call('sweep', { thicknesses: [300, 500] }),
    review([2], [task('Scholar', 'Retry a short keyword')]),
    call('search_papers', { query: 'simulation' }),
    review([2, 3]),
  )
  assert.deepEqual(
    requests.map((r) => r.role),
    ['Planner', 'Scholar', 'Device', 'Reviewer', 'Scholar', 'Reviewer'],
  )
  assert.equal(requests[4].round, 2)
  assert.equal(requests[4].task, 'Retry a short keyword')
  assert.equal(requests[5].observations[0].ok, false)
  assert.equal(requests[5].observations[1].evidence.results.length, 2)
  assert.equal(requests[5].observations[2].evidence.metadata[0].doi, refs[0].doi)
  assert.doesNotMatch(JSON.stringify(requests), /private abstract|profile|curve|snippet/)
  assert.equal(study.verified, true)
  assert.equal(study.kind, 'sweep')
  assert.match(study.plan.steps.join(' '), /24%/)
  assert.match(report(study), /Agent activity/)
  assert.match(report(study), /10.1021/)
})

test('Agent can fit the loaded J–V and inspect a POSCAR without transmitting file contents', async () => {
  const curve = simulateDiode()
  const { study, requests } = await run(
    {
      provider: 'kimi',
      prompt: 'Fit my JV',
      measured: { curve, metrics: metrics(curve) },
      atomFile: { name: 'private.vasp', text: examplePOSCAR },
    },
    plan(task('Atom'), task('Analyst')),
    call('inspect_structure', {}),
    call('analyze_jv', { fit: true }),
    review([2, 1]),
  )
  assert.equal(study.kind, 'jvfit')
  assert.equal(study.verified, true)
  assert.equal(requests[3].observations[0].evidence.formula, 'CsPbI3')
  assert.equal(requests[3].observations[1].evidence.points, 201)
  assert.ok(study.diagnostics.rmse < 0.1)
  assert.doesNotMatch(JSON.stringify(requests), /private.vasp|unrelaxed|residuals|curve|Direct/)
})

test('Agent compares models and returns SHAP summaries only', async () => {
  const { study, requests } = await run(
    { prompt: 'Train models', mlFile: { text: demoCSV(), name: 'private.csv' } },
    plan(task('Analyst')),
    call('train_csv', { features: ['thickness_nm', 'Rs_ohm_cm2'], target: 'PCE', group: 'batch', folds: 4 }),
    review([1]),
  )
  assert.equal(study.verified, true)
  assert.equal(study.kind, 'ml')
  assert.equal(study.fit.folds, 4)
  assert.equal(study.scores.length, 3)
  assert.equal(requests[2].observations[0].evidence.top_mean_abs_SHAP.length, 2)
  assert.doesNotMatch(JSON.stringify(requests), /private.csv|samples|prediction|actual|B12,/)
  assert.match(report(study), /SHAP/)
  assert.doesNotMatch(report(study), /"samples":/)
})

test('Stack simulator checks forward and reverse PCE and ionic mass', async () => {
  const { study } = await run(
    { prompt: 'Test hysteresis' },
    plan(task('Device')),
    call('stack', { scan: true, ion_cm3: 5e15 }),
    review([1]),
  )
  assert.equal(study.kind, 'hysteresis')
  assert.equal(study.verified, true)
  assert.ok(Number.isFinite(study.trace[1].evidence.reverse.pce_pct))
})

test('Cross-role tools, invented evidence and unresolved failures cannot pass review', async () => {
  const { study } = await run({}, plan(task('Scholar')), call('simulate', {}))
  assert.equal(study.verified, false)
  assert.equal(study.kind, 'plan')
  assert.match(study.trace.at(-1).detail, /Unexpected tool/)
  const invalid = await run({}, plan(task('Analyst')), call('analyze_jv', { fit: false }), review([1]))
  assert.equal(invalid.study.verified, false)
  assert.equal(invalid.study.trace[1].ok, false)
  const wrong = await run(
    { simulate: (parameters) => ({ ...simulate(parameters), current_error: 1e5 }) },
    plan(task('Device'), task('Scholar')),
    call('simulate', {}),
    call('search_papers', { query: 'simulation' }),
    review([2]),
  )
  assert.equal(wrong.study.verified, false)
  assert.match(wrong.study.trace[1].detail, /balance/)
  const corrupt = await run(
    { simulate: (parameters) => ({ ...simulate(parameters), metrics: { pce: 999 } }) },
    plan(task('Device')),
    call('simulate', {}),
    review([], [], 'insufficient'),
  )
  assert.equal(corrupt.study.verified, false)
  assert.match(corrupt.study.trace[1].detail, /consistency/)
})

test('Repeated requests stop at bounded review rounds and cannot rerun the same expensive tool', async () => {
  const { study, requests } = await run(
    {},
    plan(task('Scholar')),
    ...Array.from({ length: 3 }, () => [
      call('search_papers', { query: 'simulation' }),
      review([1], [task('Scholar')]),
    ]).flat(),
  )
  assert.equal(requests.length, 7)
  assert.equal(requests.at(-1).round, 3)
  assert.equal(study.verified, false)
  assert.match(study.plan.steps[0], /budget/)
  assert.match(study.trace[3].detail, /identical/)
})

test('No requests after cancellation and no silent fallback to local rules', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    runAgents({ ...ctx, signal: controller.signal }, () => assert.fail()),
    /aborted/,
  )
  await assert.rejects(
    runAgents(ctx, () => {
      throw Error('provider down')
    }),
    /provider down/,
  )
  let count = 0
  await assert.rejects(
    runAgents({ ...ctx, signal: AbortSignal.abort() }, () => {
      count++
    }),
    /aborted/,
  )
  assert.equal(count, 0)
})

test('ShanHai access is opt-in and model observations contain only bounded metadata', async (t) => {
  const papers = Array.from({ length: 8 }, (_, i) => ({
    title_en: 'ShanHai sample #' + i,
    doi: '10.1234/sample' + i,
    year: 2022,
    id: 'private-id',
    abstract_en: 'private abstract',
    hits: [{ page: 9, si: true }],
  }))
  const fetcher = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/shanhai')
    assert.deepEqual(JSON.parse(options.body), { query: 'sample' })
    return Response.json({ count: 8, papers })
  })
  const steps = [plan(task('Scholar')), call('search_papers', { query: 'sample' })]
  const off = await run({ papers: [] }, ...steps, review([], [], 'insufficient'))
  assert.equal(fetcher.mock.callCount(), 0)
  assert.equal(off.study.verified, false)
  const { study, requests } = await run({ papers: [], shanhai: true }, ...steps, review([1]))
  assert.equal(fetcher.mock.callCount(), 1)
  assert.equal(study.records.length, 5)
  assert.equal(study.verified, true)
  assert.equal(requests[2].observations[0].evidence.metadata.length, 5)
  assert.doesNotMatch(JSON.stringify(requests), /private-id|private abstract|hits|locations|page":9/)
})

test('A malformed agent reply or error preserves completed numerical evidence and flags incomplete work', async () => {
  const { study } = await run(
    {},
    plan(task('Device')),
    call('simulate', {}),
    call('search_papers', { query: 'test' }),
  )
  assert.equal(study.kind, 'dd')
  assert.equal(study.verified, false)
  assert.ok(study.metrics.pce > 0)
  assert.equal(study.trace.at(-1).role, 'Reviewer')
  assert.equal(study.trace.at(-1).ok, false)
})

test('The finite tool budget bounds model calls even if reviews keep requesting work', async () => {
  const extra = [task('Device'), task('Device'), task('Device')]
  const responses = [plan(...extra, task('Device'))]
  for (const d of [280, 290, 300, 310]) responses.push(call('simulate', { thickness_nm: d }))
  responses.push(review([1], extra))
  for (const d of [320, 330, 340]) responses.push(call('simulate', { thickness_nm: d }))
  responses.push(review([5], extra))
  const { study, requests } = await run({}, ...responses)
  assert.equal(requests.length, 10)
  assert.equal(requests.at(-1).observations.length, 7)
  assert.equal(study.verified, false)
  assert.match(study.plan.steps[0], /budget/)
})

const browserStudy = (options) =>
  runAgents({ ...ctx, provider: 'browser', python: true, shanhai: true, ...options }, () =>
    assert.fail('Browser study attempted a provider request'),
  )

test('Browser examples run in English and Chinese without any provider, Python solver or network', async (t) => {
  const fetcher = t.mock.method(globalThis, 'fetch', () => assert.fail('No network allowed'))
  for (const lang of ['zh', 'en']) {
    const [first, all, fit] = browserExamples(lang)
    for (const prompt of [first, all]) {
      const events = []
      const s = await browserStudy({
        lang,
        prompt,
        onProgress: (e) => events.push(e),
        sweep(ds, base, python) {
          assert.equal(python, false)
          return ctx.sweep(ds, base)
        },
      })
      assert.equal(s.verified, true)
      assert.equal(s.provider, 'browser')
      assert.deepEqual(events, s.trace)
      assert.deepEqual(
        events.map((e) => e.role),
        ['Planner', ...(prompt === all ? ['Atom'] : []), 'Scholar', 'Device', 'Analyst', 'Reviewer'],
      )
      const comparison = events.at(-2)
      const previous = events.at(-3)
      assert.deepEqual(comparison.evidence.depends_on, [previous.id])
      assert.equal(comparison.evidence.ranking[0].pce_pct, Math.max(...s.series.map((r) => r.metrics.pce)))
      assert.deepEqual(previous.evidence.arguments.thicknesses, prompt === all ? [400, 600] : [300, 500, 700])
      assert.ok(s.records[0].doi)
      if (prompt === all) assert.equal(events[1].evidence.example, true)
      assert.match(report(s), /compare_pce/)
    }
    const curve = simulateDiode()
    const result = await browserStudy({ lang, prompt: fit, measured: { curve, metrics: metrics(curve) } })
    const { evidence } = result.trace.at(-2)
    assert.ok(result.verified)
    assert.deepEqual(evidence.depends_on, [2, 1])
    assert.equal(evidence.ranking[0].simulated_minus_measured_pp, result.metrics.pce - metrics(curve).pce)
    assert.equal(JSON.stringify(result.trace).includes('residuals'), false)
  }
  assert.equal(fetcher.mock.callCount(), 0)
})

test('Browser comparison blocks missing scans and mismatched irradiance while saving independent evidence', async () => {
  const prompt = browserExamples()[2]
  const missing = await browserStudy({ prompt })
  assert.equal(missing.verified, false)
  assert.equal(missing.kind, 'dd')
  assert.match(missing.trace.at(-2).detail, /Skipped.*#1/)
  assert.deepEqual(missing.trace.at(-1).evidence.evidence_ids, [2])
  const curve = simulateDiode()
  const mismatch = await browserStudy({ prompt, measured: { curve, metrics: metrics(curve, 90) } })
  assert.equal(mismatch.verified, false)
  assert.match(mismatch.trace.at(-2).detail, /Incident powers differ/)
  assert.equal(mismatch.trace.at(-2).evidence.ranking, undefined)
  const unbalanced = await browserStudy({
    prompt: browserExamples()[0],
    sweep: (ds, base) => {
      const s = ctx.sweep(ds, base)
      s.series[0].balance_error = 100
      return s
    },
  })
  assert.equal(unbalanced.verified, false)
  assert.equal(unbalanced.kind, 'scholar')
  assert.match(unbalanced.trace.at(-2).detail, /Skipped.*#2/)
})

test('Atom passes the computed formula, never the POSCAR contents, to Scholar', async () => {
  const prompt = 'Inspect the POSCAR and look up related papers.'
  const missing = await browserStudy({ prompt })
  assert.equal(missing.verified, false)
  assert.match(missing.trace[2].detail, /Skipped/)
  const local = await browserStudy({
    prompt,
    atomFile: { text: examplePOSCAR },
    papers: [{ ...refs[0], title: 'Test with CsPbI3' }],
  })
  assert.equal(local.verified, true)
  assert.equal(local.trace[2].evidence.query, 'CsPbI3')
  assert.deepEqual(local.trace[2].evidence.depends_on, [1])
  assert.doesNotMatch(JSON.stringify(local.trace), /Direct|unrelaxed/)
})

test('Browser mode handles training data, rejects unsupported tasks and never silently changes provider', async () => {
  const r = await browserStudy({ prompt: 'Train my CSV', mlFile: { text: demoCSV() } })
  assert.equal(r.verified, true)
  assert.equal(r.scores.length, 3)
  assert.ok(r.fit.shap)
  await assert.rejects(browserStudy({ prompt: 'Run VASP for my POSCAR' }), /cannot submit jobs/)
  await assert.rejects(browserStudy({ prompt: 'Compare 300–700 nm' }), /List individual thicknesses/)
  await assert.rejects(browserStudy({ prompt: 'Compare 3, 500 nm' }), /100 and 1200/)
  await assert.rejects(browserStudy({ prompt: 'What is the weather?' }), /browser team example/)
  const controller = new AbortController()
  await assert.rejects(
    browserStudy({
      prompt: browserExamples()[1],
      signal: controller.signal,
      onProgress: () => controller.abort(),
    }),
    /aborted/,
  )
})

test('Model plans can delegate comparisons using prior validated evidence and skip blocked calls', async () => {
  const rank = { ...task('Analyst', 'Rank simulated PCE'), depends_on: [1] }
  const start = plan(task('Device'), rank)
  const { study, requests } = await run(
    {},
    start,
    call('sweep', { thicknesses: [300, 500] }),
    call('compare_pce', { simulation_id: 1 }),
    review([2, 1]),
  )
  assert.ok(study.verified)
  assert.match(requests[2].task, /#1/)
  assert.equal(study.trace[2].evidence.ranking.length, 2)
  const { study: partial, requests: partialRequests } = await run(
    {},
    plan(task('Scholar'), rank, task('Device')),
    call('search_papers', { query: 'nothinghere' }),
    call('simulate', {}),
    review([3]),
  )
  assert.equal(partial.verified, false)
  assert.equal(partial.trace[2].tool, 'blocked')
  assert.deepEqual(
    partialRequests.map((r) => r.role),
    ['Planner', 'Scholar', 'Device', 'Reviewer'],
  )
  const cyclic = await run({}, plan(rank))
  assert.equal(cyclic.study.verified, false)
  assert.match(cyclic.study.trace.at(-1).detail, /dependency/)
})
