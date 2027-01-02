import { atomMessage } from './atomMessages.js'
import React, { useState, useRef } from 'react'
import {
  ArrowUpRight,
  Upload,
  Download,
  Sun,
  FileText,
  ChevronRight,
  ShieldCheck,
  Box,
  X,
} from 'lucide-react'
import { Plot } from './visuals.jsx'
import { usePP, save } from './util.js'
import { slme } from './atomResults.js'
import { parsePotential, potentialFile } from './AtomJobs.js'
import { parseCalculation } from './atomSpectra.js'
import AtomDispersion from './AtomDispersion.jsx'
import { am15g } from './am15g.js'
import { adoptSlmeDraft, defaultSlmeInputs, validateSlmeInputs } from './slmeInputs.js'
import SlmeMethod from './SlmeMethod.jsx'
import PotentialReferences from './PotentialReferences.jsx'
import './atomSpectra.css'

function Chart({ title, xLabel, yLabel, labels = [], rows, header, file, mpp, csvRows = rows, children }) {
  const { t, notify } = usePP()
  const ref = useRef(null)
  const [all, showAll] = useState(false)
  const visible = ['absorption', 'dielectric', 'DOS'].includes(file)
    ? rows.filter(([v]) => Math.abs(v) <= 5)
    : rows
  const zoom = visible.length >= 3 && visible.length < rows.length
  const shown = zoom && !all ? visible : rows
  const step = children ? 1 : Math.max(1, Math.ceil(shown.length / 4000))
  const reduced = step === 1 ? shown : shown.filter((_, i) => i % step === 0 || i === shown.length - 1)
  const series = labels.map((label, i) => ({
    label,
    curve: reduced.map((row) => ({ v: row[0], j: row[i + 1] })),
  }))
  async function exportPlot(png) {
    const clone = ref.current.querySelector('svg.chart').cloneNode(true)
    clone.querySelector('[data-hover]')?.remove()
    clone.setAttribute('font-family', 'Arial, sans-serif')
    if (!children) clone.setAttribute('viewBox', mpp ? '0 -25 590 310' : '0 0 590 300')
    const box = clone.viewBox.baseVal
    const width = 3200,
      height = Math.round((width * box.height) / box.width)
    clone.setAttribute('width', String(width))
    clone.setAttribute('height', String(height))
    if (labels.length > 1) {
      const legend = document.createElementNS('http://www.w3.org/2000/svg', 'text')
      legend.setAttribute('x', '295')
      legend.setAttribute('y', '292')
      legend.setAttribute('text-anchor', 'middle')
      legend.setAttribute('font-size', '13')
      labels.forEach((label, i) => {
        const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan')
        span.setAttribute('fill', clone.querySelectorAll('polyline')[i]?.getAttribute('stroke') || '#27364b')
        span.textContent = '  ' + label + '  '
        legend.appendChild(span)
      })
      clone.appendChild(legend)
    }
    const xml = new XMLSerializer().serializeToString(clone)
    if (!png) return save(file + '.svg', xml, 'image/svg+xml')
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(img, 0, 0, width, height)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve))
      if (!blob) throw Error()
      save(file + '.png', blob, 'image/png')
    } catch {
      notify(t('Image export failed. Try SVG.', '图片导出失败，请尝试 SVG。'))
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return (
    <div className="flow atom-plot" ref={ref}>
      <div className="row">
        <h3>{title}</h3>
        <div className="inline">
          {zoom && (
            <button className="link" onClick={() => showAll(!all)}>
              {all ? (file === 'DOS' ? '±5 eV' : '0–5 eV') : t('Full range', '全范围')}
            </button>
          )}
          <button className="link" onClick={() => exportPlot(false)}>
            <Download size={14} /> SVG
          </button>
          <button className="link" onClick={() => exportPlot(true)}>
            <Download size={14} /> PNG
          </button>
          <button
            className="link"
            onClick={() =>
              save(
                file + '.csv',
                header +
                  '\n' +
                  (typeof csvRows === 'function' ? csvRows() : csvRows)
                    .map((row) => row.join(','))
                    .join('\n'),
                'text/csv;charset=utf-8',
              )
            }
          >
            <Download size={14} /> CSV
          </button>
        </div>
      </div>
      {children || <Plot series={series} xLabel={xLabel} yLabel={yLabel} mpp={mpp} />}
      {step > 1 && (
        <small>{t('Chart subsampled. CSV includes all rows.', '图表已抽样，CSV 含全部数据。')}</small>
      )}
    </div>
  )
}

// Atom indices are discrete. Stems and markers avoid suggesting interpolation
// between adjacent sites or hiding a singleton or equal forces by symmetry.
function ForcePlot({ potential: { rows, max } }) {
  const { t } = usePP()
  const n = rows.length
  const x = (i) => 89 + (474 * (i - 1 + (n < 10 ? 0.5 : 0))) / (n < 10 ? n : n - 1)
  const count = Math.min(7, n)
  const ticks = Array.from(
    { length: count },
    (_, i) => 1 + Math.round((i * (n - 1)) / Math.max(1, count - 1)),
  )
  const order = Math.floor(Math.log10(max || 1))
  const exponent = order < -1 || order >= 3 ? Math.max(-307, order) : 0
  const unit = 10 ** exponent
  const top = max / unit || 1
  const base = 10 ** Math.floor(Math.log10(top / 4))
  const step = Math.ceil(top / 4 / base) * base
  const y = (f) => 218 - 49 * (f / unit / step)
  const index = t('Atom index', '原子序号')
  const axis = exponent ? '|F| (×10^' + exponent + ' eV/Å)' : '|F| (eV/Å)'
  return (
    <svg className="chart atom-forces" viewBox="0 0 590 279" role="img" aria-label={axis + ' · ' + index}>
      <g fill="#27364b" fontSize="14">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i} transform={'translate(0 ' + (218 - i * 49) + ')'}>
            <path d="M82 0H571" stroke="#d9e0e6" />
            <text x="73" y="5" textAnchor="end">
              {+(step * i).toPrecision(5)}
            </text>
          </g>
        ))}
        <path d="M82 22V218H571" fill="none" stroke="#243248" strokeWidth="1.25" />
        <g textAnchor="middle" data-indices="">
          {ticks.map((i) => (
            <text key={i} x={x(i)} y="242">
              {i}
            </text>
          ))}
        </g>
        <text x="325" y="268" textAnchor="middle" fontSize="15">
          {index}
        </text>
        <text transform="translate(15 120) rotate(-90)" textAnchor="middle" fontSize="15">
          {axis}
        </text>
      </g>
      {n <= 90 && (
        <path
          d={rows.map(([i, , , , f]) => 'M' + x(i) + ' 218V' + y(f)).join('')}
          stroke="#61b9a8"
          strokeWidth={n < 40 ? 2.5 : 1.5}
          fill="none"
        />
      )}
      <g fill="#087762">
        {rows.map(([i, , , , f]) => (
          <circle key={i} cx={x(i)} cy={y(f)} r={n <= 30 ? 5 : n <= 90 ? 2.5 : 1.6}>
            <title>
              {index} {i} · {+f.toPrecision(7)} eV/Å
            </title>
          </circle>
        ))}
      </g>
    </svg>
  )
}

function Dispersion({ result: r, phonon = false }) {
  const { t } = usePP()
  const b = r.bands
  const data = phonon
    ? r.phonons
    : (r.dispersion ?? {
        rows: b.bandRows.map(({ energies }, i) => [i + 1, ...energies]),
        coords: b.bandRows.map((row) => row.coord),
        indexed: true,
      })
  const { rows, coords, spin, indexed } = data
  const zero = phonon ? 0 : (b?.vbm ?? r.dos?.fermi ?? 0)
  const relative = !phonon && (b || r.dos?.fermi != null)
  const yLabel = phonon
    ? t('Frequency (THz)', '频率 (THz)')
    : relative
      ? b
        ? 'E − VBM (eV)'
        : 'E − EF (eV)'
      : 'E (eV)'
  const xLabel = phonon
    ? t('q-path distance', 'q 路径距离')
    : indexed
      ? t('k-point index', 'k 点序号')
      : t('k-path distance', 'k 路径距离')
  const branches = rows[0].length - 1
  const columns = Array.from({ length: branches }, (_, i) => {
    const channel = spin === 2 ? (i < branches / 2 ? 'up_' : 'down_') : ''
    const j = (spin === 2 ? i % (branches / 2) : i) + (b && !r.dispersion ? b.startBand : 1)
    return phonon
      ? 'frequency_THz_' + j
      : channel + 'E' + j + (relative ? (b ? '_minus_VBM' : '_minus_EF') : '') + '_eV'
  })
  return (
    <>
      {rows.length > 1 && (
        <Chart
          title={phonon ? t('Phonon dispersion', '声子色散') : t('Electronic bands', '电子能带')}
          file={phonon ? 'phonons' : 'bands'}
          rows={rows}
          csvRows={() =>
            rows.map(([x, ...values], i) => [x, ...(coords?.[i] ?? []), ...values.map((v) => v - zero)])
          }
          header={
            (phonon ? 'q_distance,' : indexed ? 'k_index,' : 'k_distance,') +
            (coords ? (phonon ? 'qx,qy,qz,' : 'kx,ky,kz,') : '') +
            columns.join(',')
          }
        >
          <AtomDispersion {...{ data, phonon, zero, xLabel, yLabel }} />
        </Chart>
      )}
      {rows.length === 1 && (
        <small>
          {t('One k point. A dispersion plot requires a path.', '只有一个 k 点，绘制能带需要一条路径。')}
        </small>
      )}
      <small className="muted">
        {phonon
          ? t(
              'Negative values denote imaginary frequencies. Check the THz unit and convergence near Γ.',
              '负值表示虚频。请确认频率单位为 THz，并检查 Γ 点附近的收敛性。',
            )
          : indexed
            ? t(
                'File order. Confirm the k path before interpreting a mesh as a dispersion.',
                '按文件中的 k 点顺序绘制。请确认使用了能带路径，均匀网格不代表高对称路径。',
              )
            : t('Path and energy zero follow the input file.', '路径与能量零点沿用输入文件。')}
      </small>
    </>
  )
}

function Bands({ result }) {
  const { t, sendGap } = usePP()
  const b = result.bands
  const valid = b && b.gap >= 1 && b.gap <= 2.3
  return (
    <section className="flow">
      <Dispersion result={result} />
      {b && (
        <>
          <div className="tablewrap">
            <table>
              <tbody>
                {[
                  [t('Minimum direct gap', '最小直接带隙'), b.directGap, b.kDirect],
                  ['VBM', b.vbm, b.kVbm],
                  ['CBM', b.cbm, b.kCbm],
                ].map(([label, e, k]) => (
                  <tr key={label}>
                    <th>{label}</th>
                    <td>{e.toFixed(4)} eV</td>
                    <td>k ({k.map((x) => +x.toFixed(4)).join(', ')})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            {valid
              ? t(
                  'Transfer the Kohn–Sham gap as an uncalibrated input.',
                  '可将 Kohn–Sham 带隙作为待校准输入。',
                )
              : t('Outside Device range (1–2.3 eV).', '超出器件仿真范围（1–2.3 eV）。')}
          </small>
          {valid && (
            <button className="outline" onClick={() => sendGap(b.gap)}>
              {t('Use gap in Device', '将带隙传给器件仿真')}
              <ArrowUpRight size={15} />
            </button>
          )}
        </>
      )}
    </section>
  )
}

function SlmePreview({ active, onOptics, onSpectrum }) {
  const { t } = usePP()
  const data = active?.spectrum
  return (
    <section className="card atom-analysis flow slme-preview">
      <div className="row">
        <h3>
          {data ? t('Absorption spectrum', '吸收谱预览') : t('Incident solar spectrum', '入射太阳光谱')}
        </h3>
        <span className="badge">
          {data ? t('Imported', '已导入') : t('AM1.5G reference', 'AM1.5G 参考光谱')}
        </span>
      </div>
      {data ? (
        <>
          <div className="row">
            <b>{active.name}</b>
            <small>
              {data.length} {t('points', '个采样点')} · {+data[0][0].toFixed(4)}–{+data.at(-1)[0].toFixed(4)}{' '}
              eV
            </small>
          </div>
          <Plot
            xLabel="E (eV)"
            yLabel="α (10⁵ cm⁻¹)"
            series={[
              {
                label: 'α',
                curve: data
                  .filter((_, i) => i % Math.ceil(data.length / 3000) === 0 || i === data.length - 1)
                  .map(([v, j]) => ({ v, j: j / 1e5 })),
              },
            ]}
          />
          <small>
            {t(
              'Check the absorption edge against Eda before calculating. Make sure both energies and the spectrum describe the same material.',
              '请核对吸收边与 Eda，确认两个能量参数与吸收谱来自同一材料。',
            )}
          </small>
          <button className="link" onClick={onSpectrum}>
            {t('Analyze this spectrum', '查看吸收谱分析')}
            <ArrowUpRight size={14} />
          </button>
        </>
      ) : (
        <>
          <small>
            {t(
              'This is the solar input for the model. Add the material’s absorption spectrum to calculate efficiency.',
              '这是计算使用的太阳光谱。还需导入材料的吸收谱，才能估算效率。',
            )}
          </small>
          <Plot
            xLabel={t('Wavelength (nm)', '波长 (nm)')}
            yLabel={t('Irradiance (W m⁻² nm⁻¹)', '辐照度 (W m⁻² nm⁻¹)')}
            series={[{ label: 'AM1.5G', curve: am15g.map(([v, j]) => ({ v, j })) }]}
          />
          <div className="row">
            <small>ASTM G173-03 · 280–4000 nm · 1000.37 W/m²</small>
            <button className="link" onClick={onOptics}>
              {t('Prepare VASP optics', '设置 VASP 光学计算')}
              <ArrowUpRight size={14} />
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Efficiency({ active, gapSource, cache, children, onOptics, onSpectrum, showPlot }) {
  const { t, record } = usePP()
  const source = active ?? null
  const remembered = cache.get(source)?.slme
  const spectrum = active?.spectrum
  const filename = active?.name
  const [inputs, change] = useState(remembered?.inputs ?? defaultSlmeInputs)
  const [scan, setScan] = useState(remembered?.scan ?? false)
  const [estimate, setEstimate] = useState(remembered?.estimate ?? null)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const warning = validateSlmeInputs(inputs, spectrum, submitted)
  function remember(slme) {
    cache.set(source, { ...cache.get(source), slme })
  }
  function update(patch) {
    setScan(false)
    change({ ...inputs, ...patch })
    remember({ inputs: { ...inputs, ...patch } })
    setEstimate(null)
    setError('')
    setSubmitted(false)
  }
  function compute() {
    setSubmitted(true)
    if (validateSlmeInputs(inputs, spectrum, true)) return
    try {
      const params = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, Number(v)]))
      const result = slme(spectrum, params)
      const sweep = [25, 50, 100, 150, 200, 300, 400, 500, 650, 800, 1000, 1250, 1500, 1750, 2000].map(
        (thickness) => {
          const { pce, jsc, voc, ff } = slme(spectrum, { ...params, thickness })
          return [thickness, pce, jsc, voc, ff]
        },
      )
      const estimate = {
        ...result,
        sweep,
        columns: ['thickness_nm', 'SLME_percent', 'Jsc_mA_per_cm2', 'Voc_V', 'FF_percent'],
      }
      setEstimate(estimate)
      showPlot()
      remember({ inputs, estimate, scan })
      const { curve, ...values } = result
      record({
        kind: 'atom',
        title: filename + ' · SLME',
        model: 'Yu–Zunger · AM1.5G',
        parameters: { ...params, ...values },
        description: t('Ideal spectroscopic limit', '理想光谱效率上限') + ' · ' + values.pce.toFixed(2) + '%',
      })
    } catch (e) {
      setEstimate(null)
      setError(e.message)
    }
  }
  return (
    <>
      <section className="card flow slme-sidebar">
        {children}
        <form
          className="flow slme-parameters"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            compute()
          }}
        >
          <h3>{t('SLME parameters', 'SLME 参数')}</h3>
          <div className="formgrid atom-slme-grid">
            {[
              [
                'gap',
                <>
                  E<sub>g</sub> (eV)
                </>,
                'Eg (eV)',
                '1.50',
              ],
              [
                'allowed',
                <>
                  E<sub>da</sub> (eV)
                </>,
                'Eda (eV)',
                '1.55',
              ],
              ['thickness', t('Thickness (nm)', '厚度 (nm)'), t('Thickness (nm)', '厚度 (nm)')],
              ['temperature', t('Temperature (K)', '温度 (K)'), t('Temperature (K)', '温度 (K)')],
            ].map(([key, label, aria, example]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  type="number"
                  required
                  aria-label={aria}
                  name={key}
                  step="any"
                  min={key === 'temperature' ? 100 : 0}
                  max={key === 'temperature' ? 600 : key === 'thickness' ? 1e7 : 4.43}
                  placeholder={example ? t('e.g. ', '如 ') + example : ''}
                  value={inputs[key]}
                  aria-invalid={warning?.key === key}
                  onChange={(e) => update({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <small>
            {t(
              'Eg is the fundamental gap. Eda is the lowest dipole-allowed direct transition. A direct gap may be forbidden.',
              'Eg 为基本带隙，Eda 为最低电偶极允许直接跃迁能。最小直接跃迁可能受选择定则禁阻。',
            )}
          </small>
          {gapSource && (
            <button
              type="button"
              className="outline slme-use-gap"
              onClick={() =>
                update({
                  gap: String(+gapSource.bands.gap.toFixed(8)),
                  allowed: String(+gapSource.bands.directGap.toFixed(8)),
                })
              }
            >
              {t(
                'Use sampled gaps, assuming the minimum direct transition is allowed',
                '采用文件中的带隙，假定最小直接跃迁为偶极允许',
              )}{' '}
              · {gapSource.name}
            </button>
          )}
          {(warning || error) && (
            <small role="alert">{warning ? t(warning.en, warning.zh) : atomMessage(error, t)}</small>
          )}
          <button className="primary" type="submit">
            <Sun size={16} />
            {t('Estimate SLME', '估算 SLME')}
          </button>
        </form>
      </section>
      {!estimate ? (
        <SlmePreview active={active} onOptics={onOptics} onSpectrum={onSpectrum} />
      ) : (
        <section className="card atom-analysis flow slme-result">
          <div className="row">
            <h3>{t('SLME results', 'SLME 预测结果')}</h3>
            <button className="link" onClick={onSpectrum}>
              {t('View absorption', '查看吸收谱')} <ArrowUpRight size={14} />
            </button>
          </div>
          <small>
            {filename} · {inputs.thickness} nm · {inputs.temperature} K
          </small>
          <div className="stats">
            <span>
              <b>SLME {estimate.pce.toFixed(2)}%</b>
            </span>
            <span>
              V<sub>oc</sub> {estimate.voc.toFixed(3)} V
            </span>
            <span>
              J<sub>sc</sub> {estimate.jsc.toFixed(2)} mA/cm²
            </span>
            <span>FF {estimate.ff.toFixed(2)}%</span>
          </div>
          {estimate.limited && (
            <small role="alert">
              {t(
                'Spectrum ends below 4.43 eV. Missing ultraviolet absorption is treated as zero.',
                '光谱未覆盖至 4.43 eV，缺失的紫外吸收按零处理。',
              )}
            </small>
          )}
          <div className="atom-tabs">
            <button
              aria-pressed={!scan}
              onClick={() => {
                setScan(false)
                remember({ inputs, estimate, scan: false })
              }}
            >
              {t('Ideal J–V', '理想 J–V')}
            </button>
            <button
              aria-pressed={scan}
              onClick={() => {
                setScan(true)
                remember({ inputs, estimate, scan: true })
              }}
            >
              {t('Thickness dependence', '厚度依赖性')}
            </button>
          </div>
          {!scan ? (
            <Chart
              title={t('Current density', '电流密度')}
              xLabel="V (V)"
              yLabel="J (mA cm⁻²)"
              labels={['J']}
              rows={estimate.curve.map(({ v, j }) => [v, j])}
              mpp={estimate}
              header="V,J_mA_per_cm2"
              file="SLME-JV"
            />
          ) : (
            <Chart
              title={t('Thickness sweep', '厚度扫描')}
              xLabel={t('Thickness (nm)', '厚度 (nm)')}
              yLabel="SLME (%)"
              labels={['SLME']}
              rows={estimate.sweep}
              header={estimate.columns.join(',')}
              file="SLME-thickness"
            />
          )}
          <small>
            J₀ {estimate.j0.toExponential(3)} A/cm² · fᵣ {estimate.fr.toPrecision(4)} ·{' '}
            {estimate.power.toFixed(2)} W/m²
          </small>
          <button
            className="link"
            onClick={() =>
              save(
                'SLME.json',
                JSON.stringify(
                  {
                    filename,
                    inputs,
                    model: 'Yu–Zunger, AM1.5G ASTM G173-03, double pass, alpha zero below Eda',
                    ...estimate,
                  },
                  null,
                  2,
                ),
                'application/json',
              )
            }
          >
            <Download size={15} />
            {t('Save parameters & results', '保存参数和结果')} · JSON
          </button>
        </section>
      )}
      <SlmeMethod />
    </>
  )
}

function sections(r, t) {
  return [
    r.potential && ['forces', t('Forces', '原子受力')],
    r.spectrum && ['absorption', t('Absorption', '吸收谱')],
    r.dielectric && ['dielectric', t('Dielectric', '介电函数')],
    (r.bands || r.dispersion) && ['bands', t('Bands', '能带')],
    r.phonons && ['phonons', t('Phonons', '声子谱')],
    r.dos && ['dos', t('DOS', '态密度')],
    r.energies?.length > 1 && ['energy', t('Ionic steps', '离子步')],
  ].filter(Boolean)
}

// A Γ-only calculation can report a gap but has no path to plot.
function firstPlot(r, t) {
  const points = r.dispersion?.rows.length ?? r.bands?.nkpoints
  return sections(r, t).find(([id]) => id !== 'bands' || points > 1)?.[0]
}

function Analysis({ result: r, cache, onSlme, onStructure }) {
  const { t } = usePP()
  const fermi = r.dos?.fermi ?? r.fermi
  const energy = r.energies?.at(-1)
  const twoSpin = r.dos?.rows[0].length === 3
  const options = sections(r, t)
  if (!options.length) options.push(['summary', t('Summary', '计算摘要')])
  const [view, setView] = useState(() => cache.get(r)?.view || firstPlot(r, t) || options[0][0])
  const metrics = [
    r.potential?.formula && [t('Formula', '化学式'), r.potential.formula],
    r.potential && [t('Total energy', '总能量'), r.potential.energy.toFixed(6) + ' eV'],
    r.potential && [
      t('Energy per atom', '平均原子能量'),
      (r.potential.energy / r.potential.rows.length).toFixed(6) + ' eV',
    ],
    r.potential && [t('Maximum force', '最大受力'), +r.potential.max.toPrecision(5) + ' eV/Å'],
    energy != null && [t('Final F', '末步自由能'), energy.toFixed(6) + ' eV'],
    fermi != null && [t('Fermi energy', '费米能'), fermi.toFixed(4) + ' eV'],
    r.bands && [
      t('Sampled gap', '采样带隙'),
      r.bands.gap.toFixed(4) + ' eV · ' + (r.bands.direct ? t('Direct', '直接') : t('Indirect', '间接')),
    ],
    r.nbands && ['NBANDS', r.nbands],
    r.structure && [t('Final structure', '最终结构'), r.structure.formula],
    r.spectrum && [
      t('Spectrum', '光谱'),
      [r.spectrum[0][0], r.spectrum.at(-1)[0]].map((x) => +x.toFixed(3)).join('–') + ' eV',
    ],
    (r.bands || r.dispersion) &&
      !r.spectrum && [t('k points', 'k 点'), r.dispersion?.rows.length ?? r.bands.nkpoints],
    r.dispersion &&
      !r.spectrum && [t('Bands', '能带数'), (r.dispersion.rows[0].length - 1) / (r.dispersion.spin || 1)],
    r.phonons && [t('q points', 'q 点数'), r.phonons.rows.length],
    r.phonons && [t('Branches', '声子分支'), r.phonons.rows[0].length - 1],
    r.phonons && [
      t('Minimum', '最低频率'),
      +r.phonons.rows.reduce((min, row) => Math.min(min, ...row.slice(1)), Infinity).toFixed(5) + ' THz',
    ],
    r.dos && !r.spectrum && [t('DOS points', '态密度点数'), r.dos.rows.length],
    r.energies?.length > 1 && [t('Ionic steps', '离子步数'), r.energies.length],
  ].filter(Boolean)
  return (
    <section className="card flow atom-analysis">
      <div className="row atom-plot-header">
        <h3>{t('Result plots', '图谱显示区')}</h3>
        <b title={r.name}>{r.name}</b>
        {r.format !== r.name && <span className="badge">{r.format}</span>}
      </div>
      <dl className="atom-metrics">
        {metrics.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {r.structure && (
        <button
          className="link"
          onClick={() =>
            onStructure(new File([r.structure.poscar], 'vasprun-finalpos.vasp', { type: 'text/plain' }))
          }
        >
          <Box size={16} />
          {t('View final structure', '查看最终晶体结构')}
          <ArrowUpRight size={14} />
        </button>
      )}
      {r.finished === false && (
        <small role="alert">
          {t(
            'Missing OUTCAR timing section. Check for an interrupted run.',
            '未发现 OUTCAR 结尾计时信息，计算可能中断。',
          )}
        </small>
      )}
      {r.warnings?.map((w) => (
        <small key={w} role="alert">
          {r.dispersion &&
          !r.bands &&
          /ISPIN=1|spin-degenerate|No positive sampled gap|even electron count|Partial or inconsistent/.test(
            w,
          )
            ? t(
                'Bands plotted without an automatic gap. Check spin channels, occupations and band overlap.',
                '已绘制能带。请核对自旋、占据数与能带重叠，本文件未自动判定带隙。',
              )
            : atomMessage(w, t)}
        </small>
      ))}
      {options.length > 1 && (
        <div className="atom-tabs">
          {options.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                cache.set(r, { ...cache.get(r), view: id })
                setView(id)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {view === 'forces' && (
        <>
          <Chart
            title={t('Atomic forces in POSCAR order', '按 POSCAR 顺序显示原子受力')}
            rows={r.potential.rows}
            header="atom,Fx_eV_A,Fy_eV_A,Fz_eV_A,F_eV_A"
            file={r.format.toLowerCase() + '-forces'}
          >
            <ForcePlot potential={r.potential} />
          </Chart>
          <small>
            {t(
              'Compare energies only for compatible models and reference states. CSV includes Cartesian components.',
              '请在模型和参考态一致时比较能量。CSV 包含力的三个笛卡尔分量。',
            )}
          </small>
          <PotentialReferences
            engine={r.potential.browserTask ? 'nep89' : r.format.toLowerCase()}
            hash={r.potential.hash}
            task={r.potential.browserTask}
          />
          {r.potential.hash && (
            <small>
              {t('Model SHA-256', '模型 SHA-256')} · {r.potential.hash}
            </small>
          )}
        </>
      )}
      {view === 'energy' && (
        <Chart
          title={t('Free energy relative to last step', '相对末步自由能')}
          xLabel={t('Ionic step', '离子步')}
          yLabel="F − F(final) (eV)"
          labels={['ΔF']}
          rows={r.energies.map((e, i) => [i + 1, e - energy])}
          csvRows={r.energies.map((e, i) => [i + 1, e])}
          header="step,F_eV"
          file="ionic-energies"
        />
      )}
      {view === 'bands' && <Bands result={r} />}
      {view === 'phonons' && <Dispersion result={r} phonon />}
      {view === 'absorption' && (
        <>
          <Chart
            title={t('Absorption coefficient', '吸收系数')}
            xLabel="E (eV)"
            yLabel="α (10⁵ cm⁻¹)"
            labels={['α']}
            rows={r.spectrum.map(([e, a]) => [e, a / 1e5])}
            csvRows={r.spectrum}
            header="energy_eV,alpha_cm^-1"
            file="absorption"
          />
          <small>
            {r.spectrum.length} {t('spectral points', '个光谱点')}
            {r.dielectric &&
              t(
                ' · Isotropic approximation, ε = (εxx + εyy + εzz) / 3.',
                ' · 各向同性近似，ε = (εxx + εyy + εzz) / 3。',
              )}
          </small>
        </>
      )}
      {view === 'dielectric' && (
        <Chart
          title={t('Dielectric function', '介电函数')}
          xLabel="E (eV)"
          yLabel="ε"
          labels={['Re ε', 'Im ε']}
          rows={r.dielectric}
          header="energy_eV,epsilon_real,epsilon_imag"
          file="dielectric"
        />
      )}
      {view === 'summary' && !r.structure && (
        <small>
          {t(
            'The file contains a single result. A trend plot needs at least two steps.',
            '文件只有单点结果。绘制变化趋势至少需要两个计算步。',
          )}
        </small>
      )}
      {view === 'absorption' && (
        <button className="outline" onClick={onSlme}>
          {t('Use this spectrum for SLME', '用此吸收谱预测 SLME')} <ArrowUpRight size={15} />
        </button>
      )}
      {view === 'dos' && (
        <Chart
          title={t('Total density of states', '总态密度')}
          xLabel={r.dos.relative === false ? 'E (eV)' : 'E − EF (eV)'}
          yLabel={t('states / eV / cell', '态数 / eV / 晶胞')}
          labels={twoSpin ? ['↑', '↓'] : ['DOS']}
          rows={r.dos.rows}
          header={
            (r.dos.relative === false ? 'energy_eV,' : 'E_minus_EF_eV,') +
            (twoSpin ? 'up_states_eV,down_states_eV' : 'DOS_states_eV')
          }
          file="DOS"
        />
      )}
    </section>
  )
}

function fileSize(n) {
  if (n < 1000) return n + ' B'
  if (n < 1e6) return +(n / 1e3).toFixed(1) + ' KB'
  return +(n / 1e6).toFixed(2) + ' MB'
}
// The schematics are normalized, non-exportable and independent of result state.
function PlotPreview({ types }) {
  const { t } = usePP()
  const [kind, show] = useState('bands')
  const [_, label, format, columns] = types.find(([id]) => kind === id)
  const gauss = (x, c, w) => Math.exp(-(((x - c) / w) ** 2))
  const samples = {
    bands: [
      (x) => 0.12 + 0.07 * Math.cos(x * Math.PI * 4),
      (x) => 0.21 + 0.07 * Math.cos(x * Math.PI * 5 + 0.9),
      (x) => 0.38 - 0.09 * Math.sin(x * Math.PI * 2) ** 2,
      (x) => 0.59 + 0.15 * Math.sin(x * Math.PI * 2) ** 2,
      (x) => 0.76 + 0.085 * Math.cos(x * Math.PI * 5 - 0.25),
      (x) => 0.85 + 0.09 * Math.cos(x * Math.PI * 4),
    ],
    dos: [
      (x) =>
        0.61 * gauss(x, 0.13, 0.048) +
        0.26 * gauss(x, 0.2, 0.026) +
        0.9 * gauss(x, 0.27, 0.038) +
        0.47 * gauss(x, 0.32, 0.048) +
        0.2 * gauss(x, 0.39, 0.033) +
        0.48 * gauss(x, 0.68, 0.06) +
        0.85 * gauss(x, 0.79, 0.035) +
        0.34 * gauss(x, 0.86, 0.055),
    ],
    phonons: [
      ...[0.24, 0.31, 0.44].map(
        (n, i) => (x) =>
          0.015 + n * Math.abs(Math.sin(x * Math.PI)) * (1 + 0.06 * Math.cos(6 * x * Math.PI + i)),
      ),
      (x) => 0.58 - 0.06 * Math.cos(x * Math.PI * 4),
      (x) => 0.76 + 0.1 * Math.cos(x * Math.PI * 3.5),
      (x) => 0.87 - 0.08 * Math.cos(x * Math.PI * 4),
    ],
    absorption: [
      (x) =>
        x < 0.23
          ? 0
          : Math.sqrt(x - 0.23) * (0.89 - 0.08 * Math.cos(x * 12 * Math.PI)) + 0.14 * gauss(x, 0.51, 0.06),
    ],
  }
  const labels = {
    bands: [t('k path', 'k 路径'), t('Energy', '能量')],
    dos: [t('Energy', '能量'), t('Density of states', '态密度')],
    phonons: [t('q path', 'q 路径'), t('Frequency', '频率')],
    absorption: [t('Photon energy', '光子能量'), t('Absorption coefficient', '吸收系数')],
  }[kind]
  return (
    <section className="card flow atom-analysis atom-example">
      <div className="row">
        <h3>{t('Result plots', '图谱显示区')}</h3>
        <span className="badge">{t('Illustration · No file loaded', '示意图 · 尚未导入数据')}</span>
      </div>
      <div className="atom-tabs" aria-label={t('Preview examples', '预览示例')}>
        {types.map(([id, name]) => (
          <button key={id} aria-pressed={kind === id} onClick={() => show(id)}>
            {name}
          </button>
        ))}
      </div>
      <svg viewBox="0 0 600 260" role="img" aria-label={label + t(' · schematic', '示意图')}>
        <path
          d="M54 20H575M54 70H575M54 120H575M54 170H575M184 20V220M314 20V220M444 20V220M575 20V220"
          fill="none"
          stroke="var(--line)"
          strokeDasharray="4 4"
        />
        <path d="M54 20V220H575" stroke="var(--dim)" fill="none" />
        {samples[kind].map((fn, i) => {
          const path = Array.from(
            { length: 241 },
            (_, j) =>
              (j ? 'L' : 'M') +
              (54 + (521 * j) / 240).toFixed(1) +
              ' ' +
              (220 - 200 * fn(j / 240)).toFixed(1),
          ).join('')
          return (
            <g key={i}>
              {samples[kind].length === 1 && <path d={path + 'V220H54Z'} fill="var(--green)" opacity=".09" />}
              <path
                d={path}
                fill="none"
                stroke={i >= 3 ? 'var(--spectrum-blue)' : 'var(--green)'}
                strokeWidth="2.4"
              />
            </g>
          )
        })}
        <g textAnchor="middle" fill="var(--dim)" fontSize="15">
          <text x="315" y="248">
            {labels[0]}
          </text>
          <text transform="translate(28 119) rotate(-90)">{labels[1]}</text>
        </g>
      </svg>
      <small>
        {t(
          'Preview only. Import a file to replace this illustration with your result.',
          '当前为图谱示例。导入计算文件后，这里会自动显示对应数据。',
        )}
      </small>
      <div className="atom-preview-formats">
        <b>{format}</b>
        <small>
          {t('Table columns', '表格列顺序')} · {columns}
        </small>
      </div>
    </section>
  )
}

export default function AtomResults({
  jobViewer,
  mode = 'results',
  onSlme,
  onResults,
  onOptics,
  onStructure,
}) {
  const { t, record } = usePP()
  const slmeMode = mode === 'slme'
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState([])
  const [errors, setErrors] = useState([])
  const [selected, select] = useState(null)
  const [cache] = useState(() => new Map())
  const [dragging, setDragging] = useState(false)
  const [choice, choose] = useState('auto')
  const id = useRef(0)
  const types = [
    [
      'bands',
      t('Electronic bands', '电子能带'),
      'EIGENVAL · vasprun.xml · *.gnu',
      t('k path, E₁, E₂, … (eV)', 'k 路径，E₁，E₂，… (eV)'),
    ],
    [
      'dos',
      t('Density of states', '态密度'),
      'DOSCAR · vasprun.xml · *.dos',
      t('E (eV), DOS (states/eV)', 'E (eV)，DOS (态数/eV)'),
    ],
    [
      'phonons',
      t('Phonon dispersion', '声子谱'),
      'Phonopy · band.yaml',
      t('q path, ν₁, ν₂, … (THz)', 'q 路径，ν₁，ν₂，… (THz)'),
    ],
    [
      'absorption',
      t('Optical absorption', '光学吸收'),
      'LOPTICS · OUTCAR · vasprun.xml',
      t('E (eV), α (cm⁻¹)', 'E (eV)，α (cm⁻¹)'),
    ],
  ]
  const panel = useRef(null)
  function showPlot() {
    requestAnimationFrame(() => {
      const plot = panel.current?.querySelector('.atom-analysis')
      if (plot && panel.current.clientWidth <= 745) plot.scrollIntoView({ block: 'start' })
    })
  }
  const kind = slmeMode ? 'absorption' : choice
  const active = slmeMode && !selected?.spectrum ? results.find((r) => r.spectrum) : selected
  React.useImperativeHandle(jobViewer, () => (file) => {
    if (busy) throw Error(t('Wait for the current import.', '请等待当前文件导入完成。'))
    open([file], 'auto')
    return true
  })
  async function open(list, kind = slmeMode ? 'absorption' : choice) {
    const files = Array.from(list)
    if (!files.length || busy) return
    setErrors([])
    const isStructure = (f) =>
      !potentialFile.test(f.name) &&
      /^(?:POSCAR|CONTCAR)|\.(?:cif|xyz|extxyz|xsf|in|qe|pwi|json|vasp|poscar|contcar)$/i.test(f.name)
    if (files.length === 1 && isStructure(files[0])) return onStructure(files[0])
    setBusy(true)
    const read = [],
      failed = []
    try {
      if (
        files.length + results.length > 10 ||
        [...results, ...files].reduce((s, f) => s + f.size, 0) > 160e6
      )
        throw Error(
          t(
            'Keep up to 10 files and 160 MB. Remove earlier files to free space.',
            '最多保留 10 个文件、160 MB。可先移除已读文件。',
          ),
        )
      for (const file of files) {
        try {
          if (isStructure(file)) throw Error(t('Open this structure separately.', '请单独打开结构文件。'))
          if (file.size > (/eigenval/i.test(file.name) ? 40e6 : 80e6))
            throw Error(t('File too large.', '文件过大。'))
          const row = potentialFile.test(file.name)
            ? parsePotential(file.name, await file.text())
            : parseCalculation(file.name, await file.text(), kind)
          read.push({ ...row, name: file.name, size: file.size, id: ++id.current })
        } catch (e) {
          failed.push(file.name + ' · ' + (e.zh ? t(e.message, e.zh) : atomMessage(e.message, t)))
        }
      }
      if (!read.length) return
      adoptSlmeDraft(cache, read)
      if (slmeMode && !read.some((r) => r.spectrum))
        failed.push(
          t(
            'These files are available in Visualization. No absorption spectrum was found for SLME.',
            '已将文件载入结果可视化。此次未找到可用于 SLME 的吸收谱。',
          ),
        )
      const preferred = read.find((r) => sections(r, t).some(([id]) => kind === id))
      if (preferred) cache.set(preferred, { ...cache.get(preferred), view: kind })
      select(
        slmeMode
          ? read.find((r) => r.spectrum) || active || read[0]
          : preferred || read.find((r) => firstPlot(r, t)) || read[0],
      )
      if (!slmeMode && !failed.length) showPlot()
      setResults([...results, ...read])
      if (!slmeMode && !failed.length) choose('auto')
      record({
        kind: 'atom',
        model: [...new Set(read.map((r) => r.format))].join(' · '),
        title: read.map((r) => r.name).join(' · '),
        parameters: {
          files: read.map((r) => ({
            name: r.name,
            gap_eV: r.bands?.gap,
            direct_gap_eV: r.bands?.directGap,
            final_F_eV: r.energies?.at(-1),
            energy_eV: r.potential?.energy,
            engine: r.potential ? (r.potential.browserTask ? 'nep89' : r.format.toLowerCase()) : undefined,
            model_sha256: r.potential?.hash || undefined,
            task: r.potential?.browserTask,
            max_force_eV_A: r.potential?.max,
            E_F_eV: r.dos?.fermi ?? r.fermi,
            optical_points: r.spectrum?.length,
            q_points: r.phonons?.rows.length,
            k_points: r.dispersion?.rows.length,
          })),
        },
        description: t(
          'Local output analysis. Confirm convergence and run settings.',
          '本地输出分析。请核对收敛性与计算设置。',
        ),
      })
    } catch (e) {
      failed.push(atomMessage(e.message, t))
    } finally {
      setErrors(failed)
      setBusy(false)
    }
  }
  function remove(r) {
    const next = results.filter((item) => item !== r)
    cache.delete(r)
    setResults(next)
    if (r === selected) select(next[0] ?? null)
    setErrors([])
  }
  const gaps = results.filter((r) => r.bands)
  const spectra = results.filter((r) => r.spectrum)
  const upload = (
    <>
      <div className="row">
        <h3>{slmeMode ? t('Optical data', '光学数据') : t('Import results', '导入计算结果')}</h3>
        {results.length > 0 && !slmeMode && (
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              cache.clear()
              select(null)
              setResults([])
              setErrors([])
            }}
          >
            {t('Clear', '清空')}
          </button>
        )}
      </div>
      {!slmeMode && (
        <label>
          {t('Data type for tables', '表格数据类型')}
          <select disabled={busy} value={kind} onChange={(e) => choose(e.target.value)}>
            <option value="auto">{t('Auto-detect', '自动识别')}</option>
            {types.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {slmeMode ? (
        <small>
          {t(
            'Use vasprun.xml or OUTCAR with LOPTICS, or a table of E (eV) and α (cm⁻¹).',
            '导入含 LOPTICS 的 vasprun.xml、OUTCAR，或 E (eV) 与 α (cm⁻¹) 两列表格。',
          )}
        </small>
      ) : (
        kind !== 'auto' && (
          <small>
            {t('Columns', '列顺序')} · {types.find(([id]) => id === kind)[3]}
          </small>
        )
      )}
      <button
        className={'atom-drop' + (dragging ? ' dragging' : '')}
        disabled={busy}
        onClick={() => input.current.click()}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          open(e.dataTransfer.files)
        }}
      >
        <Upload size={24} />
        <b>
          {busy
            ? t('Reading…', '读取中…')
            : slmeMode
              ? t('Import absorption spectrum', '导入吸收谱')
              : t('Drop files or click to browse', '拖入文件或点击选择')}
        </b>
        <small>
          {results.length
            ? results.length + ' / 10 · ' + fileSize(results.reduce((s, r) => s + r.size, 0)) + ' / 160 MB'
            : t('Up to 10 files · 160 MB total', '最多 10 个文件 · 共 160 MB')}
        </small>
      </button>
      <input
        hidden
        type="file"
        multiple
        aria-label={t('Calculation files', '计算结果文件')}
        ref={input}
        onChange={(e) => {
          open(e.target.files)
          e.target.value = ''
        }}
      />
      {errors.map((err, i) => (
        <small key={i} role="alert">
          {err}
        </small>
      ))}
      {slmeMode ? (
        <>
          {spectra.length > 0 && (
            <div className="slme-select">
              <select
                aria-label={t('Active spectrum', '当前吸收谱')}
                value={active.id}
                disabled={busy}
                onChange={(e) => select(spectra.find((r) => r.id === Number(e.target.value)))}
              >
                {spectra.map((r, i) => (
                  <option key={r.id} value={r.id}>
                    {i + 1} · {r.name}
                  </option>
                ))}
              </select>
              <button
                className="icon"
                disabled={busy}
                aria-label={t('Remove ', '移除 ') + active.name}
                onClick={() => remove(active)}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {results.length > spectra.length && (
            <button className="link" onClick={onResults}>
              {t('Other result files', '其他结果文件')} · {results.length - spectra.length}
              <ArrowUpRight size={14} />
            </button>
          )}
        </>
      ) : results.length > 0 ? (
        <>
          <small>
            {t(
              'Choose a file below to switch plots. New imports are added to the list.',
              '选择文件切换图谱，继续导入会追加到列表。',
            )}
          </small>
          <div className="atom-files">
            {results.map((r) => (
              <div className="atom-file-line" key={r.id}>
                <button
                  disabled={busy}
                  aria-label={r.name}
                  aria-pressed={r === active}
                  onClick={() => {
                    select(r)
                    showPlot()
                  }}
                >
                  <FileText size={17} />
                  <span>
                    <b>{r.name}</b>
                    <small>
                      {fileSize(r.size)} ·{' '}
                      {sections(r, t)
                        .map(([, name]) => name)
                        .join(' · ') || t('Summary', '摘要')}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </button>
                <button
                  className="icon"
                  disabled={busy}
                  aria-label={t('Remove ', '移除 ') + r.name}
                  onClick={() => remove(r)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <small>
          {t(
            'Select multiple files to switch between results. For unlabelled tables, choose a type first.',
            '可一次导入多个文件，再逐个切换查看。无表头的数据请先指定类型。',
          )}
          <br />
          VASP · Quantum ESPRESSO · Phonopy · NEP · MACE
        </small>
      )}
      {!slmeMode && (
        <>
          <small className="atom-local">
            <ShieldCheck size={15} />
            {t('Files are parsed in your browser', '文件仅在浏览器中解析')}
          </small>
          <details className="atom-info">
            <summary>{t('Supported files and units', '支持的文件与单位')}</summary>
            {types.map(([id, label, format, columns]) => (
              <small key={id}>
                <b>{label}</b> · {format}
                <br />
                {columns}
              </small>
            ))}
            <small>{t('ML potentials', '机器学习势')} · nep.json / mace.json (eV, eV/Å)</small>
            <small>{t('Ionic energies', '离子步能量')} · OSZICAR / OUTCAR / vasprun.xml</small>
            <small>
              {t(
                'Use uncompressed text. EIGENVAL ≤ 40 MB, others ≤ 80 MB each. Tables may be comma-, tab- or space-separated.',
                '仅支持未压缩文本。EIGENVAL ≤ 40 MB，其他文件各 ≤ 80 MB。表格可用逗号、制表符或空格分隔。',
              )}
            </small>
          </details>
          <button className="link" onClick={() => onStructure()}>
            <Box size={16} />
            {t('Open a crystal structure', '打开晶体结构')}
            <ArrowUpRight size={14} />
          </button>
        </>
      )}
    </>
  )
  return (
    <div className={'split atom-results' + (slmeMode ? ' slme-workspace' : '')} ref={panel}>
      {slmeMode ? (
        <Efficiency
          key={active?.id ?? 'draft'}
          active={active}
          gapSource={active?.bands ? active : gaps.length === 1 ? gaps[0] : null}
          cache={cache}
          onOptics={onOptics}
          showPlot={showPlot}
          onSpectrum={() => {
            if (active) {
              select(active)
              cache.set(active, { ...cache.get(active), view: 'absorption' })
            }
            onResults()
            showPlot()
          }}
        >
          {upload}
        </Efficiency>
      ) : (
        <>
          <section className="card flow atom-import-results">{upload}</section>
          {active ? (
            <Analysis
              key={active.id}
              result={active}
              cache={cache}
              onSlme={onSlme}
              onStructure={onStructure}
            />
          ) : (
            <PlotPreview types={types} />
          )}
        </>
      )}
    </div>
  )
}
