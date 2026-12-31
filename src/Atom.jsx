import { atomMessage } from './atomMessages.js'
import React, { useState } from 'react'
import { ArrowRight, Download, Copy, Upload, Search, Undo2 } from 'lucide-react'
import { usePP, save } from './util.js'
import { analyzePOSCAR, examplePOSCAR, directPOSCAR, vaspInputs, geometryOnly } from './atom.js'
import { references } from './atomReferences.js'
import {
  database,
  referenceLicense,
  displayFormula,
  findStructures,
  cubicABX3,
  transformStructure,
} from './atomStructures.js'
import { inputZip } from './atomZip.js'
import AtomResults from './AtomResults.jsx'
import AtomCrystal from './AtomCrystal.jsx'
import './atom.css'

const point = (vector) => vector.map((n) => +n.toFixed(4)).join('  ·  ')

function Database({ load }) {
  const { t } = usePP()
  const [query, setQuery] = useState('CsPbI₃')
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
      setError(
        t('Lookup failed. Offline records below. ', '查询失败，下方可选离线条目。') +
          atomMessage(e.message, t),
      )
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
          'Only the reduced formula is sent. Use CH₆NPbI₃ for MAPbI₃. Up to 12 ordered bulk structures.',
          '仅发送最简化学式。MAPbI₃ 请填 CH₆NPbI₃。取前 12 条中的有序体相。',
        )}
      </small>
      {error && <small role="alert">{error}</small>}
      <label>
        {rows?.length ? t('Online candidates', '在线候选结构') : t('Offline references', '离线参考结构')} ·{' '}
        {options.length}
        <select value={selected} disabled={busy} onChange={(e) => select(+e.target.value)}>
          {options.map((row, i) => (
            <option key={row.id} value={i}>
              {displayFormula(row.formula)} · {t('SG', '空间群')} {row.group || '—'} · {row.nsites}{' '}
              {t('sites', '原子')} · {row.id}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            load({ text: current.text, name: current.id, source: current.id, databaseGroup: current.group })
          }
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

function Modeling({ text, cell, load, source, site, setSite }) {
  const { t } = usePP()
  const [model, setModel] = useState(['Cs', 'Pb', 'I', '6.30'])
  const [repeat, setRepeat] = useState(['1', '1', '1'])
  const [strain, setStrain] = useState('0')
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
      setError(atomMessage(e.message, t))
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

function InputFiles({ files }) {
  const { t, notify } = usePP()
  const [tab, select] = useState('INCAR')
  const name = files[tab] ? tab : 'POSCAR'
  const text = files[name]
  const lines = text.trimEnd().split('\n', 401)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify(name + t(' copied', ' 已复制'))
    } catch {
      notify(t('Clipboard unavailable. Download the file instead.', '无法使用剪贴板，请下载文件。'))
    }
  }
  return (
    <div className="atom-code">
      <div className="row">
        <div className="atom-tabs">
          {['INCAR', 'POSCAR', 'KPOINTS']
            .filter((k) => files[k])
            .map((k) => (
              <button key={k} aria-pressed={k === name} onClick={() => select(k)}>
                {k}
              </button>
            ))}
        </div>
        <div className="atom-tools">
          <button
            className="icon"
            aria-label={t('Copy ', '复制 ') + name}
            title={t('Copy ', '复制 ') + name}
            onClick={copy}
          >
            <Copy size={16} />
          </button>
          <button
            className="icon"
            aria-label={t('Download ', '下载 ') + name}
            title={t('Download ', '下载 ') + name}
            onClick={() => save(name, text)}
          >
            <Download size={16} />
          </button>
        </div>
      </div>
      <pre key={name} tabIndex={0} aria-label={name + t(' preview', ' 预览')}>
        <code>
          {lines.slice(0, 400).map((line, i) => {
            const match = name === 'INCAR' && line.match(/^(\w+)(\s+=\s+)(.*)$/)
            return (
              <span key={i} className={line.startsWith('#') ? 'atom-comment' : ''}>
                {match ? (
                  <>
                    <b>{match[1]}</b>
                    {match[2]}
                    <em>{match[3]}</em>
                  </>
                ) : (
                  line
                )}
                {'\n'}
              </span>
            )
          })}
        </code>
      </pre>
      {lines.length > 400 && (
        <small>
          {t(
            'First 400 lines shown. Copy and download include the full file.',
            '仅预览前 400 行，复制和下载包含完整文件。',
          )}
        </small>
      )}
    </div>
  )
}

function Inputs({ cell, text, source, next, active, optics }) {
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
  React.useEffect(() => {
    if (!optics) return
    change((old) => ({ ...old, mode: 'optics' }))
    setDraft(null)
    setError('')
  }, [optics])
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
        title:
          displayFormula(cell.formula) +
          ' · ' +
          t(
            settings.mode,
            { static: '静态能量', relax: '结构弛豫', dos: '态密度', optics: '光学响应' }[settings.mode],
          ),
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
      setError(atomMessage(e.message, t))
    }
  }
  const files = draft?.text === text && draft.files
  const preview = React.useMemo(() => active && cell && { POSCAR: directPOSCAR(cell) }, [active, cell])
  return (
    <div className="split atom-inputs">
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
        {cell ? (
          <>
            <div className="row">
              <h3 className="atom-formula">
                {displayFormula(cell.formula)}{' '}
                <span>{files ? t('Local calculation', '本地计算') : t('Structure preview', '结构预览')}</span>
              </h3>
              {files && (
                <button
                  className="primary"
                  onClick={() =>
                    save('VASP-' + cell.formula.slice(0, 64) + '.zip', inputZip(files), 'application/zip')
                  }
                >
                  <Download size={16} />
                  {t('Download ZIP', '下载 ZIP')}
                </button>
              )}
            </div>
            <div className="row atom-setup">
              <span>
                {t('Licensed POTCAR order', '授权 POTCAR 顺序')} · <b>{cell.species.join(' → ')}</b>
              </span>
              {files && (
                <b>
                  {files.KPOINTS
                    ? 'Γ · ' + files.KPOINTS.split('\n')[3].replaceAll(' ', ' × ')
                    : 'KSPACING · ' + settings.kspacing + ' Å⁻¹'}
                </b>
              )}
            </div>
            {preview && <InputFiles key={files ? 'draft' : 'preview'} files={files || preview} />}
          </>
        ) : (
          <h3>{t('Fix POSCAR first', '请先修正 POSCAR')}</h3>
        )}
        <div className="row atom-next">
          <small>
            {t(
              'Run VASP locally and check convergence. Use LOPTICS for SLME.',
              '在本地运行 VASP 并核对收敛性。估算 SLME 时请选择 LOPTICS。',
            )}
          </small>
          <button className="link" onClick={next}>
            {t('Open results', '进入结果分析')}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  )
}

export default function Atom() {
  const { t, atomFile, setAtomFile, notify } = usePP()
  const [site, setSite] = useState('')
  const [optics, setup] = useState(0)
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
    setSite('')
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
      notify(atomMessage(e.message, t))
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
    <div className="flow atom-workspace">
      {tabs(
        [
          t('1 · Structure', '1 · 晶体结构'),
          t('2 · VASP inputs', '2 · VASP 输入'),
          t('3 · Results', '3 · 结果'),
        ],
        stage,
        setStage,
      )}
      <div hidden={stage !== 0} className="split atom-structure">
        <div className="atom-column">
          {tabs([t('Database', '结构库'), t('Model', '建模'), t('Edit POSCAR', '编辑 POSCAR')], tab, (i) => {
            setSite('')
            setTab(i)
          })}
          <section className="card flow">
            {tab === 0 && <Database load={load} />}
            {tab === 1 && <Modeling {...{ text, cell, load, site, setSite }} source={atomFile?.source} />}
            {tab === 2 && (
              <label>
                {atomFile?.name ||
                  t('Illustrative cubic CsPbI₃ · unrelaxed', '理想立方 CsPbI₃ 示例 · 未弛豫')}
                <textarea
                  className="atom-editor"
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
            <div className="row atom-import">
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
                    setSite('')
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
        </div>
        <div className="atom-column">
          <div className="row atom-viewhead">
            <h3>
              {cell ? displayFormula(cell.formula) : 'POSCAR'}{' '}
              {cell && (
                <span>
                  {cell.sites.length} {t('sites', '个位点')}
                </span>
              )}
            </h3>
            <small>
              {atomFile?.name || t('Cubic example · unrelaxed', '理想立方示例 · 未弛豫')}
              {atomFile?.source && atomFile.name !== atomFile.source ? ' · ' + atomFile.source : ''}
            </small>
          </div>
          <section className="card flow">
            {cell ? (
              <>
                <AtomCrystal
                  cell={cell}
                  editSite={(id) => {
                    setSite(id)
                    setTab(1)
                  }}
                  databaseGroup={atomFile?.databaseGroup}
                />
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
                {t('Check the POSCAR format.', '请检查 POSCAR 格式。')} {atomMessage(error, t)}
              </p>
            )}
          </section>
        </div>
      </div>
      <div hidden={stage !== 1}>
        <Inputs
          active={stage === 1}
          optics={optics}
          cell={cell}
          text={text}
          source={atomFile?.source}
          next={() => setStage(2)}
        />
      </div>
      <div hidden={stage !== 2}>
        <AtomResults
          onOptics={() => {
            setup((v) => v + 1)
            setStage(1)
          }}
        />
      </div>
    </div>
  )
}
