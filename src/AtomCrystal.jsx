import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2, Minus, Plus, RotateCcw, MousePointer2, Pencil } from 'lucide-react'
import { usePP } from './util.js'
import { symmetryInput, symmetryLimit } from './atomSymmetry.js'
import { displayFormula } from './atomStructures.js'
import { buildCrystal, initialView, orbit, pickSite, previewLimit, projectCrystal } from './atomView.js'

const fmt = (xs) => xs.map((x) => +x.toFixed(4)).join(' · ')
const clamp = (z) => Math.min(5, Math.max(0.45, z))
function paint(ctx, model, frame, size, selected, bonds) {
  const { width, height, dpr } = size
  const { atoms, corners, axes } = frame
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const line = (x, y, x2, y2, color, w) => {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x2, y2)
    ctx.lineWidth = w
    ctx.strokeStyle = color
    ctx.stroke()
  }
  const ball = (x, y, r, style) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = style
    ctx.fill()
  }
  for (const [i, a] of corners.entries())
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue
      const b = corners[i | bit]
      line(a.x, a.y, b.x, b.y, a.z + b.z < 0 ? '#abbccd' : '#788ea6', 1.35)
    }
  const objects = [...atoms]
  if (bonds)
    for (const [i, j] of model.bonds) {
      const a = atoms[i],
        b = atoms[j]
      objects.push({ a, b, z: (a.z + b.z) / 2 })
    }
  for (const obj of objects.sort((a, b) => a.z - b.z)) {
    if (obj.a) {
      const { a, b } = obj
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length <= a.r + b.r) continue
      const dx = (b.x - a.x) / length,
        dy = (b.y - a.y) / length
      const w = Math.max(1, Math.min(a.r, b.r) * 0.46)
      const start = [a.x + dx * a.r * 0.89, a.y + dy * a.r * 0.89]
      const end = [b.x - dx * b.r * 0.89, b.y - dy * b.r * 0.89]
      const shade = ctx.createLinearGradient(
        start[0] - (dy * w) / 2,
        start[1] + (dx * w) / 2,
        start[0] + (dy * w) / 2,
        start[1] - (dx * w) / 2,
      )
      shade.addColorStop(0, '#7a90a8')
      shade.addColorStop(0.52, '#dae4ec')
      shade.addColorStop(1, '#73869e')
      line(...start, ...end, shade, w)
      continue
    }
    const { x, y, r, color, site } = obj
    if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) continue
    if (site === selected) {
      ball(x, y, r + 4, '#13495e')
      ball(x, y, r + 2, 'white')
    }
    const glow = ctx.createRadialGradient(x - r * 0.34, y - r * 0.42, r * 0.01, x, y, r)
    glow.addColorStop(0, '#ffffff')
    glow.addColorStop(0.32, color)
    glow.addColorStop(1, color)
    ball(x, y, r, glow)
    const shadow = ctx.createRadialGradient(x - r * 0.34, y - r * 0.42, r * 0.2, x, y, r)
    shadow.addColorStop(0, '#ffffff35')
    shadow.addColorStop(0.56, '#00082e00')
    shadow.addColorStop(0.95, '#00082e51')
    shadow.addColorStop(1, '#00082e33')
    ball(x, y, r, shadow)
  }
  // Show the actual lattice directions, including oblique cells.
  const compact = width < 440
  const arm = compact ? 15 : 24
  const label = compact ? 22 : 34
  const x = label + 8,
    y = height - label - 9
  ctx.font = 'italic 600 13px system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [i, [dx, dy]] of axes.entries()) {
    const color = ['#bb443b', '#087362', '#3967b3'][i]
    line(x, y, x + arm * dx, y + arm * dy, color, 2)
    ball(x + arm * dx, y + arm * dy, 2.6, color)
    ctx.fillText('abc'[i], x + label * dx, y + label * dy)
  }
}

function SpaceGroup({ cell, databaseGroup }) {
  const { t } = usePP()
  const [state, update] = useState(null)
  useEffect(() => {
    let ignore = false
    const timer = setTimeout(async () => {
      const data = symmetryInput(cell)
      let group = null
      if (data) {
        try {
          const { findGroup } = await import('./atomMoyo.js')
          if (!ignore) group = await findGroup(data)
        } catch {
          // Never infer a group from lattice constants or the POSCAR title.
        }
      }
      if (!ignore) update({ cell, group })
    }, 150)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [cell])
  const group = state?.cell === cell ? state.group : undefined
  const db = Number.isInteger(databaseGroup) && databaseGroup >= 1 && databaseGroup <= 230 && databaseGroup
  const title = group
    ? t('Local symmetry via moyo, tolerance ', 'moyo 本地识别，容差 ') + group.tolerance + ' Å'
    : undefined
  return (
    <div className="atom-group" title={title}>
      <dt>{t('Space group', '空间群')}</dt>
      <dd aria-live="polite">
        {group
          ? group.symbol + ' · ' + group.number
          : group === undefined
            ? '…'
            : !db
              ? cell.sites.length > symmetryLimit
                ? t('Over ', '超过 ') + symmetryLimit + t(' sites', ' 个位点')
                : t('Unresolved', '未识别')
              : null}
        {db && group !== undefined && db !== group?.number && (
          <span>
            {group && ' · '}Alexandria #{db}
          </span>
        )}
      </dd>
    </div>
  )
}
export default function AtomCrystal({ cell, databaseGroup, editSite }) {
  const { t } = usePP()
  const canvas = useRef(null)
  const panel = useRef(null)
  const pointers = useRef(new Map())
  const click = useRef(null)
  const [size, resize] = useState({ width: 0, height: 0, dpr: 1 })
  const [view, rotate] = useState(initialView)
  const [zoom, scale] = useState(1)
  const [selected, select] = useState(null)
  const [bonds, toggleBonds] = useState(true)
  const [periodic, togglePeriodic] = useState(true)
  const [wide, setWide] = useState(false)
  const model = useMemo(() => buildCrystal(cell, periodic), [cell, periodic])
  const frame = useMemo(
    () => projectCrystal(model, view, size.width < 440 ? zoom * 0.78 : zoom, size.width, size.height),
    [model, view, zoom, size],
  )
  const atom = cell.sites[selected - 1]
  function reset() {
    rotate(initialView)
    scale(1)
    select(null)
  }
  useLayoutEffect(reset, [cell])
  useLayoutEffect(() => {
    const node = canvas.current
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) resize({ width, height, dpr: Math.min(3, window.devicePixelRatio || 1) })
    })
    observer.observe(node)
    function wheel(e) {
      e.preventDefault()
      const amount = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      scale((z) => clamp(z * Math.exp(-amount * 0.0015)))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => {
      node.removeEventListener('wheel', wheel)
      observer.disconnect()
    }
  }, [])
  useEffect(() => {
    const changed = () => setWide(document.fullscreenElement === panel.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  useLayoutEffect(() => {
    if (size.width) paint(canvas.current.getContext('2d'), model, frame, size, selected, bonds)
  }, [model, frame, size, selected, bonds])
  function down(e) {
    if (e.button !== 0) return
    const p = pointers.current
    e.currentTarget.setPointerCapture(e.pointerId)
    p.set(e.pointerId, [e.clientX, e.clientY])
    click.current = p.size === 1 ? p.get(e.pointerId) : null
  }
  function move(e) {
    const p = pointers.current
    const prev = p.get(e.pointerId)
    if (!prev) return
    const x = e.clientX,
      y = e.clientY
    const distance = () => {
      const [[x, y], [a, b]] = p.values()
      return Math.hypot(x - a, y - b)
    }
    const span = p.size === 2 && distance()
    if (click.current && Math.hypot(x - click.current[0], y - click.current[1]) < 4) return
    click.current = null
    p.set(e.pointerId, [x, y])
    if (span > 1) {
      const ratio = distance() / span
      scale((z) => clamp(z * ratio))
    } else if (p.size === 1) {
      rotate((rows) => orbit(rows, (x - prev[0]) * 0.009, (y - prev[1]) * 0.009))
    }
  }
  function up(e) {
    if (pointers.current.delete(e.pointerId) && click.current && e.type === 'pointerup') {
      const rect = e.currentTarget.getBoundingClientRect()
      select(pickSite(frame.atoms, e.clientX - rect.left, e.clientY - rect.top))
    }
    click.current = null
  }
  function keys(e) {
    const turn = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, -0.14], ArrowDown: [0, 0.14] }[
      e.key
    ]
    if (turn) rotate((rows) => orbit(rows, ...turn))
    else if (['+', '='].includes(e.key)) scale((z) => clamp(z * 1.2))
    else if (e.key === '-') scale((z) => clamp(z / 1.2))
    else if (['0', 'Home'].includes(e.key)) reset()
    else if (e.key === 'Escape') select(null)
    else return
    e.preventDefault()
  }
  const action = (name, Icon, fn, disabled) => (
    <button className="icon" aria-label={name} title={name} onClick={fn} disabled={disabled}>
      <Icon size={16} />
    </button>
  )
  return (
    <>
      <div className="atom-view" ref={panel}>
        <div className="row atom-parameters">
          <dl className="atom-metrics">
            <div>
              <dt>a · b · c (Å)</dt>
              <dd>{fmt(cell.lengths)}</dd>
            </div>
            <div>
              <dt>α · β · γ (°)</dt>
              <dd>{fmt(cell.angles)}</dd>
            </div>
            <SpaceGroup cell={cell} databaseGroup={databaseGroup} />
          </dl>
          <div className="atom-tools">
            {action(t('Zoom out', '缩小'), Minus, () => scale((z) => clamp(z / 1.2)), zoom <= 0.45)}
            <output>{Math.round(zoom * 100)}%</output>
            {action(t('Zoom in', '放大'), Plus, () => scale((z) => clamp(z * 1.2)), zoom >= 5)}
            {action(t('Reset view', '重置视图'), RotateCcw, reset)}
            {document.fullscreenEnabled &&
              action(
                wide ? t('Exit fullscreen', '退出全屏') : t('Fullscreen', '全屏'),
                wide ? Minimize2 : Maximize2,
                () => (wide ? document.exitFullscreen() : panel.current.requestFullscreen()),
              )}
          </div>
        </div>
        <div className="atom-scene">
          <div className="atom-elements">
            {[...model.colors].map(([symbol, color]) => (
              <span key={symbol}>
                <i style={{ background: color }} />
                {symbol}
              </span>
            ))}
          </div>
          <canvas
            ref={canvas}
            width={Math.round(size.width * size.dpr)}
            height={Math.round(size.height * size.dpr)}
            tabIndex={0}
            aria-label={
              displayFormula(cell.formula) +
              t(
                ' crystal. Arrow keys rotate, + and − zoom, 0 resets.',
                ' 晶体。方向键旋转，加减键缩放，0 复位。',
              )
            }
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onLostPointerCapture={up}
            onDoubleClick={reset}
            onKeyDown={keys}
          />
          <div className="atom-inspect" aria-live="polite">
            {atom ? (
              <>
                <b>
                  {atom.element} #{selected}
                </b>
                <span>{fmt(atom.frac)}</span>
                <button
                  className="link"
                  onClick={() => {
                    if (wide) document.exitFullscreen()
                    editSite(String(selected))
                  }}
                >
                  <Pencil size={13} />
                  {t('Edit site', '编辑位点')}
                </button>
              </>
            ) : (
              <>
                <MousePointer2 size={14} />
                {t(
                  'Drag to rotate · Scroll or pinch to zoom · Select an atom',
                  '拖动旋转 · 滚轮或双指缩放 · 点选原子',
                )}
              </>
            )}
          </div>
        </div>
        <div className="row atom-options">
          <div className="inline">
            <label
              className="inline"
              title={t('Approximate nearest-neighbor contacts within 4 Å', '4 Å 以内的近邻连线，仅作示意')}
            >
              <input type="checkbox" checked={bonds} onChange={(e) => toggleBonds(e.target.checked)} />
              {t('Bonds', '近邻连线')}
            </label>
            <label
              className="inline"
              title={t('Repeat sites on both opposite faces', '在晶胞相对的两个面上重复显示边界位点')}
            >
              <input type="checkbox" checked={periodic} onChange={(e) => togglePeriodic(e.target.checked)} />
              {t('Boundary copies', '显示边界原子副本')}
            </label>
          </div>
        </div>
        {cell.sites.length > previewLimit && (
          <small>
            {t('Preview limited to the first ', '预览仅显示前 ')}
            {previewLimit}
            {t(' sites.', ' 个位点。')}
          </small>
        )}
      </div>
    </>
  )
}
