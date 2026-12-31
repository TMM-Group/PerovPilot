import React, { useState, useId } from 'react'
import { Layers2, Layers3 } from 'lucide-react'
import { usePP } from './util.js'

// Schematic shades distinguish the layers, not material composition or thickness.
const swatches = {
  glass: ['#d6ebf5', '#abc9db', '#7b9db5'],
  electrode: ['#a8bccd', '#6e889f', '#435a76'],
  oxide: ['#98ede0', '#45b8ad', '#20837f'],
  absorber: ['#c8b7ff', '#967ce3', '#6551ae'],
  organic: ['#ffdc99', '#eca854', '#bd7131'],
  transport: ['#aaccf6', '#699fe0', '#3467a6'],
}
function material(label, i, n) {
  if (/perovskite|钙钛矿|Pb[IB]|Sn[IB]/i.test(label)) return 'absorber'
  if (/glass|substrate|玻璃|衬底/i.test(label)) return 'glass'
  if (/ITO|FTO|AZO|ZnO|SnO|TiO/i.test(label)) return 'oxide'
  if (/^(Au|Ag|Cu|Al|Mo|Ni|C|Carbon|金|银)$/i.test(label) || i === n - 1) return 'electrode'
  return i % 2 ? 'transport' : 'organic'
}

export default function DeviceStack({ layers, inspect }) {
  const { t, lang } = usePP()
  const [exploded, toggle] = useState(true)
  const [hover, setHover] = useState(null)
  const uid = useId()
  const names = layers.map((layer) =>
    lang === 'zh'
      ? { glass: '玻璃', perovskite: '钙钛矿', substrate: '衬底' }[layer.toLowerCase()] || layer
      : layer,
  )
  const n = layers.length
  const height = n * 24 + 44
  const expand = exploded ? t('Stack layers', '合拢图层') : t('Separate layers', '展开图层')
  const shapes = layers.map((layer, i) => {
    const role = material(layer, i, n)
    return { role, h: role === 'absorber' ? 19 : role === 'glass' ? 10 : 8 }
  })
  const gap = exploded ? 11 : 1
  let y = (height + shapes.reduce((a, b) => a + b.h + gap, 0) - gap) / 2 - 4
  return (
    <div className="device-stack-3d">
      <button
        className="icon stack-explode"
        aria-label={expand}
        title={expand}
        onClick={() => toggle(!exploded)}
      >
        {exploded ? <Layers2 size={16} /> : <Layers3 size={16} />}
      </button>
      <div className="sch-stack-body">
        <svg viewBox={`0 0 210 ${height}`} aria-hidden="true">
          <defs>
            {Object.entries(swatches).map(([key, [light, base, dark]]) => (
              <linearGradient id={uid + key} key={key} x1="0%" x2="100%" y1="100%" y2="5%">
                <stop stopColor={base} />
                <stop offset=".52" stopColor={light} />
                <stop offset="1" stopColor={base} />
              </linearGradient>
            ))}
          </defs>
          {shapes.map(({ role, h }, i) => {
            const id = uid + role,
              [light, base, dark] = swatches[role]
            const top = y - h
            y = top - gap
            const mid = top - 6 + h / 2
            const row = ((n - i - 0.5) * height) / n
            return (
              <g key={i} opacity={hover === null || hover === i ? 1 : 0.55}>
                <g
                  transform={`translate(0 ${top})`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onClick={inspect}
                  style={{ cursor: 'pointer' }}
                >
                  <path fill={base} d={`M4 0 108 21v${h}L4 ${h}Z`} />
                  <path fill={dark} d={`M108 21 174 -6v${h}L108 ${21 + h}Z`} />
                  <path fill={`url(#${id})`} stroke={light} strokeWidth=".7" d="M4 0 70 -26 174 -6 108 21Z" />
                  <path d="M4 0 108 21 174 -6" fill="none" stroke="#ffffff" opacity=".48" strokeWidth=".8" />
                </g>
                <path
                  d={`M173 ${mid} H181 L201 ${row} H210`}
                  stroke={hover === i ? 'var(--green)' : 'var(--dim)'}
                  opacity=".68"
                  fill="none"
                  strokeWidth="1"
                />
                <circle cx="173" cy={mid} r="2.4" fill={base} stroke={dark} strokeWidth=".7" />
              </g>
            )
          })}
        </svg>
        <div className="sch-stack-names">
          {names.map((name, i) => (
            <button
              key={i}
              className="plain"
              title={name}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onClick={inspect}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
