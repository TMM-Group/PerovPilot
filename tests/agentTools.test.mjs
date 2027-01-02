import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agentTools, validateTool } from '../src/agentTools.js'

const turn = { prompt: 'Inspect my POSCAR', observations: [] }
const check = (role, name, args, ctx = turn) => validateTool(role, name, args, ctx)
const invalid = (...call) => assert.throws(() => check(...call), { message: 'invalidTool' })

test('personal API tools are restricted by role with closed, independent schemas', () => {
  const tools = agentTools('Device')
  assert.deepEqual(
    tools.map((t) => t.function.name),
    ['simulate', 'sweep', 'stack'],
  )
  assert.ok(tools.every((t) => t.type === 'function' && !t.function.parameters.additionalProperties))
  assert.throws(() => agentTools('constructor'), /invalidTool/)
  tools[0].function.parameters.properties.script = { type: 'string' }
  invalid('Device', 'simulate', { script: 'anything' })
  invalid('Device', 'train_csv', {})
  invalid('Analyst', '__proto__', {})
  invalid('Device', 'simulate', JSON.parse('{"__proto__":{}}'))
  invalid('Atom', 'inspect_structure', { example: true })
  check('Atom', 'inspect_structure', { example: true }, { ...turn, prompt: '检查示例 POSCAR' })
  assert.deepEqual(check('Scholar', 'search_papers', { query: ' 叠层  ' }), { query: '叠层' })
  invalid('Scholar', 'search_papers', { query: ' ' })
  check('Scholar', 'search_atlas', { query: '' })
})

test('typed arguments reject out-of-domain simulations, invalid scans and training parameters', () => {
  check('Device', 'simulate', {})
  check('Device', 'stack', { scan: true, ion_cm3: 1e17, scan_rate: 0.001 })
  for (const value of [null, Infinity, NaN, 99, 1201, '500', true])
    invalid('Device', 'simulate', { thickness_nm: value })
  for (const thicknesses of [[500], [400, 400], [100, 1201]]) invalid('Device', 'sweep', { thicknesses })
  for (const field of ['ion_cm3', 'ion_diffusion', 'scan_rate'])
    invalid('Device', 'stack', { scan: false, [field]: 0.001 })
  invalid('Device', 'stack', { scan: true, trap_left: 1e14 })
  invalid('Analyst', 'analyze_jv', { fit: 1 })
  const train = { target: 'PCE', features: ['thickness'], group: '', folds: 5 }
  check('Analyst', 'train_csv', train)
  for (const patch of [
    { folds: 2.5 },
    { folds: 11 },
    { target: 'a'.repeat(81) },
    { features: [] },
    { group: null },
  ])
    invalid('Analyst', 'train_csv', { ...train, ...patch })
})

test('a plan can depend only on earlier distinct operations', () => {
  const task = { agent: 'Device', task: 'Sweep' }
  const plan = (deps) => ({
    summary: 'Compare',
    tasks: [task, { agent: 'Analyst', task: 'Rank', depends_on: deps }],
  })
  check('Planner', 'plan_study', plan([1]))
  for (const deps of [[1, 1], [2], [0], ['1']]) invalid('Planner', 'plan_study', plan(deps))
  for (const patch of [{ agent: 'Planner' }, { task: ' ' }, { tool: 'simulate' }])
    invalid('Planner', 'plan_study', { summary: 'Compare', tasks: [{ ...task, ...patch }] })
})

test('comparison, review and follow-ups must reference successful tool evidence', () => {
  const ctx = {
    ...turn,
    observations: [
      { id: 1, role: 'Device', tool: 'sweep', ok: true },
      { id: 2, role: 'Analyst', tool: 'analyze_jv', ok: true },
      { id: 3, role: 'Device', tool: 'simulate', ok: true },
      { id: 4, role: 'Device', tool: 'sweep', ok: false },
    ],
  }
  check('Analyst', 'compare_pce', { simulation_id: 1 }, ctx)
  check('Analyst', 'compare_pce', { simulation_id: 3, measured_id: 2 }, ctx)
  for (const args of [{ simulation_id: 3 }, { simulation_id: 4 }, { simulation_id: 1, measured_id: 3 }])
    invalid('Analyst', 'compare_pce', args, ctx)
  const review = { summary: 'Ranked', verdict: 'accept', steps: ['Validate'], evidence_ids: [1], tasks: [] }
  check('Reviewer', 'review_study', review, ctx)
  for (const patch of [{ evidence_ids: [4] }, { evidence_ids: [] }, { verdict: 'revise' }, { steps: [] }])
    invalid('Reviewer', 'review_study', { ...review, ...patch }, ctx)
  const follow = { agent: 'Device', task: 'Try new range' }
  const revise = {
    ...review,
    verdict: 'revise',
    tasks: [follow, { agent: 'Analyst', task: 'Rank again', depends_on: [5] }],
  }
  check('Reviewer', 'review_study', revise, ctx)
  invalid('Reviewer', 'review_study', { ...revise, tasks: [{ ...follow, depends_on: [4] }] }, ctx)
  invalid('Reviewer', 'review_study', { ...revise, verdict: 'accept' }, ctx)
})
