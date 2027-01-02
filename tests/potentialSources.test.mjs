import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parsePotential } from '../src/AtomJobs.js'
import { browserPlan } from '../src/browserTeam.js'
import { route } from '../src/conversation.js'
import { guide } from '../src/knowledge.js'
import { modelSHA, exportPotential } from '../src/nepStudy.js'
import { planLocal, report } from '../src/pilot.js'
import { potentialCredits, potentialGuide, potentialSources } from '../src/potentialSources.js'

const t = (en) => en
const urls = (...args) =>
  potentialSources(...args)
    .map(([, url]) => url)
    .join('\n')

test('ML potential attribution separates calculator, checkpoint and optimizer', () => {
  const local = urls('nep', 'f'.repeat(64))
  assert.match(local, /joss\.06264/)
  assert.doesNotMatch(local, /s43588-026-01009-6|Si_2022/)
  assert.match(urls('nep', modelSHA), /nep89_20250409\.txt/)
  assert.doesNotMatch(urls('mace', modelSHA), /nep89_20250409|joss\.06264/)
  assert.match(urls('mace'), /s42256-024-00956-x/)
  assert.match(urls('nep89', modelSHA, 'md'), /1\.442716/)
  assert.doesNotMatch(urls('nep89', modelSHA, 'md'), /BF01589116|joss\.06264/)
  assert.match(urls('nep89', modelSHA, 'relax'), /BF01589116/)
  assert.doesNotMatch(urls('nep89', modelSHA, 'single'), /BF01589116|1\.442716/)
  const credits = potentialCredits(t).flatMap(([, sources]) => sources.map(([, url]) => url))
  const notes = readFileSync(new URL('../docs/ml-potentials.md', import.meta.url), 'utf8')
  assert.ok(notes.includes(modelSHA))
  for (const url of credits) if (url !== potentialGuide) assert.ok(notes.includes(url), url)
})

test('Imported NEP89 and local MACE give method-specific report sources without accepting arbitrary links', () => {
  const file = exportPotential(
    { sites: [{ element: 'Si' }], formula: 'Si' },
    {
      frames: [{ energy: -1, fmax: 0 }],
      forces: [[0, 0, 0]],
      positions: [[0, 0, 0]],
      status: 'complete',
      settings: { task: 'md' },
    },
  )
  const row = parsePotential('nep.json', file).potential
  assert.equal(row.browserTask, 'md')
  const altered = { ...JSON.parse(file), reference: 'https://example.invalid' }
  assert.equal(parsePotential('nep.json', JSON.stringify(altered)).potential.browserTask, undefined)
  const combined = report({
    kind: 'atom',
    parameters: {
      files: [
        { engine: 'nep89', task: row.browserTask, model_sha256: row.hash },
        { engine: 'mace' },
        { engine: 'mace' },
      ],
    },
  })
  assert.match(combined, /s43588-026-01009-6/)
  assert.match(combined, /1\.442716/)
  assert.doesNotMatch(combined, /BF01589116|joss\.06264/)
  assert.equal(combined.match(/s42256-024-00956-x/g).length, 1)
  assert.doesNotMatch(
    report({ kind: 'atom', parameters: { files: [{ name: 'OUTCAR' }] } }),
    /ML potential references/,
  )
})

test('Atom guidance stays separate from device simulation and tabular model training', () => {
  for (const q of [
    'NEP89 的训练数据来源',
    '如何使用机器学习势？',
    '用 MACE 模拟钙钛矿电池晶胞',
    'Run MD for a 2 nm cell',
    'Molecular dynamics',
    '分子动力学',
  ]) {
    const plan = planLocal(q)
    assert.equal(plan.action, 'atom')
    assert.equal(route(q, plan), 'chat')
    assert.equal(guide(q, 'zh').url, potentialGuide)
    assert.throws(() => browserPlan(q, t), /Use Atom/)
  }
  assert.equal(planLocal('机器学习模型训练').action, 'analyst')
  assert.equal(planLocal('Find NEP89 papers').action, 'scholar')
  assert.equal(route('打开晶体计算', planLocal('打开晶体计算')), 'open')
  assert.doesNotThrow(() => browserPlan('Find papers on “NEP89”', t))
})
