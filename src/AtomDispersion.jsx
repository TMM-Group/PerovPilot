import React, { useId, useMemo, useState } from 'react'
import { usePP } from './util.js'

const short = (n) => String(+n.toPrecision(4))
const empty = []
function tickValues(lo, hi, integer = false) {
  const unit = (hi - lo) / 6
  const base = 10 ** Math.floor(Math.log10(unit))
  const step = Math.max(
    integer ? 1 : 0,
    base * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n >= unit / base) || 10),
  )
  const start = Math.ceil(lo / step - 1e-8)
  const count = Math.min(10, Math.floor(hi / step + 1e-8) - start + 1)
  if (!Number.isFinite(count) || count < 2) return [lo, hi]
  return Array.from({ length: count }, (_, i) => +((i + start) * step).toPrecision(10))
}
function bounds(data, zero) {
  let lo = Infinity,
    hi = -Infinity
  for (const row of data.rows)
    for (let i = 1; i < row.length; i++) {
      lo = Math.min(lo, row[i] - zero)
      hi = Math.max(hi, row[i] - zero)
    }
  return [lo, hi]
}

// Distinct path segments must not be joined at a high-symmetry discontinuity.
export default function AtomDispersion({ data, phonon, zero = 0, yLabel, xLabel }) {
  const { t } = usePP()
  const clip = useId()
  const [hover, show] = useState(null)
  const [lower, low] = useState('')
  const [upper, high] = useState('')
  const [min, max] = useMemo(() => bounds(data, zero), [data, zero])
  const pad = Math.max((max - min) * 0.04 || 1, Math.max(Math.abs(min), Math.abs(max)) * 1e-6)
  const axisMin = +(min - pad).toPrecision(7)
  const axisMax = +(max + pad).toPrecision(7)
  const a = lower === '' ? axisMin : Number(lower)
  const b = upper === '' ? axisMax : Number(upper)
  const valid = Number.isFinite(b - a) && b > a && a <= max && b >= min
  const lo = valid ? a : axisMin,
    hi = valid ? b : axisMax
  const { rows, ticks = empty, breaks = empty } = data
  const x0 = rows[0][0],
    x1 = rows.at(-1)[0],
    count = rows[0].length - 1
  const x = (v) => 72 + (536 * (v - x0)) / (x1 - x0)
  const y = (v) => 282 - (264 * (v - lo)) / (hi - lo)
  const xt =
    ticks.length > 1 && ticks.length <= 13
      ? ticks
      : tickValues(x0, x1, data.indexed).map((n) => [n, short(n)])
  const yt = tickValues(lo, hi)
  const curves = useMemo(() => {
    const splits = new Set(breaks)
    const paths = []
    for (let j = 1; j <= count; j++) {
      let d = ''
      let prev = false
      for (let i = 0; i < rows.length; i++) {
        const value = rows[i][j] - zero
        const point = x(rows[i][0]).toFixed(2) + ' ' + y(value).toFixed(2)
        if (!i || splits.has(i)) prev = false
        if (i && !splits.has(i)) {
          const last = rows[i - 1][j] - zero
          if ((last < lo && value < lo) || (last > hi && value > hi)) {
            prev = false
            continue
          }
          if (!prev) d += 'M' + x(rows[i - 1][0]).toFixed(2) + ' ' + y(last).toFixed(2)
          d += 'L' + point
          prev = true
        }
      }
      if (d)
        paths.push(
          <path
            key={j}
            d={d}
            stroke={data.spin === 2 && j > count / 2 ? '#8954b4' : phonon ? '#3267ab' : '#067e71'}
          />,
        )
    }
    return paths
  }, [data, zero, lo, hi, phonon, breaks])
  function move(e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse())
    if (p.x < 72 || p.x > 608 || p.y < 18 || p.y > 282) return show(null)
    let a = 0,
      b = rows.length - 1
    while (b - a > 1) {
      const i = (a + b) >> 1
      if (x(rows[i][0]) < p.x) a = i
      else b = i
    }
    let nearest = null,
      dist = Infinity
    for (const i of [a, b])
      for (let j = 1; j <= count; j++) {
        const v = rows[i][j] - zero
        if (v < lo || v > hi) continue
        const px = x(rows[i][0]),
          py = y(v),
          d = (px - p.x) ** 2 + (py - p.y) ** 2
        if (d < dist) {
          dist = d
          const s = data.spin === 2 ? (j > count / 2 ? '↓' : '↑') : ''
          nearest = {
            px,
            py,
            text:
              s +
              '#' +
              (j > count / 2 && s ? j - count / 2 : j) +
              '   ' +
              short(rows[i][0]) +
              ' , ' +
              short(v),
          }
        }
      }
    show(nearest)
  }
  return (
    <>
      <svg
        role="img"
        aria-label={yLabel + ' vs ' + xLabel}
        className="chart"
        viewBox="0 0 650 346"
        onPointerMove={move}
        onPointerLeave={() => show(null)}
      >
        <defs>
          <clipPath id={clip}>
            <rect x="72" y="18" width="536" height="264" />
          </clipPath>
        </defs>
        <g fill="#28394a" fontSize="14" className="atom-dispersion-axes">
          {xt.map(([v, label], i) => (
            <g key={i}>
              <path d={'M' + x(v) + ' 18v264'} stroke="#cbd7df" />
              <text x={x(v)} y="304" textAnchor="middle">
                {label}
              </text>
            </g>
          ))}
          {yt.map((v, i) => (
            <g key={i}>
              <path d={'M72 ' + y(v) + 'h536'} stroke="#e6ebef" />
              <text x="64" y={y(v) + 5} textAnchor="end">
                {short(v)}
              </text>
            </g>
          ))}
          {lo < 0 && hi > 0 && <path d={'M72 ' + y(0) + 'h536'} stroke="#717e8a" strokeDasharray="5 4" />}
          <path d="M72 18V282H608" stroke="#364755" strokeWidth="1.2" fill="none" />
          <text x="340" y="334" textAnchor="middle" fontSize="16">
            {xLabel}
          </text>
          <text transform="translate(13 150) rotate(-90)" textAnchor="middle" fontSize="16">
            {yLabel}
          </text>
        </g>
        <g fill="none" strokeWidth={count > 50 ? 1.2 : 1.9} clipPath={'url(#' + clip + ')'}>
          {curves}
        </g>
        {hover && (
          <g data-hover="" transform={'translate(' + hover.px + ' ' + hover.py + ')'}>
            <circle r="5" stroke="white" fill="#075f57" />
            <g
              transform={'translate(' + (hover.px > 403 ? -212 : 10) + ' ' + (hover.py > 50 ? -34 : 8) + ')'}
            >
              <rect width="202" height="28" rx="5" fill="#112941" />
              <text fill="white" textAnchor="middle" x="101" y="19" fontSize="14">
                {hover.text}
              </text>
            </g>
          </g>
        )}
      </svg>
      <div className="atom-range inline">
        {data.spin === 2 && (
          <span>
            <b style={{ color: 'var(--series-0, #067e71)' }}>↑</b>{' '}
            <b style={{ color: 'var(--series-1, #8954b4)' }}>↓</b>
          </span>
        )}
        <label>
          {phonon ? t('Frequency (THz)', '频率 (THz)') : t('Energy (eV)', '能量 (eV)')}
          <input
            type="number"
            aria-label={t('Lower limit', '纵轴下限')}
            step="any"
            value={lower}
            placeholder={String(axisMin)}
            onChange={(e) => low(e.target.value)}
          />
        </label>
        <span>–</span>
        <input
          type="number"
          aria-label={t('Upper limit', '纵轴上限')}
          step="any"
          value={upper}
          placeholder={String(axisMax)}
          onChange={(e) => high(e.target.value)}
        />
        <button
          className="link"
          onClick={() => {
            show(null)
            low('')
            high('')
          }}
        >
          {t('Reset', '重置')}
        </button>
      </div>
      {!valid && (
        <small role="alert">
          {t('Select a range that includes the data.', '请设置与数据有交集的有效纵轴范围。')}
        </small>
      )}
    </>
  )
}
