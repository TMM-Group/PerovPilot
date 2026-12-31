import React from 'react'
import { ArrowUp, ArrowDown, Trash2, Sun } from 'lucide-react'
import { usePP } from './util.js'
import { Fields, StackFields } from './DeviceExtras.jsx'
import { stackDefaults, geometryDefaults, layerPresets, layout } from './stack.js'
import { tandemDefaults } from './tandem.js'
import './device.css'

const area = ['area_cm2', 'Active area', '有效面积', 'cm²', 1e-5, 10000]
const doping = ['doping_cm3', 'Nᴅ − Nᴀ', '施主 − 受主', 'cm⁻³', -5e17, 5e17]
const alpha = ['alpha_cm', 'Absorption α', '吸收系数 α', 'cm⁻¹', 0, 5e5]
const layerFields = [
  ['thickness_nm', 'Thickness', '厚度', 'nm', 1, 200],
  ['mobility', 'Mobility', '迁移率', 'cm²/Vs', 0.001, 100],
  ['ec_shift', 'ΔE꜀', '导带偏移', 'eV', -0.3, 0.6],
  ['ev_shift', 'ΔEᵥ', '价带偏移', 'eV', -0.6, 0.3],
  ['epsilon_r', 'Permittivity εᵣ', '相对介电常数', '', 2, 80],
  ['lifetime_ns', 'Lifetime', '寿命', 'ns', 1, 2000],
  doping,
]
export const deviceDefaults = { ...stackDefaults, ...geometryDefaults, alpha_cm: 5e4, vmax: 1.3 }
export const tandemInputs = {
  ...tandemDefaults,
  top: { ...geometryDefaults, ...stackDefaults, ...tandemDefaults.top },
  bottom: { ...geometryDefaults, ...stackDefaults, ...tandemDefaults.bottom },
}

function numbers(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, ['side', 'architecture'].includes(k) ? v : Number(v)]),
  )
}
export function stackInput({ interlayers, vmax, ...fields }) {
  return { ...numbers(fields), interlayers: interlayers.map(numbers) }
}
export function tandemInput({ top, bottom, ...params }, connection) {
  return { ...numbers(params), connection, top: stackInput(top), bottom: stackInput(bottom) }
}

export function LayerBar({ layers }) {
  const { t } = usePP()
  return (
    <div className="device-strip">
      <div className="row">
        <span>
          <Sun size={15} /> {t('Light in', '入射光')} →
        </span>
        <span>{+layers.reduce((sum, l) => sum + Number(l.thickness_nm), 0).toFixed(3)} nm</span>
      </div>
      <div className="device-layers">
        {layers.map((l) => (
          <div
            key={l.label}
            className={
              l.label === 'PVK' ? 'active-film' : l.label === 'HTL' || l.side === 'p' ? 'p-film' : 'n-film'
            }
            style={{ flexGrow: Math.sqrt(Math.max(1, Number(l.thickness_nm))) }}
          >
            <b>{l.label}</b>
            <span>{+Number(l.thickness_nm).toPrecision(3)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Orientation({ value, change }) {
  const { t } = usePP()
  return (
    <label>
      {t('Junction from illuminated side', '从入光侧看结结构')}
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="pin">p-i-n · {t('inverted', '反式')} · HTL → ETL</option>
        <option value="nip">n-i-p · {t('regular', '正式')} · ETL → HTL</option>
      </select>
    </label>
  )
}

export function Structure({ data, update, showOrientation = true }) {
  const { t } = usePP()
  const { interlayers } = data
  const layers = layout(data)
  function change(next) {
    update({ ...data, interlayers: next })
  }
  function move(index, to) {
    const next = [...interlayers]
    next[index] = interlayers[to]
    next[to] = interlayers[index]
    change(next)
  }
  return (
    <>
      {showOrientation && (
        <Orientation value={data.architecture} change={(architecture) => update({ ...data, architecture })} />
      )}
      <LayerBar layers={layers} />
      <div className="device-add">
        {Object.entries(layerPresets).map(([key, layer], i) => (
          <button
            type="button"
            className="outline"
            key={key}
            disabled={interlayers.length >= 6}
            onClick={() => change([...interlayers, { ...layer }])}
          >
            + {[t('p layer', 'p 层'), t('Spacer', '缓冲层'), t('n layer', 'n 层')][i]}
          </button>
        ))}
      </div>
      {interlayers.length > 0 && (
        <small>
          {t(
            'Extra films are transparent. Band shifts are relative to PVK. Positive net doping means donors.',
            '附加层按透明薄膜处理。带边偏移以吸收层为基准，净掺杂为正代表施主。',
          )}
        </small>
      )}
      {layers.map((l, i) => {
        const k = l.index
        if (k == null) return null
        const patch = (layer) => change(interlayers.map((x, j) => (k === j ? layer : x)))
        return (
          <details key={k} open className="device-group">
            <summary>
              {l.label} · {l.thickness_nm} nm · ΔE꜀ {l.ec_shift} eV
            </summary>
            <div className="flow">
              <div className="row">
                <label>
                  {t('Side', '所在位置')}
                  <select value={l.side} onChange={(e) => patch({ ...interlayers[k], side: e.target.value })}>
                    <option value="p">{t('HTL side', '空穴层侧')}</option>
                    <option value="n">{t('ETL side', '电子层侧')}</option>
                  </select>
                </label>
                {[-1, 1].map((d, j) => (
                  <button
                    type="button"
                    className="icon"
                    key={d}
                    aria-label={j ? t('Move toward rear', '移向背面') : t('Move toward light', '移向入光面')}
                    disabled={layers[i + d].side !== l.side}
                    onClick={() => move(k, layers[i + d].index)}
                  >
                    {j ? <ArrowDown size={18} /> : <ArrowUp size={18} />}
                  </button>
                ))}
                <button
                  type="button"
                  className="icon"
                  aria-label={t('Remove layer', '移除层')}
                  onClick={() => change(interlayers.filter((_, j) => k !== j))}
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <Fields fields={layerFields} data={interlayers[k]} update={patch} />
            </div>
          </details>
        )
      })}
    </>
  )
}

export function OpticalFields({ data, update }) {
  const { t } = usePP()
  return (
    <>
      <Fields fields={[alpha, area, doping]} data={data} update={update} />
      <small>
        {t(
          'G is the volume average. α redistributes generation from the illuminated side. Set α = 0 for uniform generation. Positive doping adds donors.',
          '光生率 G 为体平均值。α 控制入光侧到背面的光生率分布，设为 0 时均匀。净掺杂为正代表施主。',
        )}
      </small>
    </>
  )
}

export function TandemFields({ data, update, connection, absorberFields }) {
  const { t } = usePP()
  const series = connection === '2T'
  function changeCell(key, p) {
    const next = { ...data, [key]: p }
    if (series) next.bottom = { ...next.bottom, architecture: next.top.architecture }
    update(next)
  }
  return (
    <>
      <small>
        {series
          ? t(
              'Series junctions share current. The interconnect transmits residual light and adds resistance.',
              '两结串联，同一电流流经两结。中间连接层透过剩余光，并引入串联电阻。',
            )
          : t(
              'Separate circuits track each cell’s maximum power. The bottom cell receives filtered light.',
              '两个独立电路分别跟踪各自的最大功率。底电池接收经过滤的光。',
            )}
      </small>
      <div className="device-interconnect">
        <Fields
          fields={[
            area,
            ['transmission', 'Interlayer T', '中间层透射率', '0–1', 0.001, 1],
            ...(series ? [['series_ohm_cm2', 'Interconnect R', '连接层电阻', 'Ω cm²', 0, 100]] : []),
          ]}
          data={data}
          update={update}
        />
      </div>
      {['top', 'bottom'].map((key, i) => {
        const p = data[key],
          put = (v) => changeCell(key, v)
        return (
          <section
            className="flow device-cell"
            key={key}
            aria-label={i ? t('Bottom cell', '底电池') : t('Top cell', '顶电池')}
          >
            <h3>{i ? t('Bottom cell', '底电池') : t('Top cell', '顶电池')}</h3>
            <Fields fields={absorberFields.slice(0, 2)} data={p} update={put} />
            <details className="device-group">
              <summary>
                {t('Layer stack and transport', '层结构与输运参数')} ·{' '}
                {p.architecture === 'pin' ? 'p-i-n' : 'n-i-p'}
              </summary>
              <div className="flow">
                <Structure data={p} update={put} showOrientation={!i || !series} />
                <Fields
                  fields={[
                    [...alpha.slice(0, 4), 1, 5e5],
                    absorberFields[3],
                    absorberFields[2],
                    absorberFields[5],
                    absorberFields[6],
                    doping,
                  ]}
                  data={p}
                  update={put}
                />
                <StackFields mode="stack" data={p} update={put} />
              </div>
            </details>
          </section>
        )
      })}
      <small>
        {t(
          'AM1.5G · 100 mW/cm². Use a wider top gap. Absorption is constant above each gap. Reflection and interference are omitted.',
          'AM1.5G · 100 mW/cm²。顶电池带隙需更宽。带隙以上取恒定吸收系数，忽略反射和干涉。',
        )}
      </small>
    </>
  )
}
