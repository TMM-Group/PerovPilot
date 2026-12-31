import React, { useState, useRef, useEffect } from 'react'
import { ChartSpline, Undo2, RotateCcw } from 'lucide-react'
import { usePP, curveCSV, save } from './util.js'
import { pdfFile } from './scholar.js'
import { Plot } from './visuals.jsx'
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

function CurveReview({ paper, doc, scan }) {
  const { t, record, setMeasured, setAnalysisTab, visit } = usePP()
  const [area, setArea] = useState('')
  const [power, setPower] = useState('100')
  let points, result, error
  try {
    points = convertSweep(scan, area)
    result = paperStudy(paper, doc, scan, power, area)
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
  return (
    <section className="flow scholar-review">
      <div className="inline">
        <b>
          {scan.points.length} {t('points', '个点')} · {scan.xUnit} / {scan.yUnit}
        </b>
        {needsArea(scan.yUnit) && (
          <label>
            {t('Active area', '有效面积')} (cm²)
            <input type="number" step="any" min="0" value={area} onChange={(e) => setArea(e.target.value)} />
          </label>
        )}
        <label>
          {t('Incident power', '入射功率')} (mW/cm²)
          <input type="number" min="0" step="any" value={power} onChange={(e) => setPower(e.target.value)} />
        </label>
      </div>
      {result && (
        <>
          <Plot series={[{ curve: result.curve }]} xLabel="V (V)" yLabel="J (mA/cm²)" />
          <div className="inline">
            {['voc', 'jsc', 'ff', 'pce'].map((k, i) => (
              <span key={k}>
                <b>{['Voc', 'Jsc', 'FF', 'PCE'][i]}</b> {+result.metrics[k].toPrecision(4)}{' '}
                {['V', 'mA/cm²', '%', '%'][i]}
              </span>
            ))}
          </div>
          {result.metrics.warnings.map((w, i) => (
            <small key={w}>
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
      {error && (
        <small role="status">
          {error}{' '}
          {t(
            'Use a single monotone sweep covering both crossings.',
            '请使用一条单调扫描，覆盖 V=0 和 J=0 两个交点。',
          )}
        </small>
      )}
      <div className="inline">
        <button className="primary" onClick={send} disabled={!result}>
          {t('Open in Analyst', '送至 Analyst')}
        </button>
        <button
          disabled={!points?.length}
          onClick={() => save('Scholar-JV.csv', curveCSV(points), 'text/csv;charset=utf-8')}
        >
          J–V CSV
        </button>
        <button
          onClick={() =>
            save(
              'Scholar-curve.json',
              JSON.stringify(
                result || {
                  candidate: true,
                  source: doc.source,
                  page: scan.page,
                  doi: paper.doi,
                  scan,
                  pin_mW_cm2: power,
                  area_cm2: needsArea(scan.yUnit) ? area : undefined,
                  error,
                },
                null,
                2,
              ),
              'application/json',
            )
          }
        >
          {t('Source + data', '来源与数据')} JSON
        </button>
      </div>
      <small>
        {t(
          'Power defaults to 100 mW/cm². CSV retains the source signs. Analyst normalizes polarity. Check the original before fitting.',
          '默认光强 100 mW/cm²。CSV 保留原文正负号，Analyst 统一极性。拟合前请核实原文。',
        )}
      </small>
    </section>
  )
}

function Digitizer({ paper, doc, page, panel }) {
  const { t } = usePP()
  const [automatic, setAutomatic] = useState(!!panel)
  const [limits, setLimits] = useState(panel?.limits || { x0: '0', x1: '', y0: '0', y1: '' })
  const [xUnit, setX] = useState('V'),
    [yUnit, setY] = useState('mA/cm²')
  const [anchors, setAnchors] = useState([]),
    [pixels, setPixels] = useState([])
  const [snap, setSnap] = useState(false),
    [mode, setMode] = useState(panel ? 'color' : 'manual')
  const [zoom, setZoom] = useState(panel ? '3' : '1')
  const [extend, setExtend] = useState(false)
  const holder = useRef(null)
  const [canvas, setCanvas] = useState(null),
    [error, setError] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    async function render() {
      try {
        const { renderPage } = await import('./pdfReader.js')
        const image = await renderPage(doc[pdfFile], page, ctrl.signal)
        if (ctrl.signal.aborted) return
        holder.current.replaceChildren(image)
        setCanvas(image)
        if (panel) {
          const anchors = panel.anchors.map(({ x, y }) => ({ x: x * image.width, y: y * image.height }))
          setAnchors(anchors)
          const viewport = holder.current.parentElement.parentElement
          viewport.scrollLeft =
            ((panel.anchors[0].x + panel.anchors[1].x) / 2) * image.clientWidth - viewport.clientWidth / 2
          viewport.scrollTop =
            ((panel.anchors[0].y + panel.anchors[2].y) / 2) * image.clientHeight - viewport.clientHeight / 2
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e.message)
      }
    }
    render()
    return () => ctrl.abort()
  }, [doc, page, panel])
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
      setPixels(traceColor(image, point, bounds))
    } catch (e) {
      setError(e.message)
    }
  }
  function undo() {
    if (pixels[0]?.manual === pixels.length - 1) setPixels(pixels.slice(1))
    else if (pixels.length) setPixels(mode === 'manual' || pixels.at(-1).manual ? pixels.slice(0, -1) : [])
    else setAnchors(anchors.slice(0, -1))
    setError('')
  }
  const prompt = [
    t('1 · Click the lower left corner (X₀, Y₀).', '1 · 点击左下角 (X₀, Y₀)。'),
    t('2 · Click the lower right corner (X₁, Y₀).', '2 · 点击右下角 (X₁, Y₀)。'),
    t('3 · Click the upper left corner (X₀, Y₁).', '3 · 点击左上角 (X₀, Y₁)。'),
    mode === 'manual'
      ? t(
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
      <small>
        {automatic
          ? t(
              'Estimated from the printed ticks. Check all three markers before tracing.',
              '已根据图中刻度预标定。请先核对三个标记点。',
            )
          : t(
              'Linear axes only. Enter the printed limits and mark three corners on the page. Zoom in for precise selection.',
              '仅支持线性坐标。输入图中轴的起止刻度，再在原图上标出三个角。可放大精确定位。',
            )}
      </small>
      <div className="scholar-axes">
        {['x', 'y'].map((axis, i) => (
          <React.Fragment key={axis}>
            <label>
              {i ? 'J / I' : 'V'}
              <select
                value={i ? yUnit : xUnit}
                onChange={(e) => (i ? setY(e.target.value) : setX(e.target.value))}
              >
                {(i ? currentUnits : Object.keys(voltageScale)).map((u) => (
                  <option key={u}>{u}</option>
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
                  onChange={(e) => setLimits({ ...limits, [axis + n]: e.target.value })}
                />
              </label>
            ))}
          </React.Fragment>
        ))}
      </div>
      <div className="inline">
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
            setMode(e.target.value)
            setPixels([])
            setError('')
          }}
        >
          <option value="manual">{t('Pick points', '手动取点')}</option>
          <option value="color">{t('Trace color', '按颜色追踪')}</option>
        </select>
        <button onClick={undo} disabled={!anchors.length}>
          <Undo2 size={16} />
          {t('Undo', '撤销')}
        </button>
        <button
          onClick={() => {
            setAutomatic(false)
            setAnchors([])
            setPixels([])
            setError('')
          }}
        >
          <RotateCcw size={16} />
          {t('Recalibrate', '重新标定')}
        </button>
        {!!pixels.length && <button onClick={() => setPixels([])}>{t('Clear series', '清除曲线')}</button>}
      </div>
      {mode === 'color' && !!pixels.length && (
        <label className="inline">
          <input type="checkbox" checked={extend} onChange={(e) => setExtend(e.target.checked)} />
          {t('Pick missing endpoints manually', '手动补取缺失的端点')}
        </label>
      )}
      <b role="status">
        {axisError ||
          (!canvas
            ? t('Rendering page…', '正在渲染页面…')
            : mode === 'color' && pixels.length && extend
              ? t(
                  'Click a visible point beyond either end of the trace.',
                  '在轨迹左端或右端外点选原图中清晰可见的点。',
                )
              : prompt)}
      </b>
      {error && <small role="alert">{error}</small>}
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
      {axis && (
        <>
          <small>
            {t('One rendered pixel corresponds to', '每个渲染像素约为')} {+Math.abs(axis.sx).toPrecision(3)}{' '}
            {xUnit} · {+Math.abs(axis.sy).toPrecision(3)} {yUnit}.{' '}
            {t(
              'Line width, image quality and calibration can add larger errors.',
              '线宽、图像质量和标定可能带来更大误差。',
            )}
          </small>
          <label className="inline">
            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
            {t(
              'Snap the nearest point per axis to zero within 2 rendered pixels',
              '每轴仅最近点在 2 个渲染像素内时吸附到零',
            )}
          </label>
          {!!pixels.length && (
            <CurveReview
              paper={paper}
              doc={doc}
              scan={{
                page,
                method: pixels.some((p) => p.manual) ? 'color + picked endpoints' : mode,
                xUnit,
                yUnit,
                points: digitize(pixels, axis, snap),
                calibration: {
                  automatic,
                  limits,
                  anchors,
                  snap,
                  pixels,
                  width: canvas.width,
                  height: canvas.height,
                },
              }}
            />
          )}
        </>
      )}
    </div>
  )
}

export function DocumentTools({ doc, paper }) {
  const { t } = usePP()
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(doc.panels?.[0]?.page || doc.figurePages[0] || 1)
  const [panelIndex, setPanelIndex] = useState(0)
  const panels = doc.panels?.filter((p) => p.page === page) || []
  const [table, setTable] = useState(doc.tables.length ? 0 : null)
  if (!doc.pdf && !doc.tables.length) return null
  return (
    <div className="scholar-doc flow">
      <div className="row">
        <small>
          {doc.source} · {doc.pages} {t('pages', '页')}
          {doc.tables.length > 0 && ' · ' + doc.tables.length + ' ' + t('scan tables', '扫描表')}
          {doc.panels?.length > 0 &&
            ' · ' + doc.panels.length + ' ' + t('J–V (axes detected)', '张图可预标定')}
        </small>
        {doc[pdfFile] && (
          <button className="outline" onClick={() => setOpen(!open)}>
            <ChartSpline size={16} />
            {open ? t('Close figure', '关闭原图') : t('Digitize J–V / I–V', '提取 J–V / I–V 曲线')}
          </button>
        )}
      </div>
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
          <div className="inline">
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
                    {doc.panels?.some((p) => p.page === i + 1)
                      ? ' · ' + t('Axes', '刻度')
                      : doc.figurePages.includes(i + 1)
                        ? ' · J–V ?'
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
                      #{i + 1} · {p.limits.x0} – {p.limits.x1} V
                    </option>
                  ))}
                </select>
              </label>
            )}
            <small>
              {t(
                '“?” marks a page mentioning J–V or I–V. Check the actual panel. Changing pages clears selections.',
                '“?” 表示本页提到了 J–V 或 I–V，请核对原图。切换页面将清除选点。',
              )}
            </small>
          </div>
          <Digitizer
            key={page + ':' + panelIndex}
            paper={paper}
            doc={doc}
            page={page}
            panel={panels[panelIndex]}
          />
        </>
      )}
      {table !== null && (
        <>
          <label>
            {t('Candidate scan table', '候选扫描数据表')}{' '}
            <select value={table} onChange={(e) => setTable(+e.target.value)}>
              {doc.tables.map((scan, i) => (
                <option key={i} value={i}>
                  #{i + 1} · p. {scan.page} · {scan.header}
                </option>
              ))}
            </select>
          </label>
          <CurveReview key={table} paper={paper} doc={doc} scan={doc.tables[table]} />
        </>
      )}
    </div>
  )
}
