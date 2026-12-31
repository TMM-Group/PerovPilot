import React, { useState } from 'react'
import { ArrowRight, Download, RotateCw, Upload, Search, Undo2 } from 'lucide-react'
import { usePP, save } from './util.js'
import { analyzePOSCAR, examplePOSCAR, directPOSCAR, vaspInputs, geometryOnly } from './atom.js'
import { references } from './atomReferences.js'
import {
  database,
  referenceLicense,
  findStructures,
  cubicABX3,
  transformStructure,
} from './atomStructures.js'
import { inputZip } from './atomZip.js'
import AtomResults from './AtomResults.jsx'

const palette = ['#079c85', '#eb9943', '#805acf', '#4593c6', '#d45a78', '#a8b4c3', '#384f7b']
const point = (vector) => vector.map((n) => +n.toFixed(4)).join('  ·  ')

function UnitCell({ cell }) {
  const { t } = usePP()
  const uid = React.useId().replace(/:/g, '')
  const [angle, rotate] = React.useState(32)
  const rad = Math.PI / 180,
    yaw = angle * rad,
    tilt = 23 * rad
  const elements = [...new Set(cell.species)]
  function project(frac) {
    const [x, y, z] = frac.map((_, j) => frac.reduce((a, f, k) => a + f * cell.lattice[k][j], 0))
    const d = x * Math.sin(yaw) + y * Math.cos(yaw)
    return [
      x * Math.cos(yaw) - y * Math.sin(yaw),
      d * Math.sin(tilt) - z * Math.cos(tilt),
      d * Math.cos(tilt) + z * Math.sin(tilt),
    ]
  }
  const corners = Array.from({ length: 8 }, (_, i) => project([i & 1, (i >> 1) & 1, (i >> 2) & 1]))
  const bounds = (axis) => {
    const values = corners.map((p) => p[axis])
    return [Math.min(...values), Math.max(...values)]
  }
  const [x0, x1] = bounds(0),
    [y0, y1] = bounds(1)
  const scale = Math.min(370 / (x1 - x0), 190 / (y1 - y0))
  const screen = ([x, y, z]) => [210 + (x - (x0 + x1) / 2) * scale, 120 + (y - (y0 + y1) / 2) * scale, z]
  const vertices = corners.map(screen)
  const atoms = []
  for (const site of cell.sites.slice(0, 500)) {
    // Draw periodic copies of boundary sites on the far faces of the unit cell.
    const faces = site.frac.map((f) => {
      const a = f - Math.floor(f)
      return a < 1e-8 || a > 1 - 1e-8 ? [0, 1] : [a]
    })
    for (const a of faces[0])
      for (const b of faces[1])
        for (const c of faces[2]) {
          const [x, y, z] = screen(project([a, b, c]))
          atoms.push({ x, y, z, symbol: site.element, coord: [a, b, c] })
        }
  }
  atoms.sort((a, b) => a.z - b.z)
  const radius = Math.min(13, Math.max(2.5, 27 / Math.cbrt(atoms.length)))
  return (
    <>
      <div className="row">
        <h3>
          {cell.formula} · {cell.sites.length} {t('sites', '个原子')}
        </h3>
        <button
          className="icon"
          aria-label={t('Rotate unit cell', '旋转晶胞')}
          title={t('Rotate unit cell', '旋转晶胞')}
          onClick={() => rotate((a) => a + 30)}
        >
          <RotateCw size={18} />
        </button>
      </div>
      <svg
        width="100%"
        height="220"
        viewBox="0 0 420 240"
        role="img"
        aria-label={cell.formula + t(' unit cell projection', ' 晶胞投影')}
      >
        <defs>
          {palette.map((color, i) => (
            <radialGradient id={uid + i} key={color} cx="32%" cy="25%" r="77%">
              <stop stopColor="white" />
              <stop offset="0.43" stopColor={color} />
              <stop offset="1" stopColor={color} />
            </radialGradient>
          ))}
        </defs>
        {vertices.map(([x, y], i) =>
          [1, 2, 4].map((bit) => {
            if (i & bit) return null
            const [x2, y2] = vertices[i | bit]
            return <line key={bit} x1={x} y1={y} x2={x2} y2={y2} stroke="#8295ab" strokeWidth="1.6" />
          }),
        )}
        {atoms.map(({ symbol, x, y, coord }, i) => {
          const color = elements.indexOf(symbol) % palette.length
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={radius}
              fill={'url(#' + uid + color + ')'}
              stroke={palette[color]}
            >
              <title>
                {symbol} ({point(coord)})
              </title>
            </circle>
          )
        })}
      </svg>
      <div className="legend">
        {elements.map((e, i) => (
          <span key={e}>
            <svg width="12" height="12" aria-hidden="true">
              <circle cx="6" cy="6" r="5" fill={palette[i % palette.length]} />
            </svg>{' '}
            {e}
          </span>
        ))}
      </div>
      <small className="muted">
        {cell.sites.length > 500 ? t('First 500 sites only. ', '仅显示前 500 个原子。') : ''}
        {t('Boundary sites repeat across periodic faces.', '晶胞边界上的原子重复显示于相邻周期面。')}
      </small>
      <div className="tablewrap">
        <table>
          <tbody>
            <tr>
              <th>a · b · c (Å)</th>
              <td>{point(cell.lengths)}</td>
            </tr>
            <tr>
              <th>α · β · γ (°)</th>
              <td>{point(cell.angles)}</td>
            </tr>
            <tr>
              <th>{t('Volume', '体积')} (Å³)</th>
              <td>{+cell.volume.toFixed(4)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  )
}

function Database({ load }) {
  const { t } = usePP()
  const [query, setQuery] = useState('CsPbI3')
  const [busy, setBusy] = useState(false)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [selected, select] = useState(0)
  const options = rows?.length ? rows : references
  const current = options[selected] || options[0]
  async function search(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    select(0)
    try {
      const results = await findStructures(query)
      setRows(results)
      if (!results.length) setError(t('No supported ordered structures found.', '未找到可用的有序晶体结构。'))
    } catch (e) {
      setRows(null)
      setError(t('Lookup failed. Offline records below. ', '查询失败，下方可选离线条目。') + e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <form className="flow" onSubmit={search}>
        <label>
          {t('Formula · Alexandria PBE', '化学式 · Alexandria PBE')}
          <input
            value={query}
            disabled={busy}
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value)
              setRows(null)
              select(0)
              setError('')
            }}
          />
        </label>
        <button className="outline" disabled={busy || !query.trim()}>
          <Search size={16} />
          {busy ? t('Searching…', '正在检索…') : t('Search online', '在线查询')}
        </button>
      </form>
      <small className="muted">
        {t(
          'Only the reduced formula is sent. Use CH6NPbI3 for MAPbI₃. First 12 records, ordered bulk only.',
          '仅发送最简化学式。MAPbI₃ 请填 CH6NPbI3。取前 12 条中的有序体相。',
        )}
      </small>
      {error && <small role="alert">{error}</small>}
      <label>
        {rows?.length ? t('Online candidates', '在线候选结构') : t('Offline references', '离线参考结构')} ·{' '}
        {options.length}
        <select value={selected} disabled={busy} onChange={(e) => select(+e.target.value)}>
          {options.map((row, i) => (
            <option key={row.id} value={i}>
              {row.formula} · SG {row.group || '—'} · {row.nsites} {t('sites', '原子')} · {row.id}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button
          className="primary"
          disabled={busy}
          onClick={() => load({ text: current.text, name: current.id, source: current.id })}
        >
          {t('Load structure', '载入结构')}
          <ArrowRight size={15} />
        </button>
        {rows?.length > 0 && (
          <button
            className="link"
            onClick={() => {
              setRows(null)
              select(0)
            }}
          >
            {t('Offline list', '离线列表')}
          </button>
        )}
      </div>
      <small className="muted">
        <a href={database + '/' + current.id} target="_blank" rel="noreferrer">
          {current.id}
        </a>{' '}
        · Alexandria PBE · Schmidt et al. ·{' '}
        <a href={referenceLicense} target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>{' '}
        · {t('Converted to POSCAR. Verify phase and symmetry.', '已转为 POSCAR。请核对物相与对称性。')}
      </small>
    </>
  )
}

function Modeling({ text, cell, load, source }) {
  const { t } = usePP()
  const [model, setModel] = useState(['Cs', 'Pb', 'I', '6.30'])
  const [repeat, setRepeat] = useState(['1', '1', '1'])
  const [strain, setStrain] = useState('0')
  const [site, setSite] = useState('')
  const [replacement, setReplacement] = useState('Br')
  const [remove, setRemove] = useState(false)
  const [error, setError] = useState('')
  function build(cubic) {
    try {
      const result = cubic
        ? cubicABX3(...model)
        : transformStructure(text, {
            repeat,
            strain,
            site: site === '' ? null : Number(site) - 1,
            replace: remove ? 'vacancy' : replacement,
          })
      load({
        text: result,
        name: cubic ? t('Ideal cubic ABX₃', '理想立方 ABX₃') : t('Edited cell', '编辑后的晶胞'),
        source: cubic ? null : source,
      })
      setSite('')
      setRepeat(['1', '1', '1'])
      setStrain('0')
      setRemove(false)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <>
      <h3>{t('Supercell & defects', '超胞与缺陷')}</h3>
      <div className="formgrid">
        {['a', 'b', 'c'].map((axis, i) => (
          <label key={axis}>
            {t('Repeat', '重复')} · {axis}
            <input
              type="number"
              min="1"
              step="1"
              value={repeat[i]}
              onChange={(e) => setRepeat(repeat.map((value, j) => (i === j ? e.target.value : value)))}
            />
          </label>
        ))}
        <label>
          {t('Isotropic strain', '各向同性应变')} (%)
          <input type="number" step="any" value={strain} onChange={(e) => setStrain(e.target.value)} />
        </label>
        <label>
          {t('Edit site (optional)', '序号（可选）')}
          <input
            type="number"
            min="1"
            max={cell?.sites.length}
            placeholder={cell ? '1–' + cell.sites.length : ''}
            value={site}
            onChange={(e) => setSite(e.target.value)}
          />
        </label>
        <label>
          {t('Replace with', '替换为')}
          <input
            disabled={!site || remove}
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
        </label>
      </div>
      {site && (
        <div className="row">
          <small>
            {cell?.sites[+site - 1]?.element} {cell?.sites[+site - 1] && point(cell.sites[+site - 1].frac)}
          </small>
          <label className="inline">
            <input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            {t('Vacancy', '空位')}
          </label>
        </div>
      )}
      <small className="muted">
        {t(
          'Edits use the POSCAR order, then repeat. Build a supercell first for one isolated edit. Recheck charge and relax the structure.',
          '先按 POSCAR 序号编辑，再扩胞。如需单个缺陷，请先扩胞。需核对电荷并重新弛豫。',
        )}
      </small>
      <button className="primary" disabled={!cell} onClick={() => build(false)}>
        {t('Apply to current cell', '应用于当前晶胞')}
      </button>
      {error && <small role="alert">{error}</small>}
      <h3>{t('New cubic ABX₃', '新建立方 ABX₃')}</h3>
      <div className="formgrid">
        {['A', 'B', 'X', 'a (Å)'].map((label, i) => (
          <label key={label}>
            {label}
            <input
              value={model[i]}
              onChange={(e) => setModel(model.map((value, j) => (i === j ? e.target.value : value)))}
            />
          </label>
        ))}
      </div>
      <button className="outline" onClick={() => build(true)}>
        {t('Build unrelaxed cell', '创建未弛豫晶胞')}
      </button>
    </>
  )
}

function Inputs({ cell, text, source, next }) {
  const { t, record } = usePP()
  const [settings, change] = useState({
    mode: 'static',
    encut: '520',
    kspacing: '0.18',
    sampling: 'mesh',
    nbands: '',
  })
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const field = (name) => ({
    value: settings[name],
    onChange: (e) => {
      change({ ...settings, [name]: e.target.value })
      setDraft(null)
      setError('')
    },
  })
  function generate() {
    try {
      const files = vaspInputs(text, settings)
      setDraft({ text, files })
      const grid = files.KPOINTS?.split('\n')[3]
      record({
        kind: 'atom',
        title: cell.formula + ' · ' + settings.mode,
        model: 'VASP input draft',
        parameters: {
          ...settings,
          nbands: settings.mode === 'optics' ? settings.nbands : undefined,
          formula: cell.formula,
          source,
          volume: cell.volume,
          lengths: cell.lengths,
          angles: cell.angles,
          grid,
        },
        description: t(
          'PBE input draft. Supply matching POTCAR and test convergence.',
          'PBE 输入草稿。需补充匹配的 POTCAR 并检验收敛性。',
        ),
      })
    } catch (e) {
      setError(e.message)
    }
  }
  const files = draft?.text === text && draft.files
  return (
    <div className="split">
      <section className="card flow">
        <h3>{t('VASP inputs', 'VASP 输入文件')}</h3>
        <label>
          {t('Calculation', '计算类型')}
          <select {...field('mode')}>
            <option value="static">{t('Static energy', '静态能量')}</option>
            <option value="relax">{t('Fixed-cell relaxation', '固定晶胞弛豫')}</option>
            <option value="dos">{t('Static · total DOS', '静态 · 总态密度')}</option>
            <option value="optics">{t('Optical response · LOPTICS', '光学响应 · LOPTICS')}</option>
          </select>
        </label>
        {settings.mode === 'optics' && (
          <>
            <label>
              NBANDS
              <input type="number" min="1" step="1" {...field('nbands')} />
            </label>
            <small className="muted">
              {t(
                'Start with 2–3× the static OUTCAR default. Converge empty bands, broadening and mesh.',
                '先按静态 OUTCAR 默认 NBANDS 的 2–3 倍设置。需测试空带数、展宽与 k 点收敛性。',
              )}
            </small>
          </>
        )}
        <label>
          {t('k-point sampling', 'k 点采样')}
          <select {...field('sampling')}>
            <option value="mesh">{t('KPOINTS · Γ-centered mesh', 'KPOINTS · Γ 中心网格')}</option>
            <option value="spacing">INCAR · KSPACING + KGAMMA</option>
          </select>
        </label>
        <div className="formgrid">
          <label>
            ENCUT (eV)
            <input type="number" min="1" step="any" {...field('encut')} />
          </label>
          <label>
            {t('Spacing', 'k 点间距')} (Å⁻¹)
            <input type="number" min="0" step=".01" {...field('kspacing')} />
          </label>
        </div>
        {settings.sampling === 'spacing' && (
          <small>
            {t(
              'Remove any KPOINTS in the run directory. VASP gives it priority over KSPACING.',
              '请移除计算目录中已有的 KPOINTS，避免覆盖 KSPACING 设置。',
            )}
          </small>
        )}
        <button className="primary" disabled={!cell} onClick={generate}>
          {t('Generate VASP inputs', '生成 VASP 输入文件')}
        </button>
        {error && <small role="alert">{error}</small>}
        <small className="muted">
          {t(
            'Nonmagnetic PBE draft without SOC. Check ENMAX, convergence and spin–orbit effects, especially for Pb and I.',
            '非磁性 PBE 草稿，未含 SOC。请检查 ENMAX、收敛性，尤其注意 Pb、I 的自旋轨道耦合。',
          )}
        </small>
      </section>
      <section className="card flow">
        <h3>
          {cell?.formula || t('Fix POSCAR first', '请先修正 POSCAR')} · {t('Local calculation', '本地计算')}
        </h3>
        {cell && (
          <p>
            {t('Provide a licensed POTCAR in this order', '请按以下顺序准备授权 POTCAR')} ·{' '}
            <b>{cell.species.join(' → ')}</b>
          </p>
        )}
        {files && (
          <>
            <div className="row">
              <b>
                {files.KPOINTS
                  ? 'Γ · ' + files.KPOINTS.split('\n')[3].replaceAll(' ', ' × ')
                  : 'KSPACING · ' + settings.kspacing + ' Å⁻¹'}
              </b>
              <button
                className="primary"
                onClick={() =>
                  save('VASP-' + cell.formula.slice(0, 64) + '.zip', inputZip(files), 'application/zip')
                }
              >
                <Download size={16} />
                {t('Download ZIP', '下载 ZIP')}
              </button>
            </div>
            <div className="inline">
              {Object.entries(files).map(([name, file]) => (
                <button key={name} className="outline" onClick={() => save(name, file)}>
                  <Download size={15} />
                  {name}
                </button>
              ))}
            </div>
            {Object.entries(files).map(([name, file]) => (
              <details key={name} open={name === 'INCAR'}>
                <summary>{name}</summary>
                <pre style={{ maxHeight: 360, overflow: 'auto' }}>{file}</pre>
              </details>
            ))}
          </>
        )}
        <small className="muted">
          {t(
            'Run VASP on your machine. Check convergence, then open the outputs in Results. For SLME, run LOPTICS on the relaxed structure and keep vasprun.xml or OUTCAR.',
            '在本地运行 VASP，检查收敛后再导入结果。估算 SLME 时请对已弛豫结构进行 LOPTICS 计算，保留 vasprun.xml 或 OUTCAR。',
          )}
        </small>
        <button className="outline" onClick={next}>
          {t('Open results', '进入结果分析')}
          <ArrowRight size={16} />
        </button>
      </section>
    </div>
  )
}

export default function Atom() {
  const { t, atomFile, setAtomFile, notify } = usePP()
  const [stage, setStage] = useState(0)
  const [tab, setTab] = useState(0)
  const [previous, setPrevious] = useState(undefined)
  const input = React.useRef(null)
  const text = atomFile?.text ?? examplePOSCAR
  const { cell, error } = React.useMemo(() => {
    try {
      return { cell: analyzePOSCAR(text) }
    } catch (e) {
      return { error: e.message }
    }
  }, [text])
  function load(next) {
    setPrevious(atomFile)
    setAtomFile(next)
  }
  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1e7) return notify(t('POSCAR limit is 10 MB.', 'POSCAR 上限为 10 MB。'))
    try {
      const raw = await file.text()
      const geometry = /contcar/i.test(file.name) ? geometryOnly(raw) : raw
      load({ text: geometry, name: file.name })
      if (geometry !== raw)
        notify(
          t('Imported CONTCAR geometry only. Velocities omitted.', '仅导入 CONTCAR 几何结构，已略去速度。'),
        )
    } catch (e) {
      notify(e.message)
    }
  }
  const tabs = (labels, active, select) => (
    <div className="tabs">
      {labels.map((label, i) => (
        <button
          key={i}
          className={i === active ? 'selected' : ''}
          aria-pressed={i === active}
          onClick={() => select(i)}
        >
          {label}
        </button>
      ))}
    </div>
  )
  return (
    <div className="flow">
      {tabs(
        [
          t('1 · Structure', '1 · 晶体结构'),
          t('2 · VASP inputs', '2 · VASP 输入'),
          t('3 · Results & SLME', '3 · 结果与 SLME'),
        ],
        stage,
        setStage,
      )}
      <div hidden={stage !== 0} className="split">
        <section className="card flow">
          {tabs([t('Database', '结构库'), t('Model', '建模'), t('Edit POSCAR', '编辑 POSCAR')], tab, setTab)}
          {tab === 0 && <Database load={load} />}
          {tab === 1 && <Modeling {...{ text, cell, load }} source={atomFile?.source} />}
          {tab === 2 && (
            <label>
              {atomFile?.name || t('Illustrative cubic CsPbI₃ · unrelaxed', '理想立方 CsPbI₃ 示例 · 未弛豫')}
              <textarea
                rows={14}
                spellCheck={false}
                value={text}
                aria-label={t('POSCAR text', 'POSCAR 文本')}
                onChange={(e) =>
                  setAtomFile({ text: e.target.value, name: 'POSCAR', source: atomFile?.source })
                }
              />
            </label>
          )}
          <div className="row">
            <button className="outline" onClick={() => input.current.click()}>
              <Upload size={16} />
              {t('Open POSCAR / CONTCAR', '导入 POSCAR / CONTCAR')}
            </button>
            <input hidden ref={input} type="file" aria-label="POSCAR" onChange={upload} />
            <button className="link" onClick={() => load(null)}>
              {t('Load example', '载入示例')}
            </button>
            {previous !== undefined && (
              <button
                className="link"
                onClick={() => {
                  setAtomFile(previous)
                  setPrevious(undefined)
                }}
              >
                <Undo2 size={16} />
                {t('Undo load', '撤销载入')}
              </button>
            )}
          </div>
        </section>
        <section className="card flow">
          <small className="muted">
            {atomFile?.name || t('Illustrative cubic CsPbI₃ · unrelaxed', '理想立方 CsPbI₃ 示例 · 未弛豫')}
            {atomFile?.source && atomFile.name !== atomFile.source ? ' · ' + atomFile.source : ''}
          </small>
          {cell ? (
            <>
              <UnitCell cell={cell} />
              <div className="row">
                <button className="outline" onClick={() => save('POSCAR', directPOSCAR(cell))}>
                  <Download size={15} />
                  POSCAR
                </button>
                <button className="primary" onClick={() => setStage(1)}>
                  {t('Set up VASP', '设置 VASP')}
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          ) : (
            <p role="alert">
              {t('Check the POSCAR format.', '请检查 POSCAR 格式。')} {error}
            </p>
          )}
        </section>
      </div>
      <div hidden={stage !== 1}>
        <Inputs cell={cell} text={text} source={atomFile?.source} next={() => setStage(2)} />
      </div>
      <div hidden={stage !== 2}>
        <AtomResults />
      </div>
    </div>
  )
}
