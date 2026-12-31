import { atomMessage } from './atomMessages.js'
import React, { useState, useRef } from 'react'
import {
  ArrowUpRight,
  Upload,
  Download,
  Sun,
  CheckCircle2,
  CircleDashed,
  FileText,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react'
import { Plot } from './visuals.jsx'
import { usePP, save } from './util.js'
import { parseVaspOutput, slme } from './atomResults.js'
import { spectrumNotice } from './am15g.js'

function Chart({ title, xLabel, yLabel, labels, rows, header, file, mpp, csvRows = rows }) {
  const { t } = usePP()
  const ref = useRef(null)
  const [all, showAll] = useState(false)
  const visible = ['absorption', 'dielectric', 'DOS'].includes(file)
    ? rows.filter(([v]) => Math.abs(v) <= 5)
    : rows
  const zoom = visible.length >= 3 && visible.length < rows.length
  const shown = zoom && !all ? visible : rows
  const step = Math.max(1, Math.ceil(shown.length / 4000))
  const reduced = step === 1 ? shown : shown.filter((_, i) => i % step === 0 || i === shown.length - 1)
  const series = labels.map((label, i) => ({
    label,
    curve: reduced.map((row) => ({ v: row[0], j: row[i + 1] })),
  }))
  function svg() {
    const clone = ref.current.querySelector('svg.chart').cloneNode(true)
    clone.setAttribute('width', '1180')
    clone.setAttribute('height', '600')
    clone.setAttribute('viewBox', '0 0 590 300')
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
    save(file + '.svg', new XMLSerializer().serializeToString(clone), 'image/svg+xml')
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
          <button className="link" onClick={svg}>
            <Download size={14} /> SVG
          </button>
          <button
            className="link"
            onClick={() =>
              save(
                file + '.csv',
                header + '\n' + csvRows.map((row) => row.join(',')).join('\n'),
                'text/csv;charset=utf-8',
              )
            }
          >
            <Download size={14} /> CSV
          </button>
        </div>
      </div>
      <Plot series={series} xLabel={xLabel} yLabel={yLabel} mpp={mpp} />
      {step > 1 && (
        <small>{t('Chart subsampled. CSV includes all rows.', '图表已抽样，CSV 含全部数据。')}</small>
      )}
    </div>
  )
}

function Bands({ bands: b }) {
  const { t, sendGap } = usePP()
  const labels = Array.from({ length: b.bandRows[0].energies.length }, (_, i) => 'n = ' + (b.startBand + i))
  const rows = b.bandRows.map(({ energies }, i) => [i + 1, ...energies.map((e) => e - b.vbm)])
  const valid = b.gap >= 1 && b.gap <= 2.3
  return (
    <section className="flow">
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
      {b.nkpoints > 1 && (
        <Chart
          title={t('Bands near the gap', '带隙附近能带')}
          xLabel={t('k-point index', 'k 点序号')}
          yLabel="E − VBM (eV)"
          labels={labels}
          rows={rows}
          file="band-edges"
          csvRows={rows.map(([k, ...energies], i) => [k, ...b.bandRows[i].coord, ...energies])}
          header={
            'k_index,kx,ky,kz,' + labels.map((_, i) => 'E' + (b.startBand + i) + '_minus_VBM_eV').join(',')
          }
        />
      )}
      <small className="muted">
        {t(
          'Static spin-degenerate states in file order. Check the k path and optical selection rules.',
          '仅静态自旋简并态。横轴沿文件顺序，网格采样不等于高对称路径。直接跃迁可能是偶极禁阻的。',
        )}
      </small>
      <small>
        {valid
          ? t('Transfer the Kohn–Sham gap as an uncalibrated input.', '可将 Kohn–Sham 带隙作为待校准输入。')
          : t('Outside Device range (1–2.3 eV).', '超出器件仿真范围（1–2.3 eV）。')}
      </small>
      <button className="outline" disabled={!valid} onClick={() => sendGap(b.gap)}>
        {t('Use gap in Device', '将带隙传给器件仿真')}
        <ArrowUpRight size={15} />
      </button>
    </section>
  )
}

function Efficiency({ spectrum, filename, gapSource, remembered, remember }) {
  const { t, record } = usePP()
  const [inputs, change] = useState(
    remembered?.inputs ?? { gap: '', allowed: '', temperature: '300', thickness: '500' },
  )
  const [scan, setScan] = useState(remembered?.scan ?? false)
  const [editing, setEditing] = useState(!remembered?.estimate)
  const [estimate, setEstimate] = useState(remembered?.estimate ?? null)
  const [error, setError] = useState('')
  function update(patch) {
    setScan(false)
    change({ ...inputs, ...patch })
    remember({ inputs: { ...inputs, ...patch } })
    setEstimate(null)
    setError('')
  }
  function compute() {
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
      setEditing(false)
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
      setError(atomMessage(e.message, t))
    }
  }
  return (
    <section className="flow">
      {estimate && !editing ? (
        <div className="row">
          <small>
            E<sub>g</sub> {inputs.gap} eV · E<sub>da</sub> {inputs.allowed} eV · {inputs.thickness} nm ·{' '}
            {inputs.temperature} K
          </small>
          <button className="link" onClick={() => setEditing(true)}>
            {t('Edit parameters', '编辑参数')}
          </button>
        </div>
      ) : (
        <>
          <h3>{t('SLME · spectroscopic efficiency limit', 'SLME · 光谱效率上限')}</h3>
          <small className="muted">
            {t(
              'Enter the fundamental gap and the lowest dipole-allowed direct transition for this absorber.',
              '填入同一材料的基本带隙 Eg 和最低偶极允许直接跃迁能 Eda。请先核对光学选择定则和带隙修正。',
            )}
          </small>
          {gapSource && (
            <button
              className="outline"
              onClick={() =>
                update({
                  gap: String(+gapSource.bands.gap.toFixed(8)),
                  allowed: String(+gapSource.bands.directGap.toFixed(8)),
                })
              }
            >
              {t('Assume direct gap is allowed', '采用文件中的带隙，假定最小直接跃迁为偶极允许')} ·{' '}
              {gapSource.name}
            </button>
          )}
          <div className="formgrid atom-slme-grid">
            {Object.entries({
              gap: (
                <>
                  E<sub>g</sub> (eV)
                </>
              ),
              allowed: (
                <>
                  E<sub>da</sub> (eV)
                </>
              ),
              thickness: t('Thickness (nm)', '厚度 (nm)'),
              temperature: t('Temperature (K)', '温度 (K)'),
            }).map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={inputs[key]}
                  onChange={(e) => update({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <button className="primary" onClick={compute}>
            {t('Estimate SLME', '估算 SLME')}
          </button>
          {error && <small role="alert">{error}</small>}
        </>
      )}
      {estimate && (
        <>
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
        </>
      )}
      <small className="muted">
        {t(
          'AM1.5G, perfect rear reflector, unit collection, α = 0 below Eda. Screening limit only. Broadening and gap errors strongly affect the result.',
          '采用 AM1.5G、理想背反射和完全收集。Eda 以下吸收系数置零。仅供材料筛选，展宽和带隙误差会显著影响结果。',
        )}{' '}
        <a href="https://doi.org/10.1103/PhysRevLett.108.068701" target="_blank" rel="noreferrer">
          Yu &amp; Zunger (2012)
        </a>
      </small>
      <details className="atom-info">
        <summary>AM1.5G · ASTM G173-03</summary>
        <pre>{spectrumNotice}</pre>
      </details>
    </section>
  )
}

function sections(r, t) {
  return [
    r.spectrum && ['absorption', t('Absorption', '吸收谱')],
    r.dielectric && ['dielectric', t('Dielectric', '介电函数')],
    r.bands && ['bands', t('Bands', '能带')],
    r.dos && ['dos', t('DOS', '态密度')],
    r.energies?.length > 1 && ['energy', t('Ionic steps', '离子步')],
    r.spectrum && ['slme', 'SLME'],
  ].filter(Boolean)
}

function SlmeGuide({ onOptics, withGap, spectra, showSpectrum }) {
  const { t } = usePP()
  const files = spectra?.length > 0
  return (
    <section className="atom-guide flow">
      <div className="inline">
        <Sun size={21} />
        <h3>{t('SLME · spectroscopic efficiency limit', 'SLME · 光谱效率上限')}</h3>
      </div>
      <p>
        {files
          ? t('Choose an optical calculation from this batch.', '请选择本批次中包含光学数据的文件。')
          : t(
              'To predict the efficiency limit and its thickness dependence, provide optical data and two transition energies.',
              '估算材料的效率上限与厚度依赖性，需要光学响应和两项跃迁能量。',
            )}
      </p>
      <div className="atom-check">
        {files ? <CheckCircle2 /> : <CircleDashed />}
        <div>
          <b>{t('Optical response', '光学响应')}</b>
          {files ? (
            spectra.map((row, i) => (
              <button key={i} className="link" onClick={() => showSpectrum(row)}>
                {row.name}
                <ArrowUpRight size={15} />
              </button>
            ))
          ) : (
            <small>
              {t(
                'Upload vasprun.xml or OUTCAR with the frequency-dependent dielectric tensor (LOPTICS = .TRUE.).',
                '上传含频率相关介电张量的 vasprun.xml 或 OUTCAR。计算时需开启 LOPTICS = .TRUE.。',
              )}
            </small>
          )}
        </div>
      </div>
      <div className="atom-check">
        {withGap ? <CheckCircle2 /> : <CircleDashed />}
        <div>
          <b>{t('Fundamental gap and allowed transition', '基本带隙与允许跃迁能')}</b>
          <small>
            {withGap
              ? t(
                  'A sampled gap was found. Check whether the lowest direct transition is dipole allowed.',
                  '已读取采样带隙。请核实最低直接跃迁是否为偶极允许。',
                )
              : t(
                  'Enter Eg and Eda after loading the optical data. A matching EIGENVAL or vasprun.xml can supply sampled gaps.',
                  '读取光学数据后填写 Eg 和 Eda。可同时上传同一材料的 EIGENVAL 或 vasprun.xml 辅助取值。',
                )}
          </small>
        </div>
      </div>
      {!files && (
        <button className="outline" onClick={onOptics}>
          {t('Prepare optical inputs', '设置 VASP 光学计算')}
          <ArrowUpRight size={15} />
        </button>
      )}
    </section>
  )
}
function Analysis({ result: r, gapSource, cache, guide }) {
  const { t } = usePP()
  const fermi = r.dos?.fermi ?? r.fermi
  const energy = r.energies?.at(-1)
  const twoSpin = r.dos?.rows[0].length === 3
  const options = sections(r, t)
  if (!options.length) options.push(['summary', t('Summary', '计算摘要')])
  if (!r.spectrum) options.push(['slme', 'SLME'])
  const [view, setView] = useState(cache.get(r)?.view || options[0]?.[0])
  const metrics = [
    energy != null && [t('Final F', '末步自由能'), energy.toFixed(6) + ' eV'],
    fermi != null && [t('Fermi energy', '费米能'), fermi.toFixed(4) + ' eV'],
    r.bands && [
      t('Sampled gap', '采样带隙'),
      r.bands.gap.toFixed(4) + ' eV · ' + (r.bands.direct ? t('Direct', '直接') : t('Indirect', '间接')),
    ],
    r.nbands && ['NBANDS', r.nbands],
    r.spectrum && [
      t('Spectrum', '光谱'),
      [r.spectrum[0][0], r.spectrum.at(-1)[0]].map((x) => +x.toFixed(3)).join('–') + ' eV',
    ],
    r.bands && !r.spectrum && [t('k points', 'k 点'), r.bands.nkpoints],
    r.dos && !r.spectrum && [t('DOS points', '态密度点数'), r.dos.rows.length],
    r.energies?.length > 1 && [t('Ionic steps', '离子步数'), r.energies.length],
  ].filter(Boolean)
  return (
    <section className="card flow atom-analysis">
      <div className="row">
        <h3>{r.name}</h3>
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
          {atomMessage(w, t)}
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
      {view === 'bands' && <Bands bands={r.bands} />}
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
      {view === 'summary' && (
        <small>
          {t(
            'The file contains a single result. A trend plot needs at least two steps.',
            '文件只有单点结果。绘制变化趋势至少需要两个计算步。',
          )}
        </small>
      )}
      {view === 'slme' && !r.spectrum && <SlmeGuide {...guide} />}
      {view === 'slme' && !!r.spectrum && (
        <Efficiency
          spectrum={r.spectrum}
          filename={r.name}
          gapSource={r.bands ? r : gapSource}
          remembered={cache.get(r)?.slme}
          remember={(slme) => cache.set(r, { view, slme })}
        />
      )}
      {view === 'dos' && (
        <Chart
          title={t('Total density of states', '总态密度')}
          xLabel="E − EF (eV)"
          yLabel={t('states / eV / cell', '态数 / eV / 晶胞')}
          labels={twoSpin ? ['↑', '↓'] : ['DOS']}
          rows={r.dos.rows}
          header={'E_minus_EF_eV,' + (twoSpin ? 'up_states_eV,down_states_eV' : 'DOS_states_eV')}
          file="DOS"
        />
      )}
    </section>
  )
}

export default function AtomResults({ onOptics }) {
  const { t, record } = usePP()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState([])
  const [errors, setErrors] = useState([])
  const [index, select] = useState(0)
  const [batch, setBatch] = useState(0)
  const [cache] = useState(() => new Map())
  const [dragging, setDragging] = useState(false)
  async function open(list) {
    const files = Array.from(list)
    if (!files.length || busy) return
    setErrors([])
    setBusy(true)
    const read = [],
      failed = []
    try {
      if (files.length > 10 || files.reduce((s, f) => s + f.size, 0) > 160e6)
        throw Error(t('Choose up to 10 files and 160 MB per batch.', '每批至多 10 个文件、160 MB。'))
      for (const file of files) {
        try {
          if (file.size > (/eigenval/i.test(file.name) ? 40e6 : 80e6))
            throw Error(t('File too large.', '文件过大。'))
          const row = parseVaspOutput(file.name, await file.text())
          read.push({ ...row, name: file.name, size: file.size })
        } catch (e) {
          failed.push(file.name + ' · ' + atomMessage(e.message, t))
        }
      }
      if (!read.length) return
      cache.clear()
      setBatch((n) => n + 1)
      select(
        Math.max(
          0,
          read.findIndex((row) => row.spectrum),
        ),
      )
      setResults(read)
      record({
        kind: 'atom',
        model: 'VASP',
        title: read.map((r) => r.name).join(' · '),
        parameters: {
          files: read.map((r) => ({
            name: r.name,
            gap_eV: r.bands?.gap,
            direct_gap_eV: r.bands?.directGap,
            final_F_eV: r.energies?.at(-1),
            E_F_eV: r.dos?.fermi ?? r.fermi,
            optical_points: r.spectrum?.length,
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
  const gaps = results.filter((r) => r.bands)
  const guide = {
    onOptics,
    withGap: !!results[index]?.bands || gaps.length === 1,
    spectra: results.filter((r) => r.spectrum),
    showSpectrum: (row) => {
      cache.set(row, { ...cache.get(row), view: 'slme' })
      select(results.indexOf(row))
    },
  }
  return (
    <div className="split atom-results">
      <section className="card flow">
        <div className="row">
          <h3>{t('Upload results', '上传结果')}</h3>
          {results.length > 0 && (
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                cache.clear()
                setResults([])
                setErrors([])
              }}
            >
              {t('Clear', '清空')}
            </button>
          )}
        </div>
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
          <b>{busy ? t('Reading…', '读取中…') : t('Drop files or click to browse', '拖入文件或点击选择')}</b>
          <small>
            {results.length
              ? t('New selection replaces this batch', '新选择会替换本批结果')
              : t('Up to 10 files · 160 MB total', '最多 10 个文件 · 共 160 MB')}
          </small>
        </button>
        <input
          hidden
          type="file"
          multiple
          aria-label={t('VASP results', 'VASP 结果文件')}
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
        {results.length > 0 && (
          <div className="atom-files">
            {results.map((r, i) => (
              <button key={i} aria-label={r.name} aria-pressed={i === index} onClick={() => select(i)}>
                <FileText size={17} />
                <span>
                  <b>{r.name}</b>
                  <small>
                    {r.size < 1e6 ? (r.size / 1e3).toFixed(1) + ' KB' : (r.size / 1e6).toFixed(1) + ' MB'} ·{' '}
                    {sections(r, t)
                      .map(([, name]) => name)
                      .join(' · ') || t('Summary', '摘要')}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
        {!results.length && (
          <div className="atom-formats">
            <b>{t('Supported VASP output files', '目前支持的 VASP 输出文件')}</b>
            {[
              ['vasprun.xml', t('Bands, DOS, energy, optics', '能带、态密度、能量、光学响应')],
              ['OUTCAR', t('Energy, Fermi level, optics', '能量、费米能、光学响应')],
              ['EIGENVAL', t('Band edges and gaps', '带边与带隙')],
              ['DOSCAR', t('Total DOS', '总态密度')],
              ['OSZICAR', t('Ionic energies', '离子步能量')],
            ].map(([file, content]) => (
              <div key={file}>
                <span>{file}</span>
                <small>{content}</small>
              </div>
            ))}
          </div>
        )}
        <small className="atom-local">
          <ShieldCheck size={15} />
          {t('Files stay in your browser', '文件仅在浏览器中解析')}
        </small>
        <details className="atom-info">
          <summary>{t('File limits and units', '文件限制与单位')}</summary>
          <small>
            {t(
              'Choose related files together. Uncompressed text only. EIGENVAL ≤ 40 MB, others ≤ 80 MB each. Verify run identity and convergence.',
              '请同时选择同一体系的未压缩文本文件。EIGENVAL ≤ 40 MB，其他文件各 ≤ 80 MB。请核对计算体系和收敛性。',
            )}
          </small>
        </details>
      </section>
      {results[index] ? (
        <Analysis
          key={batch + '-' + index}
          result={results[index]}
          cache={cache}
          guide={guide}
          gapSource={gaps.length === 1 ? gaps[0] : null}
        />
      ) : (
        <section className="card atom-empty" aria-live="polite">
          <h3>{busy ? t('Reading results…', '正在读取结果…') : t('Result preview', '结果预览')}</h3>
          <small>
            {t(
              'After upload, plots and values appear automatically for recognized files.',
              '上传后自动识别文件，显示可用图表和数值。',
            )}
          </small>
          <SlmeGuide {...guide} />
        </section>
      )}
    </div>
  )
}
