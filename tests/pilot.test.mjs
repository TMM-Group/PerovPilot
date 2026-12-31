import test from 'node:test'
import assert from 'node:assert/strict'
import { planLocal, thicknessSeries, baseline, report } from '../src/pilot.js'
test('Bilingual planning and units', () => {
  for (const q of ['比较 300、500、700 nm 的吸收层厚度', 'Compare thicknesses 300 nm, 500 nm and 700 nm']) {
    assert.deepEqual(planLocal(q).thicknesses, [300, 500, 700])
    assert.equal(planLocal(q).action, 'sweep')
  }
  assert.equal(planLocal('Analyze a J–V curve').action, 'analyst')
  assert.equal(planLocal('查找钙钛矿论文').action, 'scholar')
  assert.equal(planLocal('DFT POSCAR').action, 'atom')
  assert.equal(planLocal('泊松方程').action, 'device')
  assert.throws(() => planLocal(''))
})
test('Control generation and report scope', () => {
  assert.throws(() => thicknessSeries([40]))
  const s = thicknessSeries([])
  assert.equal(s[1].generation, 3e21)
  assert.ok(s[0].generation > s[2].generation)
  assert.ok(s[0].generation * 300 < s[2].generation * 700)
  assert.match(report(baseline), /equivalent-circuit/)
})
import { reviewSweep } from '../src/pilot.js'
test('Screening compares computed values and flags a boundary result', () => {
  const s = {
    series: [21, 23, 25].map((pce, i) => ({
      label: String(300 + i * 100),
      parameters: { thickness_nm: 300 + i * 100 },
      metrics: { pce },
    })),
  }
  const plan = reviewSweep(s, '目标效率 24%', 'zh')
  assert.match(plan.steps[0], /有 1 个/)
  assert.match(plan.steps[1], /2.000/)
  assert.match(plan.steps[2], /边界/)
})
