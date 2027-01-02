import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configure, removeConnection } from '../src/personalModel.js'
import { runAgents } from '../src/agents.js'
import { initialDD, refs, thicknessSeries } from '../src/pilot.js'
import { solveDD } from '../src/drift.js'

const key = 'fixture-not-a-real-key'
const provider = 'personal-compatible'
const url = 'https://example.test/v1/chat/completions'
const study = {
  provider,
  prompt: 'Inspect example POSCAR, look up perovskite papers and rank efficiency at 300, 500, 700 nm.',
  papers: refs,
  dd: initialDD,
  sweep(ds, base, python) {
    assert.equal(!!python, false)
    const series = thicknessSeries(ds, base).map((parameters) => ({ ...solveDD(parameters), parameters }))
    return { ...series[0], kind: 'sweep', series }
  },
}
const call = (name, args) => ({ type: 'function', function: { name, arguments: JSON.stringify(args) } })
const answer = (...calls) =>
  Response.json({ choices: [{ message: { tool_calls: calls }, finish_reason: 'tool_calls' }] })
const plan = (...tasks) => call('plan_study', { summary: 'Check the cell and rank efficiencies.', tasks })
const work = (agent, task, depends_on = []) => ({ agent, task, depends_on })
const review = (ids, tasks = []) =>
  call('review_study', {
    summary: 'Inspect the evidence.',
    steps: ['Repeat the comparison.'],
    evidence_ids: ids,
    tasks,
    verdict: tasks.length ? 'revise' : 'accept',
  })
const atom = work('Atom', 'Inspect example POSCAR.')
function fixture(t, serve, id = provider) {
  configure(id, key, 'model-a', url)
  const requests = []
  t.mock.method(globalThis, 'fetch', async (address, opts) => {
    requests.push({ address, opts, body: JSON.parse(opts.body) })
    return serve(requests.length - 1)
  })
  t.after(() => removeConnection(id))
  return requests
}
test('personal endpoint delegates four specialists and an independent revision without Python', async (t) => {
  const responses = [
    plan(
      atom,
      work('Scholar', 'Find perovskite'),
      work('Device', 'Compare thicknesses'),
      work('Analyst', 'Rank the sweep', [3]),
    ),
    call('inspect_structure', { example: true }),
    call('search_papers', { query: 'perovskite' }),
    call('sweep', { thicknesses: [300, 500, 700] }),
    call('compare_pce', { simulation_id: 3 }),
    review([3, 4], [work('Device', 'Refine around the best sample', [4])]),
    call('sweep', { thicknesses: [450, 550] }),
    review([5, 4, 3, 2, 1]),
  ]
  const requests = fixture(t, (i) => answer(responses[i]))
  const r = await runAgents({
    ...study,
    atomFile: { text: 'PRIVATE-FILE' },
    papers: refs.map((p) => ({ ...p, abstract: 'PRIVATE-ABSTRACT' })),
  })
  assert.ok(r.verified)
  assert.equal(r.agentModel, 'model-a')
  assert.equal(r.trace.length, 8)
  assert.equal(r.trace[4].evidence.ranking.length, 3)
  assert.equal(requests.length, 8)
  for (const [index, { address, opts, body }] of requests.entries()) {
    assert.equal(address, url)
    assert.equal(opts.headers.Authorization, 'Bearer ' + key)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'error')
    assert.equal(body.model, 'model-a')
    assert.equal(body.stream, false)
    assert.equal(body.messages.length, 2)
    assert.ok(body.tools.some((t) => t.function.name === responses[index].function.name))
    for (const marker of ['PRIVATE-FILE', 'PRIVATE-ABSTRACT', key]) assert.ok(!opts.body.includes(marker))
  }
  const input = JSON.parse(requests.at(-1).body.messages[1].content)
  assert.equal(input.observations.length, 5)
  assert.equal(input.round, 2)
  assert.equal(input.observations[3].evidence.simulation_id, 3)
  assert.ok(!JSON.stringify(r).includes(key))
  assert.ok(!JSON.stringify(r).includes('PRIVATE-ABSTRACT'))
  assert.ok(!JSON.stringify(input).includes('curve'))
})
for (const [id, url] of [
  ['personal-deepseek', 'https://api.deepseek.com/chat/completions'],
  ['personal-kimi', 'https://api.moonshot.cn/v1/chat/completions'],
]) {
  test(id + ' uses only the selected vendor and validates an actual POSCAR inspection', async (t) => {
    const requests = fixture(
      t,
      (i) => answer([plan(atom), call('inspect_structure', { example: true }), review([1])][i]),
      id,
    )
    const r = await runAgents({ ...study, provider: id, lang: 'zh' })
    assert.ok(r.verified)
    assert.equal(r.kind, 'atom')
    assert.equal(r.trace[1].evidence.formula, 'CsPbI3')
    assert.equal(requests.length, 3)
    assert.ok(requests.every((r) => r.address === url))
    if (id === 'personal-deepseek') assert.equal(requests[0].body.thinking.type, 'disabled')
  })
}
test('plain text, malformed plans and multiple calls cannot launch a specialist or reach the gateway', async (t) => {
  const requests = fixture(
    t,
    (i) =>
      [
        Response.json({ choices: [{ message: { content: 'Finished' } }] }),
        answer(plan(atom), plan(atom)),
        answer(plan(work('Shell', 'execute'))),
        answer(plan(work('Device', 'private ' + key))),
        new Response('sensitive provider text', { status: 401 }),
      ][i],
  )
  for (let i = 0; i < 4; i++) await assert.rejects(runAgents(study), /Invalid tool/)
  await assert.rejects(runAgents(study), /rejected your key/)
  assert.equal(requests.length, 5)
  assert.ok(requests.every((r) => r.address === url))
})
test('invalid specialist parameters never trigger computation or a successful review', async (t) => {
  const requests = fixture(t, (i) =>
    answer(i ? call('sweep', { thicknesses: [50, 500] }) : plan(work('Device', 'sweep'))),
  )
  let called = false
  const r = await runAgents({
    ...study,
    sweep: () => {
      called = true
    },
  })
  assert.ok(!called)
  assert.ok(!r.verified)
  assert.equal(requests.length, 2)
  assert.match(r.trace.at(-1).detail, /Invalid tool/)
})
test('changing an endpoint mid-study never transfers evidence to the new endpoint', async (t) => {
  const requests = fixture(t, () => answer(plan(atom)))
  const r = await runAgents({
    ...study,
    onProgress: () => configure(provider, key, 'model-a', 'https://other.test'),
  })
  assert.equal(requests.length, 1)
  assert.equal(r.verified, false)
  assert.match(r.trace.at(-1).detail, /Connection changed/)
})
test('offline, revoked and stopped runs do not call an endpoint', async (t) => {
  const requests = fixture(t, () => answer(plan(atom)))
  await assert.rejects(runAgents({ ...study, prompt: 'local only' }), /Local rules/)
  await assert.rejects(runAgents({ ...study, signal: AbortSignal.abort() }), { name: 'AbortError' })
  removeConnection(provider)
  await assert.rejects(runAgents(study), /Configure the model/)
  assert.equal(requests.length, 0)
})
