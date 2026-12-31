import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  MousePointer2,
  Ruler,
  GitCommitHorizontal,
  SlidersHorizontal,
  ImageDown,
  X,
} from 'lucide-react'
import { usePP, save } from './util.js'
import { symmetryInput, symmetryLimit } from './atomSymmetry.js'
import { displayFormula } from './atomStructures.js'
import {
  buildCrystal,
  initialView,
  orbit,
  pickAtom,
  previewLimit,
  projectCrystal,
  axialView,
  measureAtoms,
} from './atomView.js'

import { paintCrystal, crystalSVG } from './crystalDrawing.js'
import { paletteColors, paletteNames } from './crystalPalette.js'
import CrystalBoundary, { BoundaryWarning } from './CrystalBoundary.jsx'
import { defaultBonds } from './crystalBonds.js'
import CrystalBonds, { BoundaryAtoms } from './CrystalBonds.jsx'
import './crystalView.css'

const fmt = (xs) => xs.map((x) => +x.toFixed(4)).join(' · ')
const clamp = (z) => Math.min(5, Math.max(0.45, z))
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
      <dt>{cell.layer ? t('3D space group', '三维空间群') : t('Space group', '空间群')}</dt>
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
            {group && ' · '}
            {t('Source', '数据库')} #{db}
          </span>
        )}
      </dd>
    </div>
  )
}
export default function AtomCrystal({ cell, databaseGroup }) {
  const { t } = usePP()
  const canvas = useRef(null)
  const panel = useRef(null)
  const pointers = useRef(new Map())
  const click = useRef(null)
  const [size, resize] = useState({ width: 0, height: 0, dpr: 1 })
  const [view, rotate] = useState(initialView)
  const [zoom, scale] = useState(1)
  const [selection, select] = useState(null)
  const [overrides, recolor] = useState({})
  const [palette, setPalette] = useState('PerovPilot')
  const [drawer, setDrawer] = useState('')
  const [range, setRange] = useState(null)
  const showBonds = drawer === 'bonds'
  const showBoundary = drawer === 'bounds' && !cell.nonPeriodic
  function openBonds(open) {
    setEditingPair(null)
    setDrawer(open ? 'bonds' : '')
  }
  const [settings, setSettings] = useState(defaultBonds)
  const [editingPair, setEditingPair] = useState(null)
  const bondButton = useRef(null)
  function closeBonds() {
    openBonds(false)
    bondButton.current?.focus({ preventScroll: true })
  }
  const [representation, setStyle] = useState('sticks')
  const [repeat, setRepeat] = useState(1)
  const [measuring, measure] = useState(false)
  const [labels, setLabels] = useState(false)
  const [bounds, setBounds] = useState(true)
  const [axes, setAxes] = useState(true)
  const [direction, setDirection] = useState('3D')
  const [periodic, togglePeriodic] = useState(true)
  const [wide, setWide] = useState(false)

  const model = useMemo(
    () => buildCrystal(cell, periodic, repeat, { range, settings }),
    [cell, periodic, repeat, range, settings],
  )
  const activePair = showBonds && model.pairs.find((p) => p.key === editingPair)
  function changeBonds(next) {
    setSettings(next)
    // Space filling intentionally hides all sticks. Show the result of a
    // bond edit immediately, including edits from the boundary panel.
    if (representation === 'spheres') setStyle('sticks')
  }
  function applyRange(next) {
    const result = buildCrystal(cell, periodic, repeat, { range: next, settings })
    if (result.rangeError) return result.rangeError
    setRange(next)
    return null
  }
  function resetBoundary() {
    togglePeriodic(true)
    setRange(null)
    setSettings({ ...settings, coordination: null })
  }
  const colors = useMemo(
    () => ({ ...Object.fromEntries(model.colors), ...paletteColors(palette, cell.species), ...overrides }),
    [model, palette, overrides, cell],
  )
  const picks = selection?.model === model ? selection.ids : []
  const crystal = !cell.nonPeriodic
  const style = representation === 'octahedra' && !model.faces.length ? 'sticks' : representation
  const options = {
    cell: crystal && bounds,
    showAxes: crystal && axes,
    style,
    labels,
    picks,
    measuring,
    colors,
    palette,
  }
  const radius =
    { sticks: 1.03, octahedra: 0.79, spheres: 2.3, wire: 0.38 }[style] *
    (palette === 'VESTA' ? 0.87 : palette === 'Jmol' ? 1.1 : 1)
  const frame = useMemo(
    () =>
      projectCrystal(
        model,
        view,
        size.width < 400 && axes && crystal ? zoom * 0.86 : zoom,
        size.width,
        size.height,
        radius,
      ),
    [model, view, zoom, size, radius, axes, crystal],
  )
  function orient(key) {
    setDirection(key)
    rotate(key === '3D' ? initialView : axialView(model.axes, 'abc'.indexOf(key)))
    scale(1)
  }
  function turnView(horizontal, vertical) {
    setDirection('free')
    rotate((rows) => orbit(rows, horizontal, vertical))
  }
  function reset() {
    orient(cell.layer ? 'abc'[model.layerAxis] : '3D')
    select(null)
  }
  useLayoutEffect(() => {
    reset()
    setRepeat(cell.layer ? 3 : 1)
    setSettings(defaultBonds)
    setEditingPair(null)
    setRange(null)
    togglePeriodic(true)
    if (cell.nonPeriodic && drawer === 'bounds') setDrawer('')
  }, [cell])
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
    if (size.width)
      paintCrystal(canvas.current.getContext('2d'), model, frame, size, { ...options, activePair })
  })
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
      turnView((x - prev[0]) * 0.009, (y - prev[1]) * 0.009)
    }
  }
  function up(e) {
    if (pointers.current.delete(e.pointerId) && click.current && e.type === 'pointerup') {
      const rect = e.currentTarget.getBoundingClientRect()
      const hit = pickAtom(frame.atoms, e.clientX - rect.left, e.clientY - rect.top)
      if (!hit) select(null)
      else {
        const ids = measuring && picks.length < 3 && !picks.includes(hit.id) ? [...picks, hit.id] : [hit.id]
        select({ model, ids })
      }
    }
    click.current = null
  }
  function keys(e) {
    const turn = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, -0.14], ArrowDown: [0, 0.14] }[
      e.key
    ]
    if (turn) turnView(...turn)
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
        {crystal && (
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
              <div>
                <dt>{t('Volume', '体积')} (Å³)</dt>
                <dd>{+cell.volume.toFixed(3)}</dd>
              </div>
              <SpaceGroup cell={cell} databaseGroup={databaseGroup} />
            </dl>
          </div>
        )}
        <div className="atom-scene">
          <div className="crystal-toolbar">
            <div className="crystal-selects">
              <select
                aria-label={t('Representation', '显示模式')}
                title={t(
                  'Bond ranges are adjustable. Radii are schematic.',
                  '化学键可按原子间距离设置，球半径仅作示意。',
                )}
                value={style}
                onChange={(e) => setStyle(e.target.value)}
              >
                <option value="sticks">{t('Ball & stick', '球棍模型')}</option>
                {model.faces.length > 0 && <option value="octahedra">{t('Octahedra', '配位八面体')}</option>}
                <option value="spheres">{t('Spheres', '球体模型')}</option>
                <option value="wire">{t('Wireframe', '线框模型')}</option>
              </select>
              <select
                aria-label={t('Visual style', '可视化风格')}
                value={palette}
                onChange={(e) => {
                  setPalette(e.target.value)
                  recolor({})
                }}
              >
                {paletteNames.map((name) => (
                  <option key={name} value={name}>
                    {name === 'PerovPilot' ? t('Default', '默认') : name === 'CPK' ? 'CPK / RasMol' : name}
                  </option>
                ))}
              </select>
              {crystal && (
                <select
                  aria-label={t('Display cells', '显示晶胞数')}
                  title={t(
                    'Visual repetition only. The input cell is unchanged.',
                    '仅重复显示，不改变输入晶胞。',
                  )}
                  value={model.repeat}
                  onChange={(e) => {
                    setRepeat(+e.target.value)
                    setRange(null)
                  }}
                >
                  <option value={1}>{t('One cell', '单胞')}</option>
                  {[2, 3].map((n) => (
                    <option
                      key={n}
                      value={n}
                      disabled={cell.sites.length * n ** (cell.layer ? 2 : 3) > previewLimit}
                    >
                      {[0, 1, 2].map((i) => (i === model.layerAxis ? 1 : n)).join('×')}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label={t('View direction', '观察方向')}
                value={direction}
                onChange={(e) => orient(e.target.value)}
              >
                <option value="3D">{t('3D view', '三维视图')}</option>
                {direction === 'free' && (
                  <option value="free" disabled>
                    {t('Custom', '自由视角')}
                  </option>
                )}
                {['a', 'b', 'c'].map((d, i) => (
                  <option value={d} key={d}>
                    {t('Along ', '沿 ') + (crystal ? d : 'xyz'[i]) + t('', ' 轴')}
                  </option>
                ))}
              </select>
            </div>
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
          <div className={'crystal-body' + (showBonds || showBoundary ? ' with-bonds' : '')}>
            <div className="crystal-stage">
              <div className="crystal-legend">
                <div className="atom-elements">
                  {[...model.colors].map(([symbol, color]) => (
                    <label key={symbol} title={t('Change color for ', '调整颜色 · ') + symbol}>
                      <i style={{ background: colors[symbol] || color }} />
                      {symbol}
                      <input
                        type="color"
                        aria-label={t('Color for ', '元素颜色 · ') + symbol}
                        value={colors[symbol] || color}
                        onChange={(e) => recolor({ ...overrides, [symbol]: e.target.value })}
                      />
                    </label>
                  ))}
                  {Object.keys(overrides).length > 0 &&
                    action(t('Reset colors', '重置颜色'), RotateCcw, () => recolor({}))}
                </div>
                <div className="crystal-actions">
                  <button
                    className="crystal-ruler bond-trigger"
                    ref={bondButton}
                    aria-expanded={showBonds}
                    aria-pressed={showBonds}
                    title={t('Set bond lengths for each element pair', '按元素对设置化学键长')}
                    onClick={() => openBonds(!showBonds)}
                  >
                    <GitCommitHorizontal size={16} />
                    {t('Bonds', '化学键')}
                    {settings !== defaultBonds && (
                      <span className="bond-dot" aria-label={t('Custom', '自定义')} />
                    )}
                  </button>
                  <button
                    className="crystal-ruler"
                    aria-pressed={measuring}
                    onClick={() => {
                      measure(!measuring)
                      select(null)
                    }}
                  >
                    <Ruler size={15} />
                    {t('Measure', '测量')}
                  </button>
                </div>
              </div>
              <canvas
                ref={canvas}
                width={Math.round(size.width * size.dpr)}
                height={Math.round(size.height * size.dpr)}
                tabIndex={0}
                aria-label={
                  displayFormula(cell.formula) +
                  t(
                    ' structure. Arrow keys rotate, + and − zoom, 0 resets.',
                    ' 结构。方向键旋转，加减键缩放，0 复位。',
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
                {activePair && !measuring && !picks.length && style !== 'spheres' ? (
                  <>
                    <b>
                      {activePair.a}–{activePair.b}
                    </b>
                    {activePair.enabled ? (
                      !activePair.valid ? (
                        t('Invalid limits', '范围无效')
                      ) : (
                        <>
                          <span>
                            {activePair.max == null
                              ? t(`Min ${activePair.min} Å · Auto max`, `最短 ${activePair.min} Å · 自动上限`)
                              : `${activePair.min} – ${activePair.max} Å`}
                          </span>
                          <span>· {t(`${activePair.count} bonds`, `${activePair.count} 条连线`)}</span>
                        </>
                      )
                    ) : (
                      t('Hidden', '已隐藏')
                    )}
                  </>
                ) : (
                  <Inspect atoms={picks.map((i) => model.atoms[i])} measuring={measuring} crystal={crystal} />
                )}
                {picks.length > 0 && action(t('Clear selection', '清除选择'), X, () => select(null))}
              </div>
            </div>
            {showBoundary && (
              <CrystalBoundary
                key={cell.title + model.repeat + cell.formula}
                model={model}
                settings={settings}
                update={changeBonds}
                apply={applyRange}
                reset={resetBoundary}
                periodic={periodic}
                togglePeriodic={togglePeriodic}
                close={() => setDrawer('')}
                openBonds={() => openBonds(true)}
                style={style}
                setStyle={setStyle}
              />
            )}
            {showBonds && (
              <CrystalBonds
                model={model}
                settings={settings}
                onChange={changeBonds}
                active={activePair}
                focusPair={setEditingPair}
                colors={colors}
                style={style}
                setStyle={setStyle}
                openBoundary={crystal ? () => setDrawer('bounds') : null}
                close={closeBonds}
              />
            )}
          </div>
        </div>
        <BoundaryWarning code={model.searchError || model.rangeError} />
        {!showBonds && (model.overflow || model.pairs.some((p) => p.enabled && !p.valid)) && (
          <small role="status" className="bond-message">
            {model.overflow
              ? t('Too many bonds. Narrow the bond ranges.', '键数过多，请在“化学键”中缩小键长范围。')
              : t(
                  'Invalid bond ranges are hidden. Review bond settings.',
                  '无效范围的连线已隐藏，请检查化学键设置。',
                )}
          </small>
        )}
        <div className="crystal-settings">
          <div className="crystal-checks">
            {[
              crystal && [t('Cell', '晶胞'), bounds, setBounds],
              crystal && [t('Axes', '晶轴'), axes, setAxes],
              [t('Labels', '标签'), labels, setLabels],
            ]
              .filter(Boolean)
              .map(([name, checked, set]) => (
                <label className="inline" key={name}>
                  <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
                  {name}
                </label>
              ))}
            {crystal && (
              <>
                <BoundaryAtoms enabled={periodic} setEnabled={togglePeriodic} count={model.boundaryCount} />
                <button
                  className="link bounds-open"
                  aria-expanded={showBoundary}
                  onClick={() => setDrawer(showBoundary ? '' : 'bounds')}
                >
                  <SlidersHorizontal size={14} />
                  {t('Boundary', '边界设置')}
                  {(range || settings.coordination) && <span className="bond-dot" />}
                </button>
              </>
            )}
          </div>
          <ExportImage {...{ model, view, radius, frame, size, options, cell }} />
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

function Inspect({ atoms, measuring, crystal }) {
  const { t } = usePP()
  if (!atoms.length)
    return measuring ? (
      t(
        'Pick two atoms for distance, three for an angle at the second atom.',
        '依次点选两个原子测距，选第三个原子可测以第二个为顶点的夹角。',
      )
    ) : (
      <>
        <MousePointer2 size={14} />
        {t(
          'Drag to rotate · Scroll to zoom · Pick an atom or change its legend color',
          '拖动旋转 · 滚轮缩放 · 点选原子 · 点击图例改色',
        )}
      </>
    )
  if (atoms.length === 1) {
    const a = atoms[0]
    return (
      <>
        <b>
          {a.element} #{a.site}
        </b>
        <span>
          {crystal ? t('Fractional', '分数坐标') : t('Cartesian (Å)', '笛卡尔坐标 (Å)')} (
          {fmt(crystal ? a.frac : a.cart)})
        </span>
        {a.extra && <span>{t('Periodic neighbor', '跨晶胞配位原子')}</span>}
        {measuring && t('Pick the next atom', '请选择下一原子')}
      </>
    )
  }
  const { lengths, angle } = measureAtoms(atoms)
  return (
    <>
      <span>{atoms.map((a) => a.element + ' #' + a.site).join(' – ')}</span>
      <b>
        {lengths.map((x) => x.toFixed(3) + ' Å').join(' · ')}
        {angle !== null ? ' · ' + angle.toFixed(2) + '°' : null}
      </b>
    </>
  )
}

function ExportImage({ model, view, radius, frame, size, options, cell }) {
  const { t } = usePP()
  const dialog = useRef(null)
  const [format, choose] = useState('png')
  const [pixels, setPixels] = useState(3200)
  const [transparent, setTransparent] = useState(true)
  const [square, fitSquare] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const target = square ? { width: 600, height: 600 } : size
  const dpr = pixels / Math.max(1, target.width, target.height)
  const width = Math.round(target.width * dpr),
    height = Math.round(target.height * dpr)
  const vector = format === 'svg'
  const white = format === 'jpeg' || !transparent
  async function download() {
    setBusy(true)
    setError(false)
    const name = cell.formula.slice(0, 64) + '.' + format
    const opts = options.measuring ? options : { ...options, picks: [] }
    try {
      const scene = square ? projectCrystal(model, view, 0.92, target.width, target.height, radius) : frame
      if (vector) save(name, crystalSVG(model, scene, target, opts, white), 'image/svg+xml')
      else {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const type = 'image/' + format
        paintCrystal(canvas.getContext('2d'), model, scene, { ...target, dpr }, opts, white)
        const image = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.98))
        if (image?.type !== type) throw new Error('Image encoding unavailable')
        save(name, image, type)
      }
      dialog.current.close()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const title = t('Export image', '导出图片')
  return (
    <>
      <button
        className="outline"
        onClick={() => {
          setError(false)
          dialog.current.showModal()
        }}
        disabled={!size.width}
      >
        <ImageDown size={16} />
        {title}
      </button>
      <dialog ref={dialog} className="crystal-export" aria-label={title}>
        <div className="flow">
          <div className="row">
            <h3>{title}</h3>
            <button className="icon" aria-label={t('Close', '关闭')} onClick={() => dialog.current.close()}>
              <X size={18} />
            </button>
          </div>
          <label>
            {t('File format', '图片格式')}
            <select value={format} onChange={(e) => choose(e.target.value)}>
              <option value="png">PNG</option>
              <option value="svg">SVG · {t('Vector', '矢量图')}</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
            </select>
          </label>
          {!vector && (
            <label>
              {t('Long edge', '长边像素')}
              <select value={pixels} onChange={(e) => setPixels(+e.target.value)}>
                {[1600, 3200, 4800].map((n) => (
                  <option key={n} value={n}>
                    {n} px
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="inline">
            <input type="checkbox" checked={square} onChange={(e) => fitSquare(e.target.checked)} />
            {t('Fit structure to a square', '正方形画幅，自动适配结构')}
          </label>
          {format !== 'jpeg' && (
            <label className="inline">
              <input
                type="checkbox"
                checked={transparent}
                onChange={(e) => setTransparent(e.target.checked)}
              />
              {t('Transparent background', '透明背景')}
            </label>
          )}
          <small>
            {t(
              'Keeps the view, colors, visible bonds, axes, labels and measurements.',
              '保留当前视角、配色、连线及显示的晶轴、标签和测量标注。',
            )}
            {cell.sites.length > previewLimit && t(' Only preview sites are included.', '仅包含预览位点。')}
          </small>
          {error && (
            <small role="alert">
              {t('Try a smaller size or choose PNG or SVG.', '请降低分辨率或改选 PNG、SVG 格式。')}
            </small>
          )}
          <button className="primary" disabled={busy} onClick={download}>
            <ImageDown size={16} />
            {busy
              ? t('Rendering…', '正在渲染…')
              : t('Download', '下载') +
                ' ' +
                format.toUpperCase() +
                (vector ? '' : ' · ' + width + ' × ' + height)}
          </button>
        </div>
      </dialog>
    </>
  )
}
