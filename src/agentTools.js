// Mirror perovpilot/agents.py for direct model calls. The same closed schemas
// describe the provider's options and validate untrusted arguments before use.
import { exampleRequested } from './browserTeam.js'

const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength })
const choice = (...values) => ({ type: 'string', enum: values })
const bool = { type: 'boolean' }
const number = (minimum, maximum) => ({ type: 'number', minimum, maximum })
const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum })
const array = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems })
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const tool = (name, description, properties, required) => ({
  type: 'function',
  function: { name, description, parameters: object(properties, required) },
})

const id = integer(1, 7)
const instruction = string(320)
const task = object(
  {
    agent: choice('Scholar', 'Device', 'Analyst', 'Atom'),
    task: instruction,
    depends_on: {
      ...array(id, 0, 6),
      description: 'Earlier specialist IDs required for this task. Omit for independent work.',
    },
  },
  ['agent', 'task'],
)
const thickness = number(100, 1200)
const device = {
  thickness_nm: thickness,
  mobility: number(0.1, 100),
  lifetime_ns: number(1, 2000),
  generation: number(1e19, 1e22),
  epsilon_r: number(5, 80),
  bandgap_ev: number(1, 2.3),
  temperature_k: number(250, 350),
}
const atlas = { query: string(160, 0) }
const tools = {
  Planner: [
    tool('plan_study', 'Delegate one local tool operation per task, in dependency order.', {
      summary: string(400),
      tasks: array(task, 1, 4),
    }),
  ],
  Reviewer: [
    tool('review_study', 'Provide tasks only for revise. Cite successful tool IDs, primary result first.', {
      verdict: choice('accept', 'revise', 'insufficient'),
      summary: string(700),
      steps: array(instruction, 1, 5),
      evidence_ids: array(id, 0, 7),
      tasks: array(task, 0, 3),
    }),
  ],
  Scholar: [
    tool('search_papers', 'Search indexed papers with short AND keywords or a DOI.', { query: string(160) }),
    tool(
      'search_atlas',
      'Search synced Atlas devices by composition or DOI. Empty query selects all.',
      atlas,
    ),
  ],
  Device: [
    tool(
      'simulate',
      'Run a steady single-absorber simulation. Omit overrides to keep current Device settings.',
      device,
      [],
    ),
    tool('sweep', 'Sweep distinct thicknesses in nm. Average generation scales with absorption.', {
      thicknesses: array(thickness, 2, 7),
    }),
    tool(
      'stack',
      'Simulate a multilayer device. Set scan=true for ions or hysteresis. Offset in eV, traps in cm⁻², diffusion in cm²/s, rate in V/s.',
      {
        ...device,
        scan: bool,
        htl_nm: number(5, 200),
        etl_nm: number(5, 200),
        htl_mu: number(0.001, 100),
        etl_mu: number(0.001, 100),
        htl_offset: number(-0.2, 0.3),
        etl_offset: number(-0.2, 0.3),
        trap_left: number(0, 1e13),
        trap_right: number(0, 1e13),
        ion_cm3: number(0, 1e17),
        ion_diffusion: number(1e-15, 1e-8),
        scan_rate: number(0.001, 10),
      },
      ['scan'],
    ),
  ],
  Analyst: [
    tool('analyze_jv', 'Calculate measured J–V metrics. Set fit=true to fit diode parameters.', {
      fit: bool,
    }),
    tool(
      'compare_pce',
      'Rank a Device sweep by PCE or compare a Device simulation or sweep with an earlier analyze_jv measurement.',
      {
        simulation_id: id,
        measured_id: id,
      },
      ['simulation_id'],
    ),
    tool('train_csv', 'Compare regressors and SHAP on the current CSV. Reuse exact column names.', {
      target: string(80),
      features: array(string(80), 1, 6),
      group: { ...string(80, 0), description: 'Group column name, or empty for row-wise folds.' },
      folds: integer(2, 10),
    }),
    tool(
      'train_atlas',
      'Predict PCE from Atlas process and structure features, grouped by paper. Empty query selects all.',
      atlas,
    ),
  ],
  Atom: [
    tool(
      'inspect_structure',
      'Inspect formula and lattice geometry. Set example=true only if the user explicitly requested an example POSCAR.',
      { example: bool },
      [],
    ),
  ],
}

function ensure(ok) {
  if (!ok) throw Error('invalidTool')
}

function forRole(role) {
  ensure(typeof role === 'string' && Object.hasOwn(tools, role))
  return tools[role]
}

export function agentTools(role) {
  return structuredClone(forRole(role))
}

// Interpret only the JSON Schema subset defined above. Build a new object
// from known fields. No type coercion, implicit defaults or unknown keys.
function validate(schema, value) {
  switch (schema.type) {
    case 'object': {
      ensure(value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
      ensure(schema.required.every((key) => Object.hasOwn(value, key)))
      const result = {}
      for (const key of Object.keys(value)) {
        ensure(Object.hasOwn(schema.properties, key))
        result[key] = validate(schema.properties[key], value[key])
      }
      return result
    }
    case 'array':
      ensure(Array.isArray(value) && value.length >= schema.minItems && value.length <= schema.maxItems)
      return Array.from(value, (item) => validate(schema.items, item))
    case 'string': {
      ensure(typeof value === 'string')
      if (schema.enum) {
        ensure(schema.enum.includes(value))
        return value
      }
      const trimmed = value.trim()
      const size = Array.from(trimmed).length
      ensure(size >= schema.minLength && size <= schema.maxLength)
      return trimmed
    }
    case 'boolean':
      ensure(typeof value === 'boolean')
      return value
    case 'integer':
    case 'number':
      ensure(Number.isFinite(value) && value >= schema.minimum && value <= schema.maximum)
      ensure(schema.type !== 'integer' || Number.isInteger(value))
      return value
    default:
      throw Error('invalidTool')
  }
}

export function validateTool(role, toolName, args, turn) {
  const spec = forRole(role).find((item) => item.function.name === toolName)
  ensure(spec)
  const data = validate(spec.function.parameters, args)
  ensure(Array.isArray(turn?.observations) && (!turn.role || turn.role === role))
  const observations = turn.observations
  const successes = new Map(observations.filter((o) => o?.ok === true).map((o) => [o.id, o]))
  if (toolName === 'plan_study' || toolName === 'review_study') {
    const prior = new Set(successes.keys())
    data.tasks.forEach(({ depends_on: deps = [] }, i) => {
      ensure(new Set(deps).size === deps.length && deps.every((n) => prior.has(n)))
      prior.add(observations.length + i + 1)
    })
    if (toolName === 'review_study') {
      ensure(data.evidence_ids.every((n) => successes.has(n)))
      ensure(data.verdict !== 'accept' || data.evidence_ids.length)
      ensure((data.verdict === 'revise') === Boolean(data.tasks.length))
    }
  }
  if (toolName === 'compare_pce') {
    const sim = successes.get(data.simulation_id)
    ensure(sim?.role === 'Device' && ['simulate', 'sweep'].includes(sim.tool))
    if (data.measured_id === undefined) ensure(sim.tool === 'sweep')
    else {
      const measured = successes.get(data.measured_id)
      ensure(measured?.role === 'Analyst' && measured.tool === 'analyze_jv')
    }
  }
  if (toolName === 'sweep') ensure(new Set(data.thicknesses).size === data.thicknesses.length)
  if (toolName === 'stack' && !data.scan)
    ensure(!['ion_cm3', 'ion_diffusion', 'scan_rate'].some((k) => Object.hasOwn(data, k)))
  if (toolName === 'inspect_structure' && data.example)
    ensure(typeof turn.prompt === 'string' && exampleRequested(turn.prompt))
  return data
}
