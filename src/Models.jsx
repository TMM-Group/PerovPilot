import React, { useState } from 'react'
import { Download } from 'lucide-react'
import { save, usePP } from './util.js'
import { Plot } from './visuals.jsx'
const fmt = (x) => (Number.isFinite(x) ? String(+x.toPrecision(5)) : '—')
export const methods = {
  ridge: ['Ridge', '岭回归'],
  forest: ['Random forest', '随机森林'],
  boost: ['Gradient boosting', '梯度提升树'],
}

export function fieldName(h, t) {
  const labels = {
    batch: '批次',
    thickness_nm: '厚度 (nm)',
    temperature_K: '温度 (K)',
    Rs_ohm_cm2: '串联电阻 (Ω·cm²)',
    lifetime_ns: '寿命 (ns)',
    pin: 'p-i-n 结构',
    doi: '论文 DOI',
    TiO2_ETL: 'TiO₂ 电子传输层',
    SnO2_ETL: 'SnO₂ 电子传输层',
    PCBM_ETL: 'PCBM 电子传输层',
    Spiro_HTL: 'Spiro 空穴传输层',
    PTAA_HTL: 'PTAA 空穴传输层',
    NiO_HTL: 'NiO 空穴传输层',
  }
  return t(h, Object.hasOwn(labels, h) ? labels[h] : h)
}

export function Compare({ fits, index, setIndex }) {
  const { t } = usePP()
  return (
    <section className="card flow">
      <h3>{t('Model comparison', '模型对比')}</h3>
      <div className="tablewrap">
        <table className="model-results">
          <thead>
            <tr>
              <th>{t('Model', '模型')}</th>
              <th>MAE ↓</th>
              <th>RMSE</th>
              <th>R²</th>
            </tr>
          </thead>
          <tbody>
            {fits.map((f, i) => (
              <tr key={f.method} className={index === i ? 'active' : ''}>
                <td>
                  <button
                    type="button"
                    className="link"
                    aria-pressed={index === i}
                    onClick={() => setIndex(i)}
                  >
                    {t(...methods[f.method])}
                  </button>
                </td>
                <td>{fmt(f.mae)}</td>
                <td>{fmt(f.rmse)}</td>
                <td>{fmt(f.r2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          'Select a model to inspect it. Ranking uses MAE on the same folds. Confirm the selected model on independent data.',
          '点击模型查看详情。所有模型采用相同折分，按 MAE 排序。选定模型后仍需用独立数据验证。',
        )}
      </small>
    </section>
  )
}

export function Explain({ fit }) {
  const { t } = usePP()
  const [mode, setMode] = useState(-1)
  const { base, background, importance, samples } = fit.shap
  const sample = samples[mode]
  const values = importance.map((item) => {
    const i = fit.features.indexOf(item.feature)
    return { ...item, value: sample ? sample.values[i] : item.meanAbs, x: sample?.inputs[i] }
  })
  const max = Math.max(...values.map((x) => Math.abs(x.value))) || 1
  return (
    <section className="card flow">
      <div className="row">
        <h3>SHAP · {t(...methods[fit.method])}</h3>
        <button
          className="outline"
          onClick={() =>
            save(
              'SHAP-' + fit.method + '.json',
              JSON.stringify(
                {
                  target: fit.target,
                  method: fit.method,
                  features: fit.features,
                  ...fit.shap,
                },
                null,
                2,
              ),
              'application/json',
            )
          }
        >
          <Download size={15} />
          JSON
        </button>
      </div>
      <select
        value={mode}
        aria-label={t('Explanation', '解释范围')}
        onChange={(e) => setMode(+e.target.value)}
      >
        <option value="-1">{t('Global · mean |SHAP|', '全局 · 平均 |SHAP|')}</option>
        {samples.map((p, i) => (
          <option key={p.row} value={i}>
            {t('Record ', '样本 ')}
            {p.row} · {t('prediction', '预测')} {fmt(p.prediction)}
          </option>
        ))}
      </select>
      {sample && (
        <small>
          {t('Base', '基准值')} {fmt(base)} + Σ SHAP ({fmt(sample.prediction - base)}) ≈{' '}
          {fmt(sample.prediction)}
        </small>
      )}
      {values.map(({ feature, value, x }) => (
        <div className="shap-row" key={feature}>
          <span>
            {fieldName(feature, t)}
            {sample && ' = ' + fmt(x)}
          </span>
          <div>
            <i
              className={value < 0 ? 'negative' : ''}
              style={{ width: (Math.abs(value) / max) * 100 + '%' }}
            />
          </div>
          <span>
            {sample && value > 0 ? '+' : ''}
            {fmt(value)}
          </span>
        </div>
      ))}
      <small>
        {t(
          'Interventional SHAP on the full-data fit. Shown for ' +
            samples.length +
            ' records against ' +
            background +
            ' background records. Correlated features can give unrealistic combinations. Contributions do not imply causality.',
          '基于全数据重拟合模型的干预型 SHAP。展示 ' +
            samples.length +
            ' 个样本，采用 ' +
            background +
            ' 个背景样本。相关特征可能产生不真实的组合，贡献值不能解释为因果效应。',
        )}
      </small>
    </section>
  )
}

export function Residuals({ fit }) {
  const { t } = usePP()
  return (
    <section className="card flow">
      <h3>
        {t('Residual plot', '残差图')} · {t(...methods[fit.method])}
      </h3>
      <Plot
        scatter
        residual
        series={[{ curve: fit.predicted.map((v, i) => ({ v, j: fit.actual[i] - v })) }]}
        xLabel={t('Predicted', '预测值')}
        yLabel={t('Observed − predicted', '观测值 − 预测值')}
      />
      <small>
        {t(
          'Each point is a held-out prediction. Dashed line marks zero error.',
          '每个点对应一次折外预测，虚线表示误差为零。',
        )}
      </small>
    </section>
  )
}
