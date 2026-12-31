import test from 'node:test'
import assert from 'node:assert/strict'
import { adoptSlmeDraft, defaultSlmeInputs, validateSlmeInputs } from '../src/slmeInputs.js'
import { slme } from '../src/atomResults.js'

const inputs = { ...defaultSlmeInputs, gap: '1.40', allowed: '1.55' }
const spectrum = [
  [0, 0],
  [1, 0],
  [1.5, 100000],
  [5, 100000],
]
test('SLME fields can be entered before the spectrum. A calculation requires both energies and data.', () => {
  assert.equal(validateSlmeInputs(defaultSlmeInputs), null)
  assert.equal(validateSlmeInputs(inputs), null)
  assert.equal(validateSlmeInputs(inputs, null, true).key, 'spectrum')
  assert.equal(validateSlmeInputs(inputs, spectrum, true), null)
  for (const [key, value] of [
    ['gap', ''],
    ['allowed', ''],
    ['gap', '0'],
    ['allowed', '1.39'],
    ['allowed', '4.43'],
    ['temperature', ''],
    ['temperature', '90'],
    ['temperature', '601'],
    ['thickness', '-2'],
    ['thickness', '10000001'],
  ]) {
    assert.equal(validateSlmeInputs({ ...inputs, [key]: value }, spectrum, true).key, key)
  }
  assert.equal(
    validateSlmeInputs(
      inputs,
      [
        [0, 0],
        [1.55, 1],
      ],
      true,
    ).key,
    'allowed',
  )
  assert.equal(
    validateSlmeInputs(
      inputs,
      [
        [1.56, 1],
        [2, 2],
      ],
      true,
    ).key,
    'allowed',
  )
  assert.equal(validateSlmeInputs({ ...inputs, allowed: inputs.gap }, spectrum, true), null)
})
test('A pre-import draft is adopted once by the first spectrum. Other sources are isolated.', () => {
  const cache = new Map([[null, { slme: { inputs } }]])
  const a = { spectrum },
    b = { spectrum }
  adoptSlmeDraft(cache, [{ bands: {} }])
  assert.ok(cache.has(null))
  cache.set(a, { view: 'absorption' })
  adoptSlmeDraft(cache, [{ bands: {} }, a, b])
  assert.equal(cache.get(a).view, 'absorption')
  assert.equal(cache.get(a).slme.inputs, inputs)
  assert.ok(!cache.has(null))
  adoptSlmeDraft(cache, [b])
  assert.ok(!cache.has(b))
})
test('An allowed transition above Eg decreases the radiative fraction and efficiency, all else fixed', () => {
  const parameters = { gap: 1.4, allowed: 1.55, temperature: 300, thickness: 500 }
  const r = slme(spectrum, parameters)
  const direct = slme(spectrum, { ...parameters, gap: 1.55 })
  assert.ok(Math.abs(r.fr - Math.exp(-0.15 / (8.617333262145e-5 * 300))) < 1e-12)
  assert.equal(r.jsc, direct.jsc)
  assert.ok(r.pce < direct.pce)
})
