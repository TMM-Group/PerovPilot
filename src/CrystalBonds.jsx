import React, { useState } from 'react'
import { CircleHelp, X, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react'
import { usePP } from './util.js'
import { defaultBonds, thresholds, bondLimit, bondSteps, inclusiveCutoff } from './crystalBonds.js'
import './crystalBonds.css'

const batch = 16
const short = (n) => +n.toFixed(4)

export function BoundaryAtoms({ enabled, setEnabled, count }) {
  const { t } = usePP()
  const [info, setInfo] = useState(false)
  const help = t('About boundary atoms', '边界原子说明')
  return (
    <div className="boundary-control">
      <label className="inline">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        {t('Complete boundaries', '补全边界原子')}
      </label>
      <button
        className="icon"
        title={help}
        aria-label={help}
        aria-expanded={info}
        onClick={() => setInfo(!info)}
      >
        <CircleHelp size={15} />
      </button>
      {info && (
        <div className="boundary-hint" role="note">
          <strong>
            {count
              ? t(`Additional boundary positions · ${count}`, `可补全 ${count} 个边界位置`)
              : t('No sites on the boundary', '当前结构没有原子恰好位于边界')}
          </strong>
          <button className="icon" aria-label={t('Close note', '关闭说明')} onClick={() => setInfo(false)}>
            <X size={15} />
          </button>
          <p>
            {t(
              'Sites on a face, edge or corner also appear at equivalent positions on opposite boundaries. They share the same site number. Site counts and POSCAR stay unchanged.',
              '把面、棱或顶角上的原子也画在相对边界的等价位置，沿用同一位点编号。位点数与 POSCAR 均不变。',
            )}
          </p>
          <p>
            {t(
              'Open Boundary to set fractional ranges or complete the coordination shell around a central atom.',
              '要补齐跨晶胞的配位原子，请打开“边界设置”，选择“跨晶胞补全配位”。',
            )}
          </p>
        </div>
      )}
    </div>
  )
}

export function Distance({ value, label, placeholder, onChange, invalid, start, lower, upper }) {
  // A blank entry restores the inherited limit. The first arrow step should
  // start at a useful distance even when the field is still automatic.
  return (
    <input
      type="number"
      className="bond-value"
      inputMode="decimal"
      step="any"
      min={lower ?? 0}
      max={upper}
      aria-label={label}
      title={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      value={value ?? ''}
      onKeyDown={(e) => {
        if (!['ArrowUp', 'ArrowDown'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return
        e.preventDefault()
        const base = value ?? (Number.isFinite(start) ? start : 0)
        const next = Number((base + (e.key === 'ArrowUp' ? 0.01 : -0.01)).toFixed(6))
        onChange(Math.max(lower ?? 0, Math.min(upper ?? Infinity, next)))
      }}
      onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)}
    />
  )
}

export default function CrystalBonds({
  model,
  settings,
  onChange,
  active,
  focusPair,
  colors,
  style,
  setStyle,
  openBoundary,
  close,
}) {
  const { t } = usePP()
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const { rules, mode } = settings
  const { pairs, bonds, overflow } = model
  const uniform = mode === 'uniform'
  const covalent = mode === 'radii'
  const rows = pairs.filter(({ a, b }) => !filter || a === filter || b === filter)
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / batch) - 1))
  const edit = (patch) => onChange({ ...settings, ...patch })
  const setPair = (key, patch) => {
    const updated = { ...rules }
    if (!patch) delete updated[key]
    else {
      const row = { ...rules[key], ...patch }
      for (const field in row)
        if (row[field] === undefined || (field === 'enabled' && row.enabled)) delete row[field]
      if (Object.keys(row).length) updated[key] = row
      else delete updated[key]
    }
    edit({ rules: updated })
  }
  const select = (choice) => {
    const next = {}
    for (const { key } of pairs) {
      const { min, max } = rules[key] || {}
      if (choice !== 'all' && choice !== key) next[key] = { min, max, enabled: false }
      else if (min != null || max != null) next[key] = { min, max }
    }
    edit({ rules: next })
  }
  const { less, more } = bondSteps(active)
  const enabledCount = pairs.filter((row) => row.enabled).length
  const single = enabledCount === 1
  const reset = t('Restore defaults', '恢复默认')
  const uniformOK = !uniform || thresholds(settings).valid
  const scaleOK = !covalent || settings.scale == null || (settings.scale >= 0.75 && settings.scale <= 1.5)
  const status = overflow
    ? t(
        `Over ${bondLimit} bonds. Narrow the range to show bonds.`,
        `超过 ${bondLimit} 条，已隐藏全部连线。请缩小键长范围。`,
      )
    : !scaleOK
      ? t('Use a factor from 0.75 to 1.50.', '系数范围为 0.75 至 1.50。')
      : !uniformOK || pairs.some((p) => !p.valid && p.enabled)
        ? t('Invalid limits. Check marked lengths.', '键长范围无效，请检查标红的数值。')
        : null
  return (
    <section
      className="bond-panel"
      aria-label={t('Bond settings', '化学键设置')}
      onFocusCapture={(e) => {
        if (!e.target.closest('.bond-live')) focusPair(e.target.closest('[data-pair]')?.dataset.pair ?? null)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focusPair(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className="bond-heading">
        <b>{t('Bonds', '化学键')}</b>
        <output aria-live="polite">
          {style === 'spheres' ? t('Hidden', '已隐藏') : t(`${bonds.length} bonds`, `${bonds.length} 条连线`)}
        </output>
        <button
          className="link"
          onClick={() => {
            onChange(defaultBonds)
            setPage(0)
            setFilter('')
          }}
        >
          {reset}
        </button>
        <button className="icon" aria-label={t('Close bond settings', '关闭化学键设置')} onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="bond-scroll">
        {style === 'spheres' && (
          <div className="bond-message">
            {t('Spheres hide bonds.', '球体模型隐藏连线。')}
            <button className="link" onClick={() => setStyle('sticks')}>
              {t('Use ball & stick', '切换为球棍模型')}
            </button>
          </div>
        )}
        <div className="bond-choices">
          <select
            aria-label={t('Bond criterion', '连键规则')}
            value={mode}
            onChange={(e) => edit({ mode: e.target.value })}
          >
            <option value="near">{t('Nearest', '自动近邻')}</option>
            <option value="uniform">{t('Distance', '统一键长')}</option>
            <option value="radii">{t('Covalent radii', '共价半径')}</option>
          </select>
          <button className="link" onClick={() => select('all')}>
            {t('All', '全选')}
          </button>
          <button className="link" onClick={() => select('none')}>
            {t('None', '全不选')}
          </button>
        </div>
        {uniform && (
          <div className="bond-global">
            <span>{t('Range (Å)', '键长 (Å)')}</span>
            <Distance
              label={t('Minimum length (Å)', '统一最小键长 (Å)')}
              value={settings.min}
              placeholder="0"
              invalid={!uniformOK}
              onChange={(value) => edit({ min: value })}
            />
            <span>–</span>
            <Distance
              label={t('Maximum length (Å)', '统一最大键长 (Å)')}
              value={settings.max}
              placeholder="3.5"
              invalid={!uniformOK}
              onChange={(value) => edit({ max: value })}
            />
          </div>
        )}
        {covalent && (
          <div className="bond-global">
            <span>{t('Radii sum ×', '半径之和 ×')}</span>
            <Distance
              label={t('Radius scale', '共价半径系数')}
              value={settings.scale}
              placeholder="1.15"
              lower={0.75}
              upper={1.5}
              invalid={!scaleOK}
              onChange={(value) => edit({ scale: value })}
            />
            <span>0.75 – 1.50</span>
          </div>
        )}
        <p className="bond-note">
          {t(
            'Pair limits in Å override the rule. Clear to inherit.',
            '单独设置的键长（Å）优先，留空沿用上方规则。',
          )}
        </p>
        {pairs.length > batch && (
          <div className="bond-choices">
            <select
              value={filter}
              aria-label={t('Filter pairs', '筛选元素对')}
              onChange={(e) => {
                setFilter(e.target.value)
                setPage(0)
              }}
            >
              <option value="">{t('All elements', '全部元素')}</option>
              {[...model.colors.keys()].map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
            <button
              className="icon"
              disabled={current === 0}
              aria-label={t('Previous pairs', '上一页元素对')}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={14} />
            </button>
            <span>
              {current + 1}/{Math.ceil(rows.length / batch)}
            </span>
            <button
              className="icon"
              disabled={(current + 1) * batch >= rows.length}
              aria-label={t('Next pairs', '下一页元素对')}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}
        <div className="bond-grid bond-columns">
          <span>{t('Pair · nearest', '元素对 · 最近')}</span>
          <span>{t('Min', '最短')}</span>
          <span>{t('Max', '最长')}</span>
          <span>{t('Bonds', '键数')}</span>
        </div>
        {rows.slice(current * batch, (current + 1) * batch).map((row) => {
          const { key, a, b, enabled, count, nearest, valid, autoMin, autoMax } = row
          const pair = a + '–' + b
          const rule = rules[key] || {}
          const isolated = single && enabled
          const only = isolated ? t('Show all pairs', '显示全部元素对') : t('Only show ', '仅显示 ') + pair
          return (
            <div
              className={
                'bond-grid bond-row' + (enabled ? '' : ' is-off') + (active?.key === key ? ' is-editing' : '')
              }
              data-pair={key}
              key={key}
            >
              <div className="bond-pair">
                <label>
                  <input
                    type="checkbox"
                    checked={enabled}
                    aria-label={t('Connect ', '连接 ') + pair}
                    onChange={() => setPair(key, { enabled: !enabled })}
                  />
                  <span
                    className="bond-token"
                    style={{ background: `linear-gradient(90deg, ${colors[a]} 50%, ${colors[b]} 50%)` }}
                  />
                  {pair}
                </label>
                {Number.isFinite(nearest) ? (
                  <button
                    className="bond-nearest"
                    title={t('Set upper limit to the nearest distance', '按最近距离设置键长上限')}
                    aria-label={t('Set maximum to nearest distance for ', '按最近距离连接 ') + pair}
                    onClick={() =>
                      setPair(key, {
                        min: row.min > nearest ? 0 : rule.min,
                        max: inclusiveCutoff(nearest),
                        enabled: true,
                      })
                    }
                  >
                    {nearest.toFixed(3)} Å
                  </button>
                ) : (
                  <span>—</span>
                )}
              </div>
              <Distance
                label={pair + t(' minimum (Å)', ' 最短键长 (Å)')}
                value={rule.min}
                placeholder={String(autoMin)}
                start={autoMin}
                invalid={!valid}
                onChange={(min) => setPair(key, { min, enabled: true })}
              />
              <Distance
                label={pair + t(' maximum (Å)', ' 最长键长 (Å)')}
                value={rule.max}
                placeholder={autoMax === null ? t('Auto', '自动') : String(short(autoMax))}
                start={autoMax ?? (row.longest || nearest)}
                invalid={!valid}
                onChange={(max) => setPair(key, { max, enabled: true })}
              />
              <div className="bond-actions">
                <b>{count}</b>
                <button
                  className="link"
                  title={only}
                  aria-label={only}
                  onClick={() => select(isolated ? 'all' : key)}
                >
                  {isolated ? t('All', '全部') : t('Only', '仅此')}
                </button>
              </div>
              <button
                className="icon"
                title={t('Reset ', '重置 ') + pair}
                aria-label={t('Reset ', '重置 ') + pair}
                disabled={!rules[key]}
                onClick={() => setPair(key, null)}
              >
                <RotateCcw size={14} />
              </button>
            </div>
          )
        })}
        <div className="bond-note bond-footer">
          {mode === 'near' && (
            <p>
              {t(
                'Auto uses 1.16 × the nearer endpoint’s shortest distance, up to 4 Å. A manual maximum replaces both limits.',
                '自动上限取两端最近距离中较小值的 1.16 倍，最高 4 Å。填写最长键长可替代此上限。',
              )}
            </p>
          )}
          {mode === 'near' && settings.coordination && (
            <p>
              {t(
                'For the pair selected in Boundary, the default maximum is 1.15 × the sum of the covalent radii.',
                '“跨晶胞补全配位”所选元素对的默认上限为共价半径之和的 1.15 倍。',
              )}
            </p>
          )}
          {(covalent || (mode === 'near' && settings.coordination)) && (
            <p>
              {t(
                'Cordero radii, with a 1.35 Å estimate for missing elements.',
                '采用 Cordero 共价半径，未收录的元素按 1.35 Å 估算。',
              )}
            </p>
          )}
          {openBoundary && (
            <button className="link" onClick={openBoundary}>
              {t('Boundary & coordination →', '边界与跨胞配位 →')}
            </button>
          )}
          <p>
            {t(
              'Only displayed atoms are connected. These settings affect the drawing and images, leaving the structure unchanged.',
              '只连接画面中的原子。设置仅影响显示和导出图片，结构文件保持不变。',
            )}
          </p>
        </div>
      </div>
      <div className={'bond-live' + (status ? ' bond-message' : '')} role="status">
        {status ||
          (!active || style === 'spheres' ? (
            <span>
              {t(
                'Live preview · Click a distance to connect nearest neighbors.',
                '连线实时更新 · 点击最近距离即可按该距离连键',
              )}
            </span>
          ) : !active.enabled ? (
            <span>
              {active.a}–{active.b}{' '}
              {t('hidden. Edit a limit to reconnect.', '已隐藏，编辑键长即可重新启用。')}
            </span>
          ) : (
            <>
              <div className="bond-live-title">
                <b>
                  {active.a}–{active.b} · {t(`${active.count} bonds`, `${active.count} 条`)}
                </b>
                {less != null || more != null
                  ? t('Change count via maximum', '调整上限以改变键数')
                  : active.count
                    ? t('Using current limits', '已按当前范围连键')
                    : Number.isFinite(active.nearest)
                      ? t('Try a lower minimum', '请降低最短键长')
                      : t('No pair in view', '视图内无此原子对')}
              </div>
              {(less != null || more != null) && (
                <div className="bond-steps">
                  {[less, more].map(
                    (limit, i) =>
                      limit != null && (
                        <button
                          key={i}
                          className="outline"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setPair(active.key, { max: limit, enabled: true })}
                        >
                          {i ? t('Raise to', '增至') : t('Lower to', '降至')} {limit.toFixed(3)} Å
                        </button>
                      ),
                  )}
                </div>
              )}
            </>
          ))}
      </div>
    </section>
  )
}
