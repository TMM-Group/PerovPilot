import { atomMessage } from './atomMessages.js'
import React, { useState } from 'react'
import {
  ArrowRight,
  Download,
  Copy,
  Upload,
  Undo2,
  Database as DatabaseIcon,
  FileUp,
  ShieldCheck,
} from 'lucide-react'
import { usePP, save } from './util.js'
import { analyzePOSCAR, examplePOSCAR, directPOSCAR, vaspInputs } from './atom.js'
import StructureLibrary from './StructureLibrary.jsx'
import { displayFormula } from './atomStructures.js'
import { inputZip } from './atomZip.js'
import AtomResults from './AtomResults.jsx'
import AtomJobs from './AtomJobs.jsx'
import BrowserPotential from './BrowserPotential.jsx'
import AtomCrystal from './AtomCrystal.jsx'
import './atom.css'

import { importCrystal } from './crystalImport.js'
import { vaspGroups, vaspModes, cubicPath } from './vaspModes.js'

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

function Inputs({ cell, text, source, next, active, optics, ml, setML, onOpen, useGeometry }) {
  const { t, record, api } = usePP()
  const [backend, setBackend] = useState(() =>
    api.compute?.profiles?.some((p) => p.engine === 'mace' || p.engine === 'nep') ? 'local' : 'browser',
  )
  const demo = text === examplePOSCAR
  const [settings, change] = useState({
    mode: 'static',
    encut: '520',
    kspacing: '0.18',
    sampling: 'mesh',
    nbands: '',
    path: demo ? cubicPath : '',
    points: '40',
  })
  const band = settings.mode === 'bands'
  const [en, zh, enTip, zhTip] = vaspModes[settings.mode]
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
      const grid = band ? 'Line-mode' : files.KPOINTS?.split('\n')[3]
      record({
        kind: 'atom',
        title: displayFormula(cell.formula) + ' · ' + t(en, zh),
        model: 'VASP input draft',
        parameters: {
          encut: settings.encut,
          mode: settings.mode,
          sampling: band ? 'line' : settings.sampling,
          ...(band ? { path: settings.path, points: settings.points } : { kspacing: settings.kspacing }),
          nbands: settings.mode === 'optics' ? settings.nbands : undefined,
          formula: cell.formula,
          source,
          volume: cell.volume,
          lengths: cell.lengths,
          angles: cell.angles,
          grid,
        },
        description: t(
          'VASP input draft. Supply matching POTCAR and test convergence.',
          'VASP 输入草稿。需补充匹配的 POTCAR 并检验收敛性。',
        ),
      })
    } catch (e) {
      setError(atomMessage(e.message, t))
    }
  }
  const files = !ml && draft?.text === text && draft.files
  const preview = React.useMemo(() => active && cell && { POSCAR: directPOSCAR(cell) }, [active, cell])
  const engines = (locked = false) => (
    <>
      <div className="atom-tabs atom-engines">
        <button disabled={locked} aria-pressed={!ml} onClick={() => setML(false)}>
          VASP
        </button>
        <button disabled={locked} aria-pressed={ml} onClick={() => setML(true)}>
          {t('ML potentials', '机器学习势')}
        </button>
      </div>

      {ml && (
        <label>
          {t('Potential and runtime', '模型与运行环境')}
          <select disabled={locked} value={backend} onChange={(e) => setBackend(e.target.value)}>
            <option value="browser">{t('NEP89 · In browser', 'NEP89 · 浏览器计算')}</option>
            <option value="local">{t('NEP / MACE · Local Python', 'NEP / MACE · 本机 Python')}</option>
          </select>
        </label>
      )}
    </>
  )
  if (ml && cell && backend === 'browser')
    return <BrowserPotential {...{ cell, engines, active, useGeometry, onOpen }} />
  return (
    <div className="split atom-inputs">
      <section className="card flow">
        {engines()}
        {ml ? (
          <>
            <h3>{t('Single-point energy & forces', '单点能与原子受力')}</h3>
            <small>
              {t(
                'Use the current POSCAR with a local NEP or MACE model. Check element coverage and training range first.',
                '使用当前 POSCAR 和本地 NEP 或 MACE 模型。请先核对模型支持的元素和训练范围。',
              )}
            </small>
            <small className="atom-preset-tip">
              {t(
                'Only the crystal structure is used. VASP parameters do not apply.',
                '仅使用晶体结构，无需设置 VASP 参数。',
              )}
            </small>
            {preview && (
              <button className="primary" onClick={() => save('POSCAR', preview.POSCAR)}>
                <Download size={16} /> {t('Export POSCAR', '导出 POSCAR')}
              </button>
            )}
          </>
        ) : (
          <>
            <h3>{t('VASP inputs', 'VASP 输入文件')}</h3>
            <label>
              {t('Calculation', '计算类型')}
              <select {...field('mode')}>
                {vaspGroups.map(([[en, zh], options]) => (
                  <optgroup label={t(en, zh)} key={en}>
                    {options.map(([key, label, title]) => (
                      <option key={key} value={key}>
                        {t(label, title)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <small className="atom-preset-tip">{t(enTip, zhTip)}</small>
            {settings.mode === 'optics' && (
              <label>
                NBANDS
                <input type="number" min="1" step="1" {...field('nbands')} />
              </label>
            )}
            {band ? (
              <>
                <label>
                  <span>{t('Path in reciprocal coordinates', '倒空间路径')}</span>
                  <textarea
                    rows={6}
                    spellCheck={false}
                    placeholder={'0 0 0 G\n0 0.5 0 X'}
                    {...field('path')}
                  />
                </label>
                <small>
                  {t(
                    'One vertex per line (kx ky kz label). Leave a blank line between disconnected paths.',
                    '每行填写 kx ky kz 和可选标签。用空行分隔不连续的路径。',
                  )}
                </small>
                <button
                  className="link"
                  onClick={() => field('path').onChange({ target: { value: cubicPath } })}
                >
                  {t('Use simple cubic example', '填入简单立方晶格示例')}
                </button>
              </>
            ) : (
              <label>
                {t('k-point sampling', 'k 点采样')}
                <select {...field('sampling')}>
                  <option value="mesh">{t('KPOINTS · Γ-centered mesh', 'KPOINTS · Γ 中心网格')}</option>
                  <option value="spacing">INCAR · KSPACING + KGAMMA</option>
                </select>
              </label>
            )}
            <div className="formgrid">
              <label>
                ENCUT (eV)
                <input type="number" min="1" step="any" {...field('encut')} />
              </label>
              {band ? (
                <label>
                  {t('Points / segment', '每段点数')}
                  <input type="number" min="2" max="500" step="1" {...field('points')} />
                </label>
              ) : (
                <label>
                  {t('Spacing', 'k 点间距')} (Å⁻¹)
                  <input type="number" min="0" step=".01" {...field('kspacing')} />
                </label>
              )}
            </div>
            {!band && settings.sampling === 'spacing' && (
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
                'Check POTCAR order, ENMAX and convergence. For Pb or I, assess SOC separately.',
                '请核对 POTCAR 顺序、ENMAX 和收敛性。含 Pb、I 等重元素时请评估 SOC 的影响。',
              )}
            </small>
          </>
        )}
        {cell && (
          <AtomJobs
            {...{ active, ml, files, preview, onOpen }}
            mode={settings.mode}
            formula={displayFormula(cell.formula)}
            natoms={cell.sites.length}
            task={t(en, zh)}
          />
        )}
      </section>
      <section className="card flow">
        {cell ? (
          <>
            <div className="row">
              <h3 className="atom-formula">
                {displayFormula(cell.formula)}{' '}
                <span>{files ? t('Input preview', '输入预览') : t('Structure preview', '结构预览')}</span>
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
                {ml ? t('Element order', '元素顺序') : t('Licensed POTCAR order', '授权 POTCAR 顺序')} ·{' '}
                <b>{cell.species.join(' → ')}</b>
              </span>
              {files && (
                <b>
                  {band
                    ? t('Line mode', '线模式') + ' · ' + settings.points
                    : files.KPOINTS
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
            {ml
              ? t(
                  'Import nep.json or mace.json to inspect forces and export CSV.',
                  '导入 nep.json 或 mace.json 查看原子受力并导出 CSV。',
                )
              : t(
                  'Supply licensed POTCAR locally and verify convergence. Import VASP outputs for analysis.',
                  '请在本地配备授权 POTCAR 并核对收敛性。完成后导入 VASP 输出文件。',
                )}
          </small>
          <button className="link" onClick={next}>
            {t('Visualize results', '结果可视化')}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  )
}

export default function Atom() {
  const { t, atomFile, setAtomFile } = usePP()
  const [optics, setup] = useState(0)
  const [stage, setStage] = useState(0)
  const [ml, setML] = useState(false)
  const jobViewer = React.useRef(null)
  const [previous, setPrevious] = useState(undefined)
  const [dragging, setDragging] = useState(false)
  const [fileError, setFileError] = useState('')
  const [reading, setReading] = useState(false)
  const input = React.useRef(null)
  const request = React.useRef(0)
  const text = atomFile?.text ?? examplePOSCAR
  const { cell, error } = React.useMemo(() => {
    try {
      const cell = analyzePOSCAR(text)
      if (atomFile?.layer) cell.layer = true
      if (atomFile?.nonPeriodic) {
        cell.nonPeriodic = true
        for (const s of cell.sites) s.cart = s.cart.map((x, i) => x + atomFile.offset[i])
      }
      return { cell }
    } catch (e) {
      return { error: e.message }
    }
  }, [atomFile, text])
  function load(next, undo = false) {
    request.current++
    setReading(false)
    setFileError('')
    setPrevious(undo ? undefined : atomFile)
    setup(0)
    setAtomFile(next)
  }
  async function upload(files) {
    if (!files?.length) return
    const id = ++request.current
    setReading(true)
    setFileError('')
    try {
      if (files.length !== 1) throw Error('Select one structure file at a time.')
      const file = files[0]
      if (file.size > 1e7) throw Error('Use a text structure file up to 10 MB.')
      const parsed = await importCrystal(file.name, await file.text())
      if (request.current === id) load(parsed)
    } catch (e) {
      if (request.current === id) setFileError(e.message)
    } finally {
      if (request.current === id) setReading(false)
    }
  }
  const labels = [
    t('1 · Structure', '1 · 晶体结构'),
    t('2 · VASP & ML potentials', '2 · VASP 与机器学习势'),
    t('3 · Visualization', '3 · 结果可视化'),
    t('4 · SLME prediction', '4 · SLME 预测'),
  ]
  return (
    <div className="flow atom-workspace">
      <div className="tabs">
        {labels.map((label, i) => (
          <button
            key={i}
            className={i === stage ? 'selected' : ''}
            aria-pressed={i === stage}
            onClick={() => setStage(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <div hidden={stage !== 0} className="split atom-structure">
        <div className="atom-column flow">
          <section className="card flow atom-source">
            <div className="row">
              <h3>
                <FileUp size={18} />
                {t('Local structure', '本地结构')}
              </h3>
              <button className="link" onClick={() => load(null)}>
                {t('Load example', '载入示例')}
              </button>
            </div>
            <button
              type="button"
              className={'atom-drop atom-upload' + (dragging ? ' dragging' : '')}
              onClick={() => input.current.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                upload(Array.from(e.dataTransfer.files))
              }}
            >
              <Upload size={21} />
              <b>
                {reading
                  ? t('Reading…', '正在解析…')
                  : t('Drop a structure or browse', '拖入结构文件或点击选择')}
              </b>
              <small>
                POSCAR · CONTCAR · CIF · XYZ / extXYZ
                <br />
                XSF · QE (pw.x) · pymatgen JSON
              </small>
            </button>
            <input
              hidden
              ref={input}
              type="file"
              aria-label={t('Structure file', '结构文件')}
              onChange={(e) => {
                const files = Array.from(e.target.files)
                e.target.value = ''
                upload(files)
              }}
            />
            {fileError && <small role="alert">{atomMessage(fileError, t)}</small>}
            <div className="row">
              <small className="inline">
                <ShieldCheck size={15} />
                {t('Local only · 10 MB', '本机解析 · 10 MB')}
              </small>
              {previous !== undefined && (
                <button className="link" onClick={() => load(previous, true)}>
                  <Undo2 size={14} />
                  {t('Undo load', '撤销载入')}
                </button>
              )}
            </div>
            {atomFile?.stripped && (
              <small>{t('Geometry only. Velocities omitted.', '仅导入几何结构，已略去速度。')}</small>
            )}
            {atomFile?.assumedSetting && (
              <small>
                {t(
                  'Symmetry expanded using the space group. Verify the setting and site count.',
                  '已按空间群展开对称位点，请核对晶轴设置和原子数。',
                )}
              </small>
            )}
          </section>
          <section className="card flow atom-source">
            <h3>
              <DatabaseIcon size={17} />
              {t('Structure library', '结构库')}
            </h3>
            <StructureLibrary load={load} />
          </section>
        </div>
        <section className="card flow atom-inspector">
          <div className="row atom-viewhead">
            <div>
              <h3>
                {cell ? displayFormula(atomFile?.displayFormula || cell.formula) : 'POSCAR'}
                {cell && (
                  <span>
                    {cell.sites.length} {t('sites', '个位点')}
                  </span>
                )}
              </h3>
              <small>{atomFile?.name || t('Cubic example · unrelaxed', '理想立方示例 · 未弛豫')}</small>
            </div>
            {cell && !cell.nonPeriodic && (
              <div className="inline">
                <button className="outline" onClick={() => save('POSCAR', directPOSCAR(cell))}>
                  <Download size={15} />
                  POSCAR
                </button>
                <button
                  className="outline"
                  onClick={() => {
                    setML(true)
                    setStage(1)
                  }}
                >
                  {t('ML potentials', '机器学习势')}
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    setML(false)
                    setStage(1)
                  }}
                >
                  {t('Set up VASP', '设置 VASP')}
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
          {cell?.nonPeriodic && (
            <small>
              {t(
                'View only. Supply a periodic lattice for space group and VASP inputs.',
                '仅供查看。分析空间群或生成 VASP 输入需要三维周期晶格。',
              )}
            </small>
          )}
          {cell ? (
            <AtomCrystal cell={cell} databaseGroup={atomFile?.databaseGroup} />
          ) : (
            <p role="alert">{atomMessage(error, t)}</p>
          )}
        </section>
      </div>
      <div hidden={stage !== 1}>
        {cell?.nonPeriodic ? (
          <section className="card flow">
            <h3>{t('A periodic lattice is required', '请先导入周期晶格')}</h3>
            <small>
              {t(
                'XYZ without a periodic lattice is for visualization only. Load a CIF, POSCAR or periodic extXYZ.',
                '无周期晶格的 XYZ 仅供可视化。请载入 CIF、POSCAR 或带周期晶格的 extXYZ。',
              )}
            </small>
            <button className="outline" onClick={() => setStage(0)}>
              {t('Choose a structure', '选择晶体结构')}
            </button>
          </section>
        ) : (
          <Inputs
            key={text}
            active={stage === 1}
            optics={optics}
            ml={ml}
            setML={setML}
            useGeometry={(next, show) => {
              load(next)
              if (show) setStage(0)
            }}
            onOpen={(file) => {
              if (file.name === 'CONTCAR') {
                setStage(0)
                upload([file])
              } else if (jobViewer.current?.(file)) setStage(2)
            }}
            cell={cell}
            text={text}
            source={atomFile?.source}
            next={() => setStage(2)}
          />
        )}
      </div>
      <div hidden={stage < 2}>
        <AtomResults
          jobViewer={jobViewer}
          mode={stage === 3 ? 'slme' : 'results'}
          onSlme={() => setStage(3)}
          onResults={() => setStage(2)}
          onStructure={(file) => {
            setStage(0)
            if (file instanceof File) upload([file])
          }}
          onOptics={() => {
            setML(false)
            setup((v) => v + 1)
            setStage(1)
          }}
        />
      </div>
    </div>
  )
}
