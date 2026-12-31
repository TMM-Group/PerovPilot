import React, { useState } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { usePP } from './util.js'
import { displayLimit } from './crystalBoundary.js'
import { pairKey } from './crystalBonds.js'
import { Distance } from './CrystalBonds.jsx'

export function BoundaryWarning({ code }) {
  const { t } = usePP()
  if (!code) return null
  const labels = {
    range: t(
      'Use increasing limits between −1000 and 1000.',
      '每轴的起点须小于终点，取值须在 −1000 和 1000 之间。',
    ),
    empty: t(
      'No sites in this range. Widen it or include the end faces.',
      '此范围没有原子，请扩大范围或勾选补全边界原子。',
    ),
    capacity: t(
      `More than ${displayLimit} positions. Reduce the range or bond length.`,
      `超过 ${displayLimit} 个显示位置，请缩小范围或键长。`,
    ),
    search: t(
      'Too many images to search. Reduce the maximum bond length.',
      '需要搜索的周期位置过多，请减小最长键长。',
    ),
  }
  return (
    <p className="bond-message" role="status">
      {labels[code]}
    </p>
  )
}

export default function CrystalBoundary({
  model,
  settings,
  update,
  apply,
  reset,
  close,
  openBonds,
  periodic,
  togglePeriodic,
  style,
  setStyle,
}) {
  const { t } = usePP()
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState(null)
  const { coordination, rules } = settings
  const { pairs, colors, range, extraCount } = model
  const active = Boolean(coordination)
  const first =
    pairs.find((p) => p.enabled && p.count && p.a !== p.b) ||
    pairs.find((p) => p.enabled && p.count) ||
    pairs[0]
  const { from, to } = coordination ?? { from: first.a, to: first.b }
  const key = pairKey(from, to)
  const pair = pairs.find((p) => p.key === key)
  const rule = rules[key] || {}
  const changePair = (patch) =>
    update({ ...settings, rules: { ...rules, [key]: { ...rule, ...patch, enabled: true } } })
  const limits = draft ?? range
  function pick(from, to) {
    const k = pairKey(from, to)
    update({
      ...settings,
      coordination: { from, to },
      rules: { ...rules, [k]: { ...rules[k], enabled: true } },
    })
  }
  function changeLimit(i, j, value) {
    setError(null)
    setDraft(limits.map((row, k) => (k === i ? row.map((v, s) => (s === j ? value : v)) : row)))
  }
  const handle = (e) => {
    e.preventDefault()
    if (limits.flat().some((v) => v === '')) return setError('range')
    const problem = apply(limits.map((row) => row.map(Number)))
    setError(problem)
    if (!problem) setDraft(null)
  }
  return (
    <section
      className="bond-panel bounds-panel"
      aria-label={t('Boundary settings', '边界设置')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className="bond-heading">
        <b>{t('Boundary', '边界设置')}</b>
        <output>{t(`${model.atoms.length} atoms`, `显示 ${model.atoms.length} 个原子`)}</output>
        <button
          className="link"
          onClick={() => {
            setDraft(null)
            setError(null)
            reset()
          }}
        >
          {t('Reset', '恢复默认')}
        </button>
        <button className="icon" aria-label={t('Close boundary settings', '关闭边界设置')} onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="bond-scroll">
        <form onSubmit={handle} className="boundary-range">
          <div className="row">
            <b>{t('Fractional range', '分数坐标范围')}</b>
            <button className="outline" disabled={!draft} type="submit">
              {t('Apply', '应用范围')}
            </button>
          </div>
          {limits.map(([lo, hi], i) => (
            <div className="bounds-row" key={i}>
              <b>{'xyz'[i]}</b>
              {[lo, hi].map((v, j) => (
                <React.Fragment key={j}>
                  {j === 1 && <span>–</span>}
                  <input
                    type="number"
                    step="any"
                    aria-label={'xyz'[i] + ' ' + (j ? t('end', '终点') : t('start', '起点'))}
                    value={v}
                    disabled={model.layerAxis === i}
                    onChange={(e) => changeLimit(i, j, e.target.value)}
                  />
                </React.Fragment>
              ))}
            </div>
          ))}
          <BoundaryWarning code={error} />
          {model.layerAxis != null && (
            <span className="bond-note">
              {t('Vacuum axis fixed to one layer.', '真空方向固定显示一层。')}
            </span>
          )}
          <label className="inline">
            <input type="checkbox" checked={periodic} onChange={(e) => togglePeriodic(e.target.checked)} />
            {t('Include upper faces', '包含各轴终点的原子')}
          </label>
          <span className="bond-note">
            {model.boundaryCount
              ? t(
                  `${model.boundaryCount} equivalent boundary positions. `,
                  `可补全 ${model.boundaryCount} 个等价位置。`,
                )
              : t('No atoms exactly on these upper faces. ', '当前终点所在的面上没有原子。')}
            {t(
              'The box filters the drawing only. Site numbers and POSCAR are unchanged.',
              '显示范围只影响绘图，位点编号与 POSCAR 不变。',
            )}
          </span>
        </form>
        <div className="boundary-range">
          <div className="row">
            <b>{t('Bond search', '连键搜索')}</b>
            <button className="link" onClick={openBonds}>
              {t('Bonds', '化学键')}
              <ArrowRight size={13} />
            </button>
          </div>
          <select
            aria-label={t('Boundary mode', '边界模式')}
            value={active ? 'coordination' : 'inside'}
            onChange={(e) =>
              e.target.value === 'inside' ? update({ ...settings, coordination: null }) : pick(from, to)
            }
          >
            <option value="inside">{t('Inside range only', '仅在范围内连键')}</option>
            <option value="coordination">{t('Complete coordination across cells', '跨晶胞补全配位')}</option>
          </select>
          {active && pair ? (
            <>
              <div className="bounds-coord">
                {[from, to].map((element, i) => (
                  <label key={i}>
                    {i ? t('Neighbor A2', '配位原子 A2') : t('Center A1', '中心原子 A1')}
                    <select
                      value={element}
                      onChange={(e) => (i ? pick(from, e.target.value) : pick(e.target.value, to))}
                    >
                      {[...colors.keys()].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {['min', 'max'].map((field, i) => (
                  <label key={field}>
                    {i ? t('Max (Å)', '最长键长 (Å)') : t('Min (Å)', '最短键长 (Å)')}
                    <Distance
                      label={
                        i
                          ? t('A1–A2 maximum (Å)', 'A1–A2 最长键长 (Å)')
                          : t('A1–A2 minimum (Å)', 'A1–A2 最短键长 (Å)')
                      }
                      value={rule[field]}
                      start={i ? pair.autoMax : pair.autoMin}
                      invalid={!pair.valid}
                      placeholder={String(+(i ? pair.autoMax : pair.autoMin).toFixed(4))}
                      onChange={(value) => changePair({ [field]: value })}
                    />
                  </label>
                ))}
              </div>
              {!pair.enabled ? (
                <button className="outline" onClick={() => pick(from, to)}>
                  {t('Enable pair', '启用元素对')} {from}–{to}
                </button>
              ) : (
                <div className="bounds-status" aria-live="polite">
                  <span>
                    {t(`${extraCount} external atoms`, `补全 ${extraCount} 个外部原子`)} · {from}–{to} ×{' '}
                    {pair.count}
                  </span>
                  {!!model.faces.length && (
                    <button
                      className="link"
                      aria-pressed={style === 'octahedra'}
                      onClick={() => setStyle(style === 'octahedra' ? 'sticks' : 'octahedra')}
                    >
                      {style === 'octahedra' ? t('Ball & stick', '球棍模型') : t('Octahedra', '显示八面体')}
                    </button>
                  )}
                </div>
              )}
              <span className="bond-note">
                {t(
                  'Only centers inside the range add outside neighbors. Limits are shared with Bonds. In nearest mode this pair defaults to 1.15 × the sum of radii.',
                  '仅从范围内的 A1 向外寻找 A2，不递归扩展。键长与化学键面板同步。自动近邻下，此对默认上限为共价半径之和的 1.15 倍。',
                )}
              </span>
            </>
          ) : (
            <span className="bond-note">
              {t(
                'To complete a coordination shell, choose the second mode and specify its center and ligand.',
                '如需补齐边界处的配位多面体，切换至跨晶胞补全配位，选择中心原子和配位原子。',
              )}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
