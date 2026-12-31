import React from 'react'
import { ArrowUpRight, Download, RotateCw, Upload } from 'lucide-react'
import { usePP, save } from './util.js'
import { analyzePOSCAR, examplePOSCAR, parseEIGENVAL, vaspInputs } from './atom.js'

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

export default function Atom() {
  const { t, record, notify, atomFile, setAtomFile, sendGap } = usePP()
  const [mode, setMode] = React.useState('static')
  const [encut, setEncut] = React.useState('520')
  const [spacing, setSpacing] = React.useState('0.18')
  const [draft, setDraft] = React.useState(null)
  const [bands, setBands] = React.useState(null)
  const poscar = React.useRef(null),
    eigenval = React.useRef(null)
  const text = atomFile?.text ?? examplePOSCAR
  const { cell, error } = React.useMemo(() => {
    try {
      return { cell: analyzePOSCAR(text) }
    } catch (e) {
      return { error: e.message }
    }
  }, [text])

  function updateFile(next) {
    setAtomFile(next)
    setBands(null)
    setDraft(null)
  }
  async function load(event, isBands) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (isBands) setBands(null)
    try {
      if (file.size > (isBands ? 40 : 10) * 1e6)
        throw Error(t('File too large. Limit in MB', '文件大小超过上限，单位 MB') + ' ' + (isBands ? 40 : 10))
      const content = await file.text()
      if (!isBands) return updateFile({ text: content, name: file.name })
      const gap = parseEIGENVAL(content)
      setBands({ ...gap, name: file.name })
      record({
        kind: 'atom',
        title: file.name,
        model: 'VASP EIGENVAL',
        parameters: gap,
        description: t('Sampled Kohn–Sham gap', '采样点 Kohn–Sham 带隙') + ' ' + gap.gap.toFixed(4) + ' eV',
      })
    } catch (e) {
      notify(e.message)
    }
  }
  function generate() {
    try {
      const settings = { mode, encut: Number(encut), kspacing: Number(spacing) }
      const files = vaspInputs(text, settings)
      setDraft({ files, text, mode, encut, spacing })
      record({
        kind: 'atom',
        title: cell.formula + ' · ' + (mode === 'static' ? t('Static', '静态') : t('Relaxation', '弛豫')),
        model: 'VASP input draft',
        parameters: {
          ...settings,
          formula: cell.formula,
          volume: cell.volume,
          lengths: cell.lengths,
          angles: cell.angles,
          grid: files.KPOINTS.split('\n')[3],
        },
        description: t(
          'PBE input draft. Supply matching POTCAR and test convergence.',
          'PBE 输入草稿。需补充匹配的 POTCAR 并检验收敛性。',
        ),
      })
    } catch (e) {
      notify(e.message)
    }
  }
  const validDraft =
    draft && draft.text === text && draft.encut === encut && draft.mode === mode && draft.spacing === spacing
  const canSend = bands && bands.gap >= 1 && bands.gap <= 2.3
  return (
    <div className="split">
      <section className="card flow">
        <div className="row">
          <h3>{t('Crystal structure', '晶体结构')}</h3>
          <button className="link" onClick={() => updateFile(null)}>
            {t('Load example', '载入示例')}
          </button>
        </div>
        <button className="outline full" onClick={() => poscar.current.click()}>
          <Upload size={16} />
          {t('Open POSCAR', '导入 POSCAR')}
        </button>
        <input hidden ref={poscar} type="file" aria-label="POSCAR" onChange={(e) => load(e, false)} />
        <label>
          {atomFile?.name || t('Illustrative cubic CsPbI₃ · unrelaxed', '理想立方 CsPbI₃ 示例 · 未弛豫')}
          <textarea
            rows={12}
            spellCheck={false}
            value={text}
            aria-label={t('POSCAR text', 'POSCAR 文本')}
            onChange={(e) => updateFile({ text: e.target.value, name: 'POSCAR' })}
          />
        </label>
        <label>
          {t('VASP calculation', 'VASP 计算类型')}
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="static">{t('Static energy', '静态能量')}</option>
            <option value="relax">{t('Fixed-cell relaxation', '固定晶胞弛豫')}</option>
          </select>
        </label>
        <div className="formgrid">
          <label>
            ENCUT (eV)
            <input
              type="number"
              min="1"
              step="any"
              value={encut}
              onChange={(e) => setEncut(e.target.value)}
            />
          </label>
          <label>
            {t('Spacing', 'k 点间距')} (Å⁻¹)
            <input
              type="number"
              min="0"
              step=".01"
              value={spacing}
              onChange={(e) => setSpacing(e.target.value)}
            />
          </label>
        </div>
        <button className="primary full" disabled={!cell} onClick={generate}>
          {t('Generate VASP inputs', '生成 VASP 输入文件')}
        </button>
        {validDraft && (
          <div className="flow">
            <b>Γ · {draft.files.KPOINTS.split('\n')[3].replaceAll(' ', ' × ')}</b>
            <div className="inline">
              {Object.entries(draft.files).map(([name, file]) => (
                <button key={name} className="outline" onClick={() => save(name, file)}>
                  <Download size={15} />
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        <small className="muted">
          {t(
            'Nonmagnetic PBE draft without SOC. Supply a licensed POTCAR and check convergence before running VASP.',
            '非磁性 PBE 草稿，未含 SOC。运行 VASP 前需自备授权 POTCAR 并检验收敛性。',
          )}
        </small>
      </section>
      <div className="flow">
        <section className="card flow">
          {cell ? (
            <UnitCell cell={cell} />
          ) : (
            <p role="alert">
              {t('Check the POSCAR format.', '请检查 POSCAR 格式。')} {error}
            </p>
          )}
        </section>
        <section className="card flow">
          <div className="inline">
            <h3>{t('Bandgap from EIGENVAL', '从 EIGENVAL 提取带隙')}</h3>
            <button className="outline" onClick={() => eigenval.current.click()}>
              <Upload size={16} />
              {t('Open EIGENVAL', '导入 EIGENVAL')}
            </button>
            <input ref={eigenval} hidden type="file" aria-label="EIGENVAL" onChange={(e) => load(e, true)} />
          </div>
          <small className="muted">
            {t(
              'Static nonmagnetic insulators only, with 2/0 occupations. Check k-point sampling and SOC separately.',
              '仅支持静态非磁绝缘体，占据数为 2 或 0。请另行核对 k 点采样和 SOC 效应。',
            )}
          </small>
          {bands && (
            <>
              <b>
                {bands.name} · {bands.gap.toFixed(4)} eV ·{' '}
                {bands.direct ? t('Direct', '直接') : t('Indirect', '间接')}
              </b>
              <div className="tablewrap">
                <table>
                  <tbody>
                    <tr>
                      <th>{t('Direct gap', '直接带隙')}</th>
                      <td>{bands.directGap.toFixed(4)} eV</td>
                    </tr>
                    <tr>
                      <th>VBM</th>
                      <td>
                        {bands.vbm.toFixed(4)} eV · k ({point(bands.kVbm)})
                      </td>
                    </tr>
                    <tr>
                      <th>CBM</th>
                      <td>
                        {bands.cbm.toFixed(4)} eV · k ({point(bands.kCbm)})
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <small className="muted">
                {canSend
                  ? t(
                      'Use this sampled gap as an uncalibrated device assumption.',
                      '作为待校准的器件模拟参数使用。',
                    )
                  : t('Outside the Device range of 1.0–2.3 eV.', '超出 Device 支持的 1.0–2.3 eV 范围。')}
              </small>
              <button disabled={!canSend} className="primary" onClick={() => sendGap(bands.gap)}>
                {t('Use gap in Device', '将带隙传给 Device')} <ArrowUpRight size={16} />
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
