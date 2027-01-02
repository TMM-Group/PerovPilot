import test from 'node:test'
import assert from 'node:assert/strict'
import { examplePOSCAR, vaspInputs } from '../src/atom.js'
import {
  localCompute,
  submitInputs,
  parsePotential,
  jobRequest,
  rememberJob,
  lastJob,
} from '../src/AtomJobs.js'

const t = (en) => en
const vasp = { engine: 'vasp', soc: false }
const id = '0123456789abcdef'.repeat(2)

test('The web app never tries to reach a loopback service from a hosted page', async (ctx) => {
  for (const origin of ['http://127.0.0.1:8765', 'http://localhost:8765', 'http://[::1]:8765'])
    assert.ok(localCompute(new URL(origin)))
  for (const origin of [
    'https://research.example',
    'http://localhost.example:8765',
    'file:///',
    'http://127.0.0.1:5173',
    'http://192.168.0.1:8765',
  ])
    assert.ok(!localCompute(new URL(origin)))
  ctx.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected connection')
  })
  await assert.rejects(jobRequest({ id }, t), /local Python/)
})

test('Submit only the inputs shown for the current structure and engine', () => {
  for (const sampling of ['mesh', 'spacing']) {
    const files = vaspInputs(examplePOSCAR, { sampling })
    const payload = { ...files, POTCAR: 'private', command: 'ignored' }
    assert.deepEqual(submitInputs(vasp, payload, files.POSCAR, 'static', t), files)
    for (const engine of ['nep', 'mace'])
      assert.deepEqual(submitInputs({ engine }, payload, files.POSCAR, 'static', t), { POSCAR: files.POSCAR })
    assert.throws(() => submitInputs(vasp, payload, 'changed', 'static', t), /Generate/)
    assert.throws(() => submitInputs(vasp, payload, files.POSCAR, 'bands', t), /CHGCAR/)
    assert.throws(() => submitInputs(vasp, payload, files.POSCAR, 'soc', t), /SOC/)
    assert.throws(() => submitInputs({ ...vasp, soc: true }, payload, files.POSCAR, 'static', t), /SOC/)
  }
})

test('ML potential rows retain POSCAR order and recompute force magnitudes', () => {
  for (const engine of ['nep', 'mace']) {
    const result = {
      engine,
      natoms: 2,
      energy_eV: -9.251,
      forces_eV_A: [
        [3, 4, 0],
        [-2, 0, 0],
      ],
      max_force_eV_A: 6,
      formula: 'Si2',
      model_sha256: id.repeat(2),
    }
    const { format, potential } = parsePotential(engine + ' (1).json', JSON.stringify(result))
    assert.equal(format, engine.toUpperCase())
    assert.deepEqual(potential.rows, [
      [1, 3, 4, 0, 5],
      [2, -2, 0, 0, 2],
    ])
    assert.equal(potential.energy, -9.251)
    assert.equal(potential.max, 5)
    assert.equal(potential.hash, id.repeat(2))
  }
})

test('Reject mismatched or malformed potential results', () => {
  const valid = { engine: 'nep', natoms: 1, energy_eV: -4, forces_eV_A: [[0, 0, 0]] }
  assert.throws(() => parsePotential('mace.json', JSON.stringify(valid)))
  for (const change of [
    { natoms: 2 },
    { energy_eV: null },
    { forces_eV_A: [[0, 0]] },
    { forces_eV_A: [[0, '0', 0]] },
  ])
    assert.throws(() => parsePotential('nep.json', JSON.stringify({ ...valid, ...change })), /forces_eV_A/)
  assert.throws(() => parsePotential('nep.json', JSON.stringify(valid).replace('-4', '1e400')))
})

test('Job requests stay same-origin and only receive supported outputs', async (ctx) => {
  globalThis.location = new URL('http://127.0.0.1:8765')
  ctx.after(() => {
    delete globalThis.location
  })
  const calls = []
  ctx.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push([url, opts])
    return Response.json({
      id,
      status: 'completed',
      files: ['OUTCAR', 'mace.json', 'POTCAR', '../foo', ['DOSCAR']],
      skipped: ['vasprun.xml', 'stdout'],
    })
  })
  await assert.rejects(jobRequest({ id: '../foo' }, t))
  await assert.rejects(jobRequest({ id, name: 'POTCAR' }, t))
  assert.equal(calls.length, 0)
  const submit = { profile: 'cpu', confirmed: true, files: vaspInputs(examplePOSCAR) }
  const job = await jobRequest({ submit }, t)
  assert.deepEqual(job.files, ['OUTCAR', 'mace.json'])
  assert.deepEqual(job.skipped, ['vasprun.xml'])
  assert.deepEqual(JSON.parse(calls[0][1].body), submit)
  await jobRequest({ id }, t)
  await jobRequest({ id, cancel: true }, t)
  assert.deepEqual(
    calls.map(([url, opts]) => [url, opts.method || 'GET']),
    [
      ['/api/jobs', 'POST'],
      ['/api/jobs/' + id, 'GET'],
      ['/api/jobs/' + id + '/cancel', 'POST'],
    ],
  )
  for (const [, opts] of calls) {
    assert.equal(opts.mode, 'same-origin')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
  }
})

test('Persist only the latest job ID and title in this tab', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  let value
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { setItem: (_, v) => (value = v), getItem: () => value },
  })
  try {
    rememberJob({ id, title: 'Si2', files: ['nep.json'], status: 'completed' })
    assert.deepEqual(JSON.parse(value), { id, title: 'Si2' })
    assert.deepEqual(lastJob(), { id, title: 'Si2' })
    value = JSON.stringify({ id: [id], title: 'Si2' })
    assert.equal(lastJob(), null)
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else delete globalThis.sessionStorage
  }
})
