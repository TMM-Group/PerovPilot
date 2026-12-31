import React, { useState } from 'react'
import { Download } from 'lucide-react'
import { Plot } from './visuals.jsx'
import { usePP, save, curveCSV } from './util.js'
import { LayerBar } from './DeviceStructures.jsx'

export function DeviceCurves({ s, view, standalone }) {
  const { t } = usePP()
  const tandem = !!s.subcells
  const [compare, setCompare] = useState(true)
  const area = s.parameters?.area_cm2
  const cells = s.subcells || [s]
  const twoTerminal = s.connection === '2T'
  const curves = [
    ...(twoTerminal ? [{ ...s, label: '2T', key: '2T' }] : []),
    ...cells.map((c, i) => ({
      ...c,
      label: tandem
        ? i
          ? t('Bottom', '底电池')
          : t('Top', '顶电池')
        : s.reverse
          ? t('Forward', '正扫')
          : c.model,
      key: tandem ? (i ? 'bottom' : 'top') : 'forward',
    })),
    ...(s.reverse ? [{ ...s.reverse, label: t('Reverse', '反扫'), key: 'reverse' }] : []),
  ]
  function download() {
    const rows = curves.flatMap((c) =>
      [...(c.reverse_bias || []), ...c.curve].map(({ v, j, top_v, bottom_v }) =>
        [c.key, area, v, j, area * j, area * j * v, top_v, bottom_v].join(','),
      ),
    )
    save(
      'PerovPilot-IV.csv',
      ['circuit,area_cm2,V,J_mA_cm2,I_mA,P_mW,top_bias_V,bottom_bias_V', ...rows].join('\n'),
      'text/csv;charset=utf-8',
    )
  }
  function downloadJV() {
    save('PerovPilot-JV.csv', curveCSV(s.curve), 'text/csv;charset=utf-8')
  }
  const m = s.metrics
  const available = compare ? curves : curves.slice(0, 1)
  const stats = [
    ...(tandem && !twoTerminal
      ? [
          [t('Top Pₘₐₓ', '顶电池 Pₘₐₓ'), +(area * cells[0].metrics.pmax).toPrecision(5), 'mW'],
          [t('Bottom Pₘₐₓ', '底电池 Pₘₐₓ'), +(area * cells[1].metrics.pmax).toPrecision(5), 'mW'],
          [t('Total Pₘₐₓ', '总 Pₘₐₓ'), +(area * m.pmax).toPrecision(5), 'mW'],
        ]
      : [
          ['Voc', m.voc.toFixed(3), 'V'],
          ['Jsc', m.jsc.toFixed(2), 'mA/cm²'],
          ['FF', m.ff.toFixed(2), '%'],
        ]),
    ['PCE', m.pce.toFixed(2), '%'],
  ]
  return (
    <>
      <dl className="device-metrics">
        {stats.map(([label, value, unit]) => (
          <div key={label}>
            <dt>
              {label === 'Voc' || label === 'Jsc' ? (
                <>
                  {label[0]}
                  <sub>{label.slice(1)}</sub>
                </>
              ) : (
                label
              )}{' '}
              <em>({unit})</em>
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="row device-toolbar">
        {twoTerminal || s.reverse ? (
          <label className="inline">
            <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
            {twoTerminal ? t('Show subcells', '显示子电池') : t('Show reverse scan', '显示反扫')}
          </label>
        ) : area ? (
          <small>
            {t('Area', '面积')} {area} cm²
            {!tandem && <> · Pₘₐₓ {+(area * m.pmax).toPrecision(5)} mW</>}
          </small>
        ) : (
          <small>
            MPP · {m.vmp.toFixed(3)} V · {m.jmp.toFixed(2)} mA/cm²
          </small>
        )}
        <button
          className="outline"
          onClick={area ? download : downloadJV}
          title={
            area
              ? t('Download all circuits', '下载全部电路曲线')
              : s.reverse
                ? t('Download forward J–V', '下载正扫 J–V')
                : t('Download CSV', '下载 CSV')
          }
        >
          <Download size={16} /> CSV
        </button>
      </div>
      <Plot
        key={view + compare}
        tall={standalone && !tandem}
        yLabel={view === 'i' ? 'I (mA)' : view === 'p' ? 'P (mW)' : 'J (mA cm⁻²)'}
        mpp={s.curve && view === 'j' ? m : null}
        series={available.map((c) => ({
          label: c.label,
          curve: c.curve.map(({ v, j }) => ({
            v,
            j: view === 'i' ? area * j : view === 'p' ? area * j * v : j,
          })),
        }))}
      />
      {m.warnings?.map((w) => (
        <small key={w}>{w}</small>
      ))}
      {s.reverse && (
        <small>
          {t('Metrics show the forward scan', '上方指标取自正扫')} · {t('Hysteresis', '迟滞')}{' '}
          {s.hysteresis.toFixed(3)}%
        </small>
      )}
      {tandem && !twoTerminal && (
        <small>
          {t(
            'Each circuit runs at its own MPP. The total is their power sum on one aperture. There is no shared voltage or current.',
            '两路电路各自工作在最大功率点，按同一入光面积加总功率。两路没有共用的端电压或电流。',
          )}
        </small>
      )}
      {twoTerminal && s.operating_point && <CurrentMatch s={s} />}
      {area && (
        <details className="device-group">
          <summary>
            {t('Circuit values', '电路参数')}
            {(twoTerminal || s.reverse) && (
              <>
                {' '}
                · {t('Area', '面积')} {area} cm² · Pₘₐₓ {+(m.pmax * area).toPrecision(5)} mW
              </>
            )}
          </summary>
          <div className="flow">
            <div className="tablewrap device-values">
              <table>
                <thead>
                  <tr>
                    <th>{t('Circuit', '电路')}</th>
                    <th>Voc (V)</th>
                    <th>Jsc (mA/cm²)</th>
                    <th>FF (%)</th>
                    <th>Vmp (V)</th>
                    <th>Imp (mA)</th>
                    <th>Pₘₐₓ (mW)</th>
                  </tr>
                </thead>
                <tbody>
                  {curves.map((c) => {
                    const m = c.metrics
                    return (
                      <tr key={c.key}>
                        <td>{curves.length === 1 ? t('Cell', '电池') : c.label}</td>
                        {[m.voc, m.jsc, m.ff, m.vmp, m.jmp * area, m.pmax * area].map((n, i) => (
                          <td key={i}>{+n.toPrecision(5)}</td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {s.curve && (
              <button type="button" className="link" onClick={downloadJV}>
                <Download size={15} />
                {s.reverse ? t('Forward J–V CSV', '正扫 J–V CSV') : t('Device J–V CSV', '器件 J–V CSV')}
              </button>
            )}
          </div>
        </details>
      )}
    </>
  )
}

function CurrentMatch({ s }) {
  const { t } = usePP()
  const { operating_point: op, subcells } = s
  return (
    <details className="device-group">
      <summary>
        {t('Series current matching', '串联电流匹配')} · ΔJsc = {s.mismatch_mA_cm2.toFixed(3)} mA/cm²
        {s.matched && (
          <span>
            {' '}
            · {t('Matched top thickness', '匹配后的顶电池厚度')} {s.parameters.top.thickness_nm}&nbsp;nm
          </span>
        )}
      </summary>
      <div className="flow">
        <small>
          {t('Lower Jsc', '较低短路电流')}{' '}
          {subcells[0].metrics.jsc < subcells[1].metrics.jsc ? t('Top', '顶电池') : t('Bottom', '底电池')} ·{' '}
          {t('At MPP both cells deliver', '最大功率点的共用电流密度')} {op.j.toFixed(3)} mA/cm². V ={' '}
          {op.top_v.toFixed(4)} + {op.bottom_v.toFixed(4)} −{' '}
          {((op.j * s.parameters.series_ohm_cm2) / 1000).toFixed(4)} = {op.v.toFixed(4)} V.{' '}
          {t(
            'The last term is the interconnect drop. The CSV includes modeled reverse bias, without breakdown.',
            '减项为连接层压降。CSV 包含反向偏压计算，忽略击穿。',
          )}
        </small>
      </div>
    </details>
  )
}

export function OpticalBalance({ s }) {
  const { t } = usePP()
  const { optics } = s
  const [a, b] = optics.absorbed_mW_cm2
  return (
    <>
      <h3>{t('Optical power balance', '光功率收支')} · AM1.5G</h3>
      <small>{optics.spectrum} · 100 mW/cm²</small>
      <div className="tablewrap device-values">
        <table>
          <thead>
            <tr>
              <th>{t('Path', '光路')}</th>
              <th>mW/cm²</th>
              <th>Jgen (mA/cm²)</th>
            </tr>
          </thead>
          <tbody>
            {[
              [t('Top absorption', '顶电池吸收'), a, optics.generated_mA_cm2[0]],
              [t('Interlayer loss', '中间层损耗'), optics.interconnect_loss_mW_cm2],
              [t('Bottom absorption', '底电池吸收'), b, optics.generated_mA_cm2[1]],
              [t('Transmission', '剩余透射'), optics.transmitted_mW_cm2],
            ].map(([label, w, j]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>{w.toFixed(3)}</td>
                <td>{j?.toFixed(3) ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          'Beer–Lambert absorption with a sharp band edge. Unity pair yield above the gap. No interference, radiative coupling or optical gain.',
          '带边陡变的比尔–朗伯吸收模型，每个带隙以上的吸收光子产生一对载流子。忽略干涉、辐射耦合和光学增益。',
        )}
      </small>
    </>
  )
}

export function Profile({ result }) {
  const { t } = usePP()
  const [cell, setCell] = useState(0)
  const s = result.subcells?.[cell] ?? result
  const label = result.subcells && (cell === 0 ? 'top' : 'bottom')
  const [profile, setProfile] = useState('phi')
  const specs = {
    phi: [t('Potential', '电势'), 'φ (V)', ['phi']],
    band: [t('Band edges', '带边'), 'E (eV)', ['ec', 'ev']],
    carriers: [t('Carriers', '载流子'), 'log₁₀ (cm⁻³)', ['n', 'p']],
    ...(s.layers
      ? {
          generation: [t('Generation', '光生率'), 'G (10²¹ cm⁻³ s⁻¹)', ['generation']],
          doping: [t('Net doping', '净掺杂'), 'Nᴅ − Nᴀ (10¹⁶ cm⁻³)', ['doping_cm3']],
        }
      : {}),
  }
  const [, axis, lines] = specs[profile] || specs.phi
  function download() {
    const headers = ['x_nm', 'phi_V', 'n_cm-3', 'p_cm-3', 'Ec_eV', 'Ev_eV']
    if (s.profile[0].layer) headers.push('layer', 'ion_initial_cm-3', 'ion_turn_cm-3', 'ion_end_cm-3')
    if (s.layers) headers.push('width_nm', 'net_doping_cm-3', 'generation_cm-3_s-1')
    const rows = s.profile.map((r, i) =>
      [
        r.x,
        r.phi,
        r.n,
        r.p,
        r.ec,
        r.ev,
        ...(r.layer ? [r.layer, r.ion, s.ion_turn?.[i], s.ion_end?.[i]] : []),
        ...(s.layers ? [r.width_nm, r.doping_cm3, r.generation] : []),
      ].join(','),
    )
    save(
      'PerovPilot-short-circuit' + (label ? '-' + label : '') + '.csv',
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8',
    )
  }
  return (
    <>
      <div className="row device-toolbar">
        <h3>
          {t('Short-circuit profile', '短路状态分布')}
          {s.series && <> · {s.parameters.thickness_nm} nm</>}
        </h3>
        <button className="outline" title={t('Download profile', '下载分布数据')} onClick={download}>
          <Download size={16} /> CSV
        </button>
      </div>
      <div className="row device-profile-controls">
        {result.subcells && (
          <div className="tabs" role="group" aria-label={t('Subcell', '子电池')}>
            {[t('Top cell', '顶电池'), t('Bottom cell', '底电池')].map((name, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={cell === i}
                className={cell === i ? 'selected' : ''}
                onClick={() => setCell(i)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <select
          aria-label={t('Profile quantity', '分布量')}
          value={profile}
          onChange={(e) => setProfile(e.target.value)}
        >
          {Object.entries(specs).map(([key, [name]]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {s.layers && <LayerBar layers={s.layers} />}
      <Plot
        key={profile + cell}
        xLabel="x (nm)"
        yLabel={axis}
        series={lines.map((k) => ({
          label: k,
          curve: s.profile.map((p) => ({
            v: p.x,
            j:
              profile === 'carriers'
                ? Math.log10(p[k])
                : k === 'generation'
                  ? p[k] / 1e21
                  : k === 'doping_cm3'
                    ? p[k] / 1e16
                    : p[k],
          })),
        }))}
      />
      <small>
        {s.model}. {t('Current variation', '电流守恒误差')} ≤ {s.current_error.toExponential(2)} mA/cm²
        {s.layers &&
          ' · ' +
            t('Net generation error', '净光生率积分误差') +
            ' ≤ ' +
            s.balance_error.toExponential(2) +
            ' mA/cm²'}
      </small>
    </>
  )
}
