import React, { useId, useState } from 'react'
import { ArrowUpRight, Download } from 'lucide-react'
import { usePP, curveCSV, save } from './util.js'

export function Logo() {
  const gradient = useId()
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2="80%" y2="100%">
          <stop stopColor="#c6fff3" />
          <stop offset="1" stopColor="#19ad91" />
        </linearGradient>
      </defs>
      {[
        ['#008378', 10],
        ['#0db398', 3],
        ['url(#' + gradient + ')', -4],
      ].map(([c, y]) => (
        <path
          key={y}
          transform={'translate(0 ' + y + ')'}
          d="M1 17 21 5 41 17 21 29Z"
          fill={c}
          opacity=".9"
          stroke="#70efcd"
          strokeWidth=".45"
        />
      ))}
      <path d="m9 18 12-7 12 7-12 7Z" fill="#c2fff0" opacity=".64" />
    </svg>
  )
}

const layers = [
  ['ITO', '#96c9eb', '#def4ff', '#4b9aca', 11],
  ['NiOₓ', '#efaf56', '#ffe6af', '#bf711d', 12],
  ['Perovskite', '#8750c2', '#cb9bf5', '#512090', 30],
  ['C₆₀', '#30c2c2', '#c4fcf0', '#167c89', 12],
  ['Ag', '#415576', '#dfecfc', '#172741', 13],
]
export function Stack() {
  const { visit, t } = usePP(),
    id = useId().replace(/:/g, '')
  return (
    <section className="card stack">
      <h3>{t('Device stack', '器件结构')}</h3>
      <svg
        viewBox="0 0 366 272"
        role="img"
        aria-label={t(
          'Schematic. The single-diode model does not resolve individual layers.',
          '器件示意图。单二极管模型不解析每一个材料层。',
        )}
      >
        <defs>
          <filter id={id + 's'} x="-40%" y="-60%" width="180%" height="230%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id={id + 'n'}>
            <feTurbulence type="fractalNoise" baseFrequency=".62 .47" numOctaves="3" seed="6" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        {layers.map(([label, base, high, dark, h], i) => {
          const y = [198, 158, 104, 64, 24][i],
            g = id + i
          return (
            <g key={label} transform={'translate(8 ' + y + ')'}>
              <defs>
                <linearGradient id={g} x1="0" x2="1" y2="0.12">
                  {[base, dark, base, high, base, dark, base].map((c, j) => (
                    <stop
                      key={j}
                      offset={[0, 0.15, 0.4, 0.49, 0.59, 0.9, 1][j]}
                      stopColor={c}
                      stopOpacity={i === 4 ? 1 : 0.85}
                    />
                  ))}
                </linearGradient>
                <linearGradient id={g + 'f'} x1="0" x2="1">
                  <stop stopColor={dark} />
                  <stop offset=".46" stopColor={high} />
                  <stop offset=".47" stopColor={base} />
                  <stop offset=".86" stopColor={dark} />
                  <stop offset="1" stopColor={base} />
                </linearGradient>
                <clipPath id={g + 'c'}>
                  <path d={'M0 15 131 -23 240 5v' + h + 'L110 ' + (44 + h) + ' 0 ' + (15 + h) + 'Z'} />
                </clipPath>
              </defs>
              <path
                transform={'translate(0 ' + (h + 10) + ')'}
                d="M0 15 131 -23 240 5 110 44Z"
                fill="#0e2547"
                opacity=".27"
                filter={'url(#' + id + 's)'}
              />
              <path
                d={'M0 15 110 44 240 5v' + h + 'L110 ' + (44 + h) + ' 0 ' + (15 + h) + 'Z'}
                fill={'url(#' + g + 'f)'}
                stroke={base}
                strokeWidth=".65"
              />
              <path d="M0 15 131 -23 240 5 110 44Z" fill={'url(#' + g + ')'} stroke={base} strokeWidth=".8" />
              <g clipPath={'url(#' + g + 'c)'}>
                <rect
                  x="-2"
                  y="-24"
                  width="245"
                  height="105"
                  opacity={i === 2 ? 0.4 : 0.13}
                  filter={'url(#' + id + 'n)'}
                />
              </g>
              <path d={'M0 15 110 44 240 5 M110 44v' + h} fill="none" stroke="#ffffff" strokeWidth="1.2" />
              <g transform={'translate(240 ' + (5 + h / 2) + ')'}>
                <path d="M0 0h32" stroke="#354259" />
                <circle r="3" fill="#0d1830" stroke="white" />
                <text x="38" y="5" fontSize="14" fill="#131f36" fontWeight="500">
                  {label}
                </text>
              </g>
            </g>
          )
        })}
      </svg>
      <button className="outline full" onClick={() => visit('Device')}>
        {t('Open Device', '打开 Device')} <ArrowUpRight size={17} />
      </button>
    </section>
  )
}

const colors = ['#00876d', '#7753c6', '#dd8036', '#3078bc', '#bd4767', '#71822d', '#564337']
function ticks(min, max, n = 5) {
  const raw = (max - min || 1) / n,
    mag = 10 ** Math.floor(Math.log10(raw))
  const step = mag * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x >= raw / mag - 1e-9) || 10)
  const start = Math.floor(min / step + 1e-9)
  return Array.from(
    { length: Math.max(2, Math.ceil(max / step - 1e-9) - start + 1) },
    (_, i) => +((start + i) * step).toPrecision(8),
  )
}
const num = (x) => (Number.isFinite(x) ? +x.toPrecision(4) : '—')
function lineSegments(curve) {
  const parts = []
  for (const point of curve) {
    if (point.breakBefore || !parts.length) parts.push([])
    parts.at(-1).push(point)
  }
  return parts
}
export function Plot({
  series,
  xLabel = 'V (V)',
  yLabel = 'J (mA cm⁻²)',
  mpp,
  scatter = false,
  fitY = false,
  residual = false,
  tall = false,
}) {
  const [hover, show] = useState(null)
  const all = series.flatMap((s) => s.curve)
  if (!all.length) return null
  let u = scatter ? Infinity : 0,
    v = -Infinity,
    l = scatter || fitY ? Infinity : 0,
    h = -Infinity
  for (const p of all) {
    u = Math.min(u, p.v)
    v = Math.max(v, p.v)
    l = Math.min(l, p.j)
    h = Math.max(h, p.j)
  }
  if (residual) {
    l = Math.min(l, 0)
    h = Math.max(h, 0)
  } else if (scatter) {
    u = l = Math.min(u, l)
    v = h = Math.max(v, h)
  }
  const xt = ticks(u, v, 6),
    yt = ticks(l, h, scatter ? 6 : 5)
  const x = (a) => 60 + (504 * (a - xt[0])) / (xt.at(-1) - xt[0])
  const plotHeight = tall ? 292 : 201,
    floor = 20 + plotHeight
  const y = (a) => floor - (plotHeight * (a - yt[0])) / (yt.at(-1) - yt[0])
  function move(e) {
    const loc = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse())
    let dist = Infinity,
      best = null
    for (const p of all) {
      const d = (x(p.v) - loc.x) ** 2 + (y(p.j) - loc.y) ** 2
      if (d < dist) {
        dist = d
        best = p
      }
    }
    show(dist > 6400 ? null : best)
  }
  return (
    <>
      <svg
        className="chart"
        viewBox={'0 0 590 ' + (floor + 54)}
        role="img"
        aria-label={yLabel + ' vs ' + xLabel}
        onPointerMove={move}
        onPointerLeave={() => show(null)}
      >
        <g fill="#27364b" fontSize="14">
          {xt.map((n) => (
            <g key={n}>
              <path d={'M' + x(n) + ' 20v' + plotHeight} stroke="#d9e0e6" />
              <text x={x(n)} y={floor + 22} textAnchor="middle">
                {num(n)}
              </text>
            </g>
          ))}
          {yt.map((n) => (
            <g key={n}>
              <path d={'M60 ' + y(n) + 'h504'} stroke="#d9e0e6" />
              <text x="49" y={y(n) + 5} textAnchor="end">
                {num(n)}
              </text>
            </g>
          ))}
          <path d={'M60 20v' + plotHeight + 'h504'} fill="none" stroke="#243248" strokeWidth="1.25" />
          <text x="310" y={floor + 46} textAnchor="middle" fontSize="15">
            {xLabel}
          </text>
          <text
            transform={'translate(16 ' + (20 + plotHeight / 2) + ') rotate(-90)'}
            textAnchor="middle"
            fontSize="15"
          >
            {yLabel}
          </text>
        </g>
        {scatter && (
          <path
            d={residual ? 'M60 ' + y(0) + 'h504' : 'M60 ' + floor + 'L564 20'}
            stroke="#8494a5"
            strokeDasharray="5 4"
          />
        )}
        {series.map(({ curve }, i) =>
          scatter
            ? curve
                .filter((_, i) => i % Math.ceil(curve.length / 2500) === 0)
                .map((p, k) => (
                  <circle key={k} cx={x(p.v)} cy={y(p.j)} r="3.4" fill={colors[i]} opacity=".63" />
                ))
            : lineSegments(curve).map((part, k) => (
                <polyline
                  key={i + '-' + k}
                  points={part.map((p) => x(p.v) + ',' + y(p.j)).join(' ')}
                  stroke={colors[i]}
                  strokeLinecap="round"
                  fill="none"
                  strokeWidth={series.length === 1 ? 3.3 : 2.3}
                />
              )),
        )}
        {!hover && mpp && (
          <g transform={'translate(' + x(mpp.vmp) + ' ' + y(mpp.jmp) + ')'}>
            <circle r="5.6" fill={colors[0]} stroke="white" />
            <g transform={x(mpp.vmp) > 512 ? 'translate(-78 0)' : ''}>
              <path d={x(mpp.vmp) > 512 ? 'M75 -3L55 -21' : 'M3 -3L21 -21'} stroke="#087762" />
              <rect x="16" y="-40" width="49" height="22" rx="4" stroke="#00876d" fill="white" />
              <text x="40" y="-24" textAnchor="middle" fontSize="13" fontWeight="600" fill="#00876d">
                MPP
              </text>
            </g>
          </g>
        )}
        {hover && (
          <g transform={'translate(' + x(hover.v) + ' ' + y(hover.j) + ')'}>
            <circle r="5" fill="#0a776c" stroke="white" />
            <g
              transform={
                'translate(' + (x(hover.v) > 397 ? -161 : 8) + ' ' + (y(hover.j) < 48 ? 10 : -36) + ')'
              }
            >
              <rect width="151" height="29" rx="5" fill="#12263d" />
              <text x="75" y="19" textAnchor="middle" fill="white" fontSize="14">
                {num(hover.v)} , {num(hover.j)}
              </text>
            </g>
          </g>
        )}
      </svg>
      {series.length > 1 && (
        <div className="legend">
          {series.map((s, i) => (
            <span key={i}>
              <i style={{ background: `var(--series-${i}, ${colors[i]})` }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </>
  )
}
export function JV({ s }) {
  const { t } = usePP(),
    m = s.metrics,
    series = s.series || [s]
  const download = () =>
    save(
      'PerovPilot-JV.csv',
      series.length === 1
        ? curveCSV(s.curve)
        : 'd_nm,V,J\n' +
            series
              .map((r) => r.curve.map((p) => [r.parameters.thickness_nm, p.v, p.j].join(',')).join('\n'))
              .join('\n'),
      'text/csv;charset=utf-8',
    )
  return (
    <section className="card jv">
      <div className="row">
        <h3>{t('J–V characteristic', 'J–V 特性曲线')}</h3>
        <button
          className="icon"
          aria-label={t('Download CSV', '下载 CSV')}
          title={t('Download CSV', '下载 CSV')}
          onClick={download}
        >
          <Download size={19} />
        </button>
      </div>
      {series.length === 1 && (
        <div className="stats">
          <span>
            <b>
              V<sub>oc</sub>
            </b>{' '}
            {m.voc.toFixed(3)} V
          </span>
          <span>
            <b>
              J<sub>sc</sub>
            </b>{' '}
            {m.jsc.toFixed(2)} mA cm⁻²
          </span>
          <span>
            <b>FF</b> {m.ff.toFixed(2)}%
          </span>
          <span>
            <b>PCE</b> {m.pce.toFixed(2)}%
          </span>
        </div>
      )}
      <Plot series={series} mpp={series.length === 1 ? m : null} />
      {m.warnings?.map((w) => (
        <small key={w}>{w}</small>
      ))}
    </section>
  )
}
