import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runAgents } from '../src/agents.js'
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
