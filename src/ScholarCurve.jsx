import React, { useState, useRef, useEffect } from 'react'
import CurveMethods from './CurveMethods.jsx'
import { ChartSpline, Undo2, RotateCcw, Download, ScanLine } from 'lucide-react'
import { usePP, curveCSV, save } from './util.js'
import { pdfFile } from './scholar.js'
import { rasterPanels, findSeries } from './scholarRaster.js'
import { Plot } from './visuals.jsx'
import { timeUnits, lifetimeUnits, traceBreaks } from './scholarLifetime.js'
import { LifetimeReview } from './ScholarLifetime.jsx'
import { methodLabel } from './scholarMethod.js'
import { vectorSeries } from './pdfVectors.js'
import {
  calibration,
  digitize,
  traceColor,
  voltageScale,
  currentUnits,
  needsArea,
  convertSweep,
  paperStudy,
} from './scholarCurve.js'
import './scholar.css'

function explain(message, t) {
  const zh = message.match(/(?:I–V )?[\u4e00-\u9fff].*$/)?.[0]
  if (zh) return t(message.slice(0, message.indexOf(zh)).trim(), zh)
  if (/bracket V/.test(message)) return t(message, '未覆盖 V = 0 或短路电流为零，请核对或补取端点。')
  if (/single nonzero Voc/.test(message))
    return t(message, '应有一个 J = 0 的交点。请核对曲线、标定或补取端点。')
  if (/monotonic sweep/.test(message)) return t(message, '请分开正反扫并去除重复电压。')
  if (/Incident power/.test(message)) return t(message, '入射功率需大于零。')
  return t(message, '请检查数据、坐标和单位。')
}
export function CurveReview({ paper, doc, scan, verify }) {
  const { t, record, setMeasured, setAnalysisTab, visit } = usePP()
  const [area, setArea] = useState('')
  const [power, setPower] = useState('100')
  let points, result, error
  try {
    points = convertSweep(scan, area)
    result = paperStudy(paper, doc, scan, power, area)
    result.title = [
      doc.source,
      t('p. ' + scan.page, '第 ' + scan.page + ' 页'),
      scan.panelIndex ? t('Plot ', '子图 ') + scan.panelIndex : null,
      scan.traceIndex ? t('Trace ', '曲线 ') + scan.traceIndex : null,
    ]
      .filter(Boolean)
      .join(' · ')
    result.description = t(
      'Source candidate. Check the device, scan direction, units and illumination before use.',
      '文献候选曲线，请核对器件、扫描方向、单位和光强。',
    )
  } catch (e) {
    error = e.message
  }
  function send() {
    setMeasured(record(result))
    setAnalysisTab(0)
    visit('Analyst')
  }
  function downloadSource() {
    const data = result || {
      candidate: true,
      source: doc.source,
      page: scan.page,
      doi: paper.doi,
      scan,
      pin_mW_cm2: power,
      area_cm2: needsArea(scan.yUnit) ? area : undefined,
      error,
    }
    save('Scholar-curve.json', JSON.stringify(data, null, 2), 'application/json')
  }
  // An incomplete scan can still be compared to the figure. Keep its original
  // units and signs, and never report fitted metrics or send it to Analyst.
  const breaks = new Set(result ? [] : traceBreaks(scan))
  const rawScan =
    !result &&
    scan.points.length > 1 &&
    scan.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))
  return (
    <>
      {(result || rawScan) && (
        <section className="sch-replot">
          <div className="row">
            <b>{result ? t('Extracted J–V', '提取的 J–V 曲线') : t('Raw scan', '原始扫描')}</b>
            {result ? (
              <small>
                MPP · {+result.metrics.vmp.toPrecision(4)} V · {+result.metrics.jmp.toPrecision(4)} mA/cm²
              </small>
            ) : (
              <small>{t('Original units · metrics unavailable', '原始单位 · 暂无性能指标')}</small>
            )}
          </div>
          {result ? (
            <Plot series={[{ curve: result.curve }]} xLabel="V (V)" yLabel="J (mA/cm²)" />
          ) : (
            <Plot
              series={[
                { curve: scan.points.map(({ x, y }, i) => ({ v: x, j: y, breakBefore: breaks.has(i) })) },
              ]}
              xLabel={'V (' + scan.xUnit + ')'}
              yLabel={(needsArea(scan.yUnit) ? 'I (' : 'J (') + scan.yUnit + ')'}
            />
          )}
        </section>
      )}
      <section className="flow scholar-review">
        <div className="flow sch-analysis">
          <div className="row sch-readout">
            <b>{t('Scan analysis', '扫描分析')}</b>
            <small>
              {methodLabel(scan.method, t)} · {scan.points.length}{' '}
              {scan.method === 'image trace' ? t('pixel samples', '个像素采样点') : t('points', '个点')} ·{' '}
              {scan.xUnit} / {scan.yUnit}
            </small>
          </div>
          <div className="sch-measurements">
            {needsArea(scan.yUnit) && (
              <label>
                {t('Active area', '有效面积')} (cm²)
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={area}
                  onChange={(e) => {
                    setArea(e.target.value)
                    verify?.(false)
                  }}
                />
              </label>
            )}
            <label>
              {t('Incident power', '入射功率')} (mW/cm²)
              <input
                type="number"
                min="0"
                step="any"
                value={power}
                onChange={(e) => {
                  setPower(e.target.value)
                  verify?.(false)
                }}
              />
            </label>
          </div>
          {result && (
            <>
              <div className="sch-metrics">
                {['voc', 'jsc', 'ff', 'pce'].map((k, i) => (
                  <span key={k}>
                    <span>{['Voc', 'Jsc', 'FF', 'PCE'][i]}</span>
                    <strong>{+result.metrics[k].toPrecision(4)}</strong>
                    {['V', 'mA/cm²', '%', '%'][i]}
                  </span>
                ))}
              </div>
              {result.metrics.warnings.map((w) => (
                <small key={w} className="sch-issue">
                  {t(
                    w,
                    w.startsWith('Sparse')
                      ? '数据点较少，最大功率点依赖插值。'
                      : '效率或填充因子超过 100%，请检查单位和测试条件。',
                  )}
                </small>
              ))}
            </>
          )}
          {!!result?.gaps && (
            <small className="sch-issue">
              {t(
                'Gaps or abrupt changes. Interpolated J–V metrics may be inaccurate. Check the plotted segments.',
                '扫描存在缺口或突变，插值指标可能不准确，请核对原图。',
              )}
            </small>
          )}
          {error && (
            <small role="status" className="sch-issue">
              {explain(error, t)}{' '}
              {t(
                'Resolve this before sending to Analyst. The source JSON is still available.',
                '修正后可送至数据分析，当前仍可导出来源与数据 JSON。',
              )}
            </small>
          )}
          {verify && (
            <label className="inline">
              <input type="checkbox" checked={scan.confirmed} onChange={(e) => verify(e.target.checked)} />
              {t('Checked against the source (optional)', '已对照原图核实（可选）')}
            </label>
          )}
        </div>
        <div className="flow sch-export">
          <div className="sch-actions">
            <button className="primary" onClick={send} disabled={!result}>
              <ChartSpline size={15} />
              {t('Open in Analyst', '送至数据分析')}
            </button>
            <button
              disabled={!points?.length}
              onClick={() => save('Scholar-JV.csv', curveCSV(points), 'text/csv;charset=utf-8')}
            >
              <Download size={14} />
              J–V CSV
            </button>
            <button onClick={downloadSource}>
              <Download size={14} />
              {t('Source + data', '来源与数据')} JSON
            </button>
          </div>
          <small className="sch-reminder">
            {t(
              'Check the trace, units and power before fitting. CSV keeps original signs. Analyst normalizes polarity.',
              '拟合前请核对曲线、单位和光强。CSV 保留原文正负号，数据分析将统一极性。',
            )}
          </small>
        </div>
      </section>
    </>
  )
}

function Digitizer({ paper, doc, page, panel, age }) {
  const Review = age ? LifetimeReview : CurveReview
  const { t } = usePP()
  const [automatic, setAutomatic] = useState(!!panel)
  const [limits, setLimits] = useState(panel?.limits || { x0: '0', x1: '', y0: '0', y1: '' })
  const [xUnit, setX] = useState(age ? 'h' : 'V'),
    [yUnit, setY] = useState(age ? 'retention-fraction' : 'mA/cm²')
  const [anchors, setAnchors] = useState([]),
    [pixels, setPixels] = useState([])
  const [snap, setSnap] = useState(false),
    [mode, setMode] = useState(panel ? 'color' : 'manual')
  const [zoom, setZoom] = useState('1')
  const [extend, setExtend] = useState(false)
  const holder = useRef(null)
  const [canvas, setCanvas] = useState(null),
    [error, setError] = useState('')
  const [original, setOriginal] = useState(null)
  const [frames, setFrames] = useState([]),
    [which, chooseFrame] = useState(-1)
  const [series, setSeries] = useState([]),
    [selected, selectSeries] = useState(null)
  const [origin, setOrigin] = useState({ x: 0, y: 0 }),
    [verified, verify] = useState(false)
  const frame = frames[which]
  function showSeries(item) {
    setMode('color')
    setPixels(item.points)
    setError('')
    setExtend(false)
    selectSeries(item)
    verify(false)
  }
  useEffect(() => {
    const ctrl = new AbortController()
    async function render() {
      try {
        const { renderPage } = await import('./pdfReader.js')
        const image = await renderPage(doc[pdfFile], page, ctrl.signal, true)
        if (ctrl.signal.aborted) return
        const data = image.getContext('2d').getImageData(0, 0, image.width, image.height)
        let plots = []
        if (panel) {
          const anchors = panel.anchors.map(({ x, y }) => ({
            x: Math.round(x * image.width),
            y: Math.round(y * image.height),
          }))
          plots = [
            {
              anchors,
              limits: panel.limits,
              xUnit: panel.xUnit,
              yUnit: panel.yUnit,
              frame: {
                x: anchors[0].x,
                b: anchors[1].x,
                top: Math.max(0, anchors[2].y - 0.12 * (anchors[0].y - anchors[2].y)),
                bottom: anchors[0].y,
              },
            },
          ]
        } else {
          try {
            plots = rasterPanels(data)
            // Typical voltage span is a ranking hint only, never an assignment of units.
            const rank = (p) =>
              !p.anchors
                ? 0
                : age
                  ? 1 +
                    (p.limits.x1 > 5 ? 2 : 0) +
                    (p.limits.y1 <= 1.5 ? 2 : 0) +
                    (p.limits.y1 <= 100 ? 1 : 0)
                  : p.limits.x1 > 0 && p.limits.x1 <= 5
                    ? 2
                    : 1
            plots.sort((a, b) => rank(b) - rank(a))
          } catch {
            /* retain manual tools on unsupported bitmaps */
          }
        }
        setFrames(plots)
        chooseFrame(plots.length ? 0 : -1)
        setOriginal({ image, data })
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e.message)
      }
    }
    render()
    return () => ctrl.abort()
  }, [doc, page, panel, age])
  useEffect(() => {
    if (!original) return
    const { image, data } = original
    let source = image,
      left = 0,
      top = 0
    setPixels([])
    setError('')
    setExtend(false)
    selectSeries(null)
    verify(false)
    setAutomatic(!!frame)
    setSnap(!!frame)
    setZoom('1')
    setX(age ? frame?.xUnit || 'h' : 'V')
    setY(
      age
        ? frame?.yUnit ||
            (frame?.limits?.y1 > 1.6 ? (frame.limits.y1 > 50 ? 'retention' : 'pce') : 'retention-fraction')
        : 'mA/cm²',
    )
    setMode(frame ? 'color' : 'manual')
    setSeries([])
    setLimits(frame?.limits || { x0: '', x1: '', y0: '', y1: '' })
    setAnchors([])
    if (frame) {
      const r = frame.frame
      const pad = Math.round(Math.min(0.24 * (r.b - r.x), 120))
      left = Math.max(0, Math.floor(r.x - pad))
      top = Math.max(0, Math.floor(r.top - pad * 0.35))
      source = document.createElement('canvas')
      source.width = Math.min(image.width, Math.ceil(r.b + pad * 0.32)) - left
      source.height = Math.min(image.height, Math.ceil(r.bottom + pad * 0.78)) - top
      source.getContext('2d').drawImage(image, -left, -top)
      const anchors = frame.anchors || [
        { x: r.x, y: r.bottom },
        { x: r.b, y: r.bottom },
        { x: r.x, y: r.top },
      ]
      setAnchors(anchors.map((p) => ({ x: p.x - left, y: p.y - top })))
      const traces = [...findSeries(data, r, !age), ...vectorSeries(image, r)].map((row) => ({
        ...row,
        points: row.points.map((p) => ({ ...p, x: p.x - left, y: p.y - top })),
      }))
      setSeries(traces)
      if (traces.length) showSeries(traces[0])
    }
    setOrigin({ x: left, y: top })
    holder.current.replaceChildren(source)
    setCanvas(source)
    const viewport = holder.current.parentElement.parentElement
    viewport.scrollLeft = viewport.scrollTop = 0
  }, [original, frame, age])
  let axis, axisError
  if (anchors.length === 3) {
    try {
      axis = calibration(anchors, limits)
    } catch (e) {
      axisError = e.message
    }
  }
  function mark(event) {
    if (!canvas) return
    verify(false)
    const box = canvas.getBoundingClientRect()
    const point = {
      x: Math.round(((event.clientX - box.left) * canvas.width) / box.width),
      y: Math.round(((event.clientY - box.top) * canvas.height) / box.height),
    }
    setError('')
    if (anchors.length < 3) return setAnchors([...anchors, point])
    if (!axis) return
    if (mode === 'manual') return setPixels([...pixels, point])
    if (extend && pixels.length) {
      const left = point.x < pixels[0].x
      if (!left && point.x <= pixels.at(-1).x)
        return setError(t('Add a point to the left or right of the trace.', '只能在轨迹左端或右端外补点。'))
      const marked = { ...point, manual: pixels.length }
      return setPixels(left ? [marked, ...pixels] : [...pixels, marked])
    }
    try {
      const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      // The last labelled tick can be below the frame. A small margin
      // allows tracing visible pixels above this tick without changing scale.
      const bounds = automatic
        ? [anchors[0], anchors[1], { ...anchors[2], y: anchors[2].y - 0.12 * (anchors[0].y - anchors[2].y) }]
        : anchors
      setPixels(traceColor(image, point, bounds, !age))
      selectSeries(null)
    } catch (e) {
      setError(e.message)
    }
  }
  function undo() {
    verify(false)
    if (pixels[0]?.manual === pixels.length - 1) setPixels(pixels.slice(1))
    else if (pixels.length) {
      if (mode === 'manual' || pixels.at(-1).manual) setPixels(pixels.slice(0, -1))
      else {
        selectSeries(null)
        setPixels([])
      }
    } else setAnchors(anchors.slice(0, -1))
    setError('')
  }
  const prompt = [
    t('1 · Click the lower left corner (X₀, Y₀).', '1 · 点击左下角 (X₀, Y₀)。'),
    t('2 · Click the lower right corner (X₁, Y₀).', '2 · 点击右下角 (X₁, Y₀)。'),
    t('3 · Click the upper left corner (X₀, Y₁).', '3 · 点击左上角 (X₀, Y₁)。'),
    mode === 'manual'
      ? age
        ? t(
            'Pick one series in time order. Start at the first measurement.',
            '从首个测量点开始，按时间顺序选取同一条曲线。',
          )
        : t(
            'Click one series in scan order. Include both axis crossings.',
            '沿单条曲线顺序取点，覆盖两个坐标轴交点。',
          )
      : t(
          'Click a colored curve. Check the overlay for gaps, markers and shared colors.',
          '点击彩色曲线，检查标记、断点及同色曲线干扰。',
        ),
  ][anchors.length]
  return (
    <div className="flow">
      {!!frames.length && (
        <div className="sch-picker">
          <label>
            {t('Detected plots', '识别到的子图')}
            <select value={which} onChange={(e) => chooseFrame(+e.target.value)}>
              {frames.map((p, i) => (
                <option key={i} value={i}>
                  {t('Plot', '图')} {i + 1} ·{' '}
                  {p.anchors
                    ? 'X ' + p.limits.x0 + ' – ' + p.limits.x1 + ' / Y ' + p.limits.y0 + ' – ' + p.limits.y1
                    : t('Check limits', '待填刻度')}
                </option>
              ))}
              <option value="-1">{t('Whole page · manual', '整页手动标定')}</option>
            </select>
          </label>
          <div className="sch-traces">
            {series.map((row, i) => (
              <button key={i} aria-pressed={row === selected} onClick={() => showSeries(row)}>
                <i style={{ background: row.ink || 'hsl(' + row.color + ' 72% 46%)' }} />
                {row.vector ? t('PDF vector', 'PDF 矢量') : t('Trace', '候选曲线')} {i + 1} ·{' '}
                {row.points.length} {t('points', '点')}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={'sch-plot-layout' + (mode === 'color' ? ' sch-compare' : '') + (age ? ' sch-age' : '')}>
        <section className="sch-plot-controls">
          <h5>
            <ScanLine size={15} />
            {age ? t('Time & efficiency', '时间与效率') : t('Calibrate & trace', '标定与取点')}
          </h5>
          <small>
            {age && automatic && frame?.anchors
              ? t(
                  'Check the time unit, PCE scale and linear ticks. Do not use log axes.',
                  '请核对时间单位、PCE 标度及线性刻度，不适用于对数轴。',
                )
              : automatic
                ? frame?.anchors
                  ? t(
                      'Estimated ticks. Verify plot, axis values and units against the original.',
                      '已识别刻度。请核对原图类型、标记点、刻度及单位。',
                    )
                  : t(
                      'Frame detected. Enter the values at the three markers.',
                      '已定位图框，请按三个标记点填写横纵轴刻度。',
                    )
                : t(
                    'For linear axes, enter the printed limits and mark three corners.',
                    '仅支持线性坐标。输入图中起止刻度，再标出三个角。',
                  )}
          </small>
          <div className={age ? 'scholar-axes sch-age-axes' : 'scholar-axes'}>
            {['x', 'y'].map((axis, i) => (
              <React.Fragment key={axis}>
                <label>
                  {age ? (i ? t('Efficiency', '效率') : t('Time', '时间')) : i ? 'J / I' : 'V'}
                  <select
                    value={i ? yUnit : xUnit}
                    onChange={(e) => {
                      verify(false)
                      i ? setY(e.target.value) : setX(e.target.value)
                    }}
                  >
                    {(age
                      ? Object.keys(i ? lifetimeUnits : timeUnits)
                      : i
                        ? currentUnits
                        : Object.keys(voltageScale)
                    ).map((u) => (
                      <option value={u} key={u}>
                        {age && i ? t(...lifetimeUnits[u]) : u}
                      </option>
                    ))}
                  </select>
                </label>
                {[0, 1].map((n) => (
                  <label key={n}>
                    {axis.toUpperCase() + ['₀', '₁'][n]}
                    <input
                      type="number"
                      step="any"
                      value={limits[axis + n]}
                      onChange={(e) => {
                        verify(false)
                        setLimits({ ...limits, [axis + n]: e.target.value })
                      }}
                    />
                  </label>
                ))}
              </React.Fragment>
            ))}
          </div>
          <div className="sch-trace-modes">
            <select aria-label={t('Zoom', '缩放')} value={zoom} onChange={(e) => setZoom(e.target.value)}>
              {[1, 1.5, 2, 3, 4, 6].map((z) => (
                <option key={z} value={z}>
                  {z * 100}%
                </option>
              ))}
            </select>
            <select
              aria-label={t('Digitization', '取点模式')}
              value={mode}
              onChange={(e) => {
                selectSeries(null)
                verify(false)
                setMode(e.target.value)
                setPixels([])
                setError('')
              }}
            >
              <option value="manual">{t('Pick points', '手动取点')}</option>
              <option value="color">{t('Trace color', '按颜色追踪')}</option>
            </select>
          </div>
          <div className="sch-trace-tools">
            <button onClick={undo} disabled={!anchors.length}>
              <Undo2 size={16} />
              {t('Undo', '撤销')}
            </button>
            <button
              onClick={() => {
                setAutomatic(false)
                setSeries([])
                selectSeries(null)
                verify(false)
                setSnap(false)
                setAnchors([])
                setPixels([])
                setError('')
              }}
            >
              <RotateCcw size={16} />
              {t('Recalibrate', '重新标定')}
            </button>
            {!!pixels.length && (
              <button
                onClick={() => {
                  setPixels([])
                  selectSeries(null)
                  verify(false)
                }}
              >
                {t('Clear series', '清除曲线')}
              </button>
            )}
          </div>
          {mode === 'color' && !!pixels.length && (
            <label className="inline">
              <input type="checkbox" checked={extend} onChange={(e) => setExtend(e.target.checked)} />
              {t('Pick missing endpoints manually', '手动补取缺失的端点')}
            </label>
          )}
          {axis && (
            <label className="inline">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) => {
                  setSnap(e.target.checked)
                  verify(false)
                }}
              />
              {t('Snap nearest point per axis to zero (≤2 px)', '每轴最近点在 2 像素内时吸附到零')}
            </label>
          )}
        </section>
        <div className="sch-figure">
          <div className="scholar-viewport">
            <div className="scholar-page" onClick={mark} style={{ width: +zoom * 100 + '%' }}>
              <div ref={holder} />
              {canvas && (
                <svg aria-hidden="true" viewBox={'0 0 ' + canvas.width + ' ' + canvas.height}>
                  {anchors.length === 3 && (
                    <path
                      d={`M${anchors[1].x} ${anchors[0].y}H${anchors[0].x}V${anchors[2].y}`}
                      fill="none"
                      stroke="#00877b"
                      strokeWidth="3"
                      strokeDasharray="8 6"
                    />
                  )}
                  {anchors.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={12 / Math.sqrt(+zoom)}
                      fill="#077766"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                  ))}
                  {pixels.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={mode === 'manual' || p.manual ? 9 / Math.sqrt(+zoom) : 2.5}
                      fill="#d10078"
                      stroke={mode === 'manual' ? '#fff' : 'none'}
                      strokeWidth="1.5"
                    />
                  ))}
                </svg>
              )}
            </div>
          </div>
          <div className="sch-plot-status">
            <b role="status">
              {(axisError && explain(axisError, t)) ||
                (!canvas
                  ? t('Rendering page…', '正在渲染页面…')
                  : mode === 'color' && pixels.length && extend
                    ? t(
                        'Click a visible point beyond either end of the trace.',
                        '在轨迹左端或右端外点选原图中清晰可见的点。',
                      )
                    : selected
                      ? t(
                          'Check the magenta trace for gaps and overlaps.',
                          '请核对洋红色轨迹，注意断点与重叠。',
                        )
                      : prompt)}
            </b>
            {error && <small role="alert">{explain(error, t)}</small>}
            {axis && (
              <small className="sch-scale">
                {t('Per pixel', '每像素约')} {+Math.abs(axis.sx).toPrecision(3)} {xUnit} ·{' '}
                {+Math.abs(axis.sy).toPrecision(3)} {age ? t(...lifetimeUnits[yUnit]) : yUnit}
                {t('. ', '。')}
                {t('Check line width and calibration.', '线宽和标定会影响精度。')}
              </small>
            )}
          </div>
        </div>
        {axis && !!pixels.length && (
          <Review
            key={which}
            verify={automatic ? verify : undefined}
            paper={paper}
            doc={doc}
            scan={{
              page,
              kind: age ? 'age' : 'jv',
              panelIndex: which < 0 ? undefined : which + 1,
              traceHue: selected?.vector ? undefined : selected?.color,
              traceInk: selected?.ink,
              curvedVector: selected?.curved,
              traceIndex: selected ? series.indexOf(selected) + 1 : undefined,
              confirmed: automatic ? verified : undefined,
              method:
                (selected?.vector ? 'PDF vector' : selected ? 'image trace' : mode) +
                (pixels.some((p) => p.manual) ? ' + picked endpoints' : ''),
              xUnit,
              yUnit,
              points: digitize(pixels, axis, snap),
              calibration: {
                automatic,
                limits,
                anchors,
                snap,
                pixels,
                origin,
                pageWidth: original.image.width,
                pageHeight: original.image.height,
                width: canvas.width,
                height: canvas.height,
              },
            }}
          />
        )}
      </div>
    </div>
  )
}

export function DocumentTools({ doc, paper, initial = false, single = false, kind = 'jv' }) {
  const age = kind === 'age'
  const Review = age ? LifetimeReview : CurveReview
  const sources = (doc.panels || []).filter((p) => (p.kind || 'jv') === kind)
  const tables = (doc.tables || []).filter((p) => (p.kind || 'jv') === kind)
  const pages = (age ? doc.lifetimePages : doc.figurePages) || []
  const { t } = usePP()
  const [open, setOpen] = useState(initial && !!doc[pdfFile]),
    [page, setPage] = useState(sources[0]?.page || pages[0] || 1)
  const [panelIndex, setPanelIndex] = useState(0)
  const panels = sources.filter((p) => p.page === page) || []
  const [table, setTable] = useState(tables.length ? 0 : null)
  if (!doc.pdf && !tables.length) return null
  return (
    <div className="scholar-doc flow">
      <div className="row">
        <small>
          {doc.source} · {doc.pages} {t('pages', '页')}
          {tables.length > 0 && ' · ' + tables.length + ' ' + t('scan tables', '扫描表')}
          {sources.length > 0 && ' · ' + sources.length + ' ' + t('plots with axes detected', '张图可预标定')}
        </small>
        {!single && doc[pdfFile] && (
          <button className="outline" onClick={() => setOpen(!open)}>
            <ChartSpline size={16} />
            {open
              ? t('Close figure', '关闭原图')
              : age
                ? t('Digitize lifetime', '提取寿命曲线')
                : t('Digitize J–V / I–V', '提取 J–V / I–V 曲线')}
          </button>
        )}
      </div>
      <CurveMethods kind={kind} />
      {doc.pdf && !doc.textPages && (
        <small>
          {t(
            'No selectable text. Use figure digitization or import a copy with OCR.',
            '无可选文本。可从图中取点，或导入经过 OCR 的副本。',
          )}
        </small>
      )}
      {doc.pdf && !doc[pdfFile] && (
        <small>
          {t(
            'Reopen the same PDF to inspect figures. The PDF itself is not stored.',
            '重新导入同一份 PDF 即可查看图表。浏览器不保存原文件。',
          )}
        </small>
      )}
      {open && (
        <>
          <div className="sch-page-nav">
            <label>
              {t('PDF page', 'PDF 页码')}{' '}
              <select
                value={page}
                onChange={(e) => {
                  setPage(+e.target.value)
                  setPanelIndex(0)
                }}
              >
                {Array.from({ length: doc.pages }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                    {sources.some((p) => p.page === i + 1)
                      ? ' · ' + t('Axes', '刻度')
                      : pages.includes(i + 1)
                        ? ' · ' + (age ? t('Stability mention', '提及稳定性') : t('J–V mention', '提及 J–V'))
                        : ''}
                  </option>
                ))}
              </select>
            </label>
            {panels.length > 1 && (
              <label>
                {t('Plot', '图表')}
                <select value={panelIndex} onChange={(e) => setPanelIndex(+e.target.value)}>
                  {panels.map((p, i) => (
                    <option key={i} value={i}>
                      #{i + 1} · {p.limits.x0} – {p.limits.x1} {p.xUnit || 'V'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <small>
              {t(
                'Switching pages resets the trace. Check the original axes.',
                '切换页面或子图会重置选点。请核对坐标轴，避免选中其他类型的图。',
              )}
            </small>
          </div>
          <Digitizer
            key={page + ':' + panelIndex}
            paper={paper}
            doc={doc}
            page={page}
            panel={panels[panelIndex]}
            age={age}
          />
        </>
      )}
      {table !== null && (
        <>
          <label>
            {t('Candidate scan table', '候选扫描数据表')}{' '}
            <select value={table} onChange={(e) => setTable(+e.target.value)}>
              {tables.map((scan, i) => (
                <option key={i} value={i}>
                  #{i + 1} · p. {scan.page} · {scan.header}
                </option>
              ))}
            </select>
          </label>
          <div className="sch-plot-layout sch-table-review">
            <Review key={table} paper={paper} doc={doc} scan={tables[table]} />
          </div>
        </>
      )}
    </div>
  )
}
