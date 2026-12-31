import React from 'react'
import { Download, Play, Upload } from 'lucide-react'
import { usePP, save } from './util.js'
import { Plot } from './visuals.jsx'
import { csvHeaders, demoCSV, trainCSV } from './analyst.js'

const demo = { text: demoCSV(), name: 'PerovPilot-synthetic.csv' }
const csvType = 'text/csv;charset=utf-8'
const displayNumber = (x) => (Number.isFinite(x) ? String(+x.toPrecision(5)) : '—')
const defaultGroup = /^(?:batch|study|paper|publication|source|doi|group|批次|文献|来源)(?:[ _-]?id|编号)?$/i
const identifier =
  /^(?:id|index|sample|device|name|material|formula|date|样品|器件|组分|材料|日期)(?:[ _-]?id|编号)?$/i

function configure(file) {
  const headers = csvHeaders(file.text)
  const target = headers.find((h) => /^(?:pce\b|pce_|efficiency|转换效率|效率)/i.test(h)) || headers.at(-1)
  const group = headers.length > 2 ? headers.find((h) => h !== target && defaultGroup.test(h)) || '' : ''
  const features = headers
    .filter(
      (h) =>
        h !== target &&
        h !== group &&
        !identifier.test(h) &&
        !defaultGroup.test(h) &&
        !/^(?:v_?oc|j_?sc|ff|p_?max|fill.?factor)(?:\b|_)/i.test(h),
    )
    .slice(0, 24)
  return { headers, target, group, features, folds: 5, lambda: '1' }
}

function runModel(file, settings) {
  const { target, features, group, folds, lambda } = settings
  return trainCSV(file.text, target, features, { group, folds, lambda: Number(lambda) })
}

function exportPredictions(fit) {
  // Numeric fields only, so a label imported from a spreadsheet cannot become a formula.
  const lines = fit.actual.map((v, i) => [i + 1, v, fit.predicted[i], v - fit.predicted[i]].join(','))
  save(
    'PerovPilot-predictions.csv',
    ['record,observed,out_of_fold_prediction,residual', ...lines].join('\n'),
    csvType,
  )
}

function FitResult({ fit }) {
  const { t } = usePP()
  const zhWarnings = {
    'Row-wise validation. Group related devices by study or batch to avoid leakage.':
      '当前按行拆分。来自同一论文或批次的样品宜分组验证，以减少数据泄漏。',
    'Constant target. R² is undefined.': '目标值全部相同，无法计算 R²。',
    'Constant features receive zero weight.': '恒定特征的权重设为零。',
    'Measured outputs may reveal the target directly. Review features for leakage.':
      '所选实测性能可能直接决定预测目标，请排查数据泄漏。',
  }
  if (!fit)
    return (
      <section className="card flow">
        <h3>{t('Cross-validation', '交叉验证')}</h3>
        <p className="muted">
          {t(
            'Select a numeric target and features, then train. Group repeated measurements by study or batch to keep them in one fold.',
            '选择数值型目标和特征后开始训练。可按论文或批次分组，让相关测量数据保留在同一折内。',
          )}
        </p>
      </section>
    )
  return (
    <div className="flow">
      <section className="card flow">
        <div className="row">
          <h3>
            {t('Held-out predictions', '折外预测')} · {fit.target}
          </h3>
          <button type="button" className="outline" onClick={() => exportPredictions(fit)}>
            <Download size={16} /> CSV
          </button>
        </div>
        <div className="stats">
          <span>
            <b>R²</b> {displayNumber(fit.r2)}
          </span>
          <span>
            <b>MAE</b> {displayNumber(fit.mae)}
          </span>
          <span>
            <b>RMSE</b> {displayNumber(fit.rmse)}
          </span>
          <span>
            <b>n</b> {fit.n}
          </span>
        </div>
        <Plot
          scatter
          series={[{ curve: fit.actual.map((v, i) => ({ v, j: fit.predicted[i] })) }]}
          xLabel={t('Observed', '观测值')}
          yLabel={t('Predicted', '预测值')}
        />
        <small className="muted">
          {fit.folds}
          {t('-fold validation', ' 折交叉验证')}
          {fit.group && t(' grouped by ', '，分组列为 ') + fit.group}
          {t('. Scaling is fitted on each training fold.', '。仅用各折训练集拟合标准化参数。')}
          {fit.n > 2500 && t(' Only a subset is plotted.', ' 图中仅展示部分样本。')}
        </small>
        {fit.warnings.map((w) => (
          <small key={w}>{t(w, zhWarnings[w] || w)}</small>
        ))}
      </section>
      <section className="card flow">
        <div className="row">
          <h3>{t('Full-data coefficients', '全数据拟合系数')}</h3>
          <span className="muted">λ = {fit.lambda}</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{t('Feature', '特征')}</th>
                <th>{t('Per unit', '原始单位系数')}</th>
                <th>{t('Per SD', '每个标准差')}</th>
              </tr>
            </thead>
            <tbody>
              {fit.coefficients.map((c) => (
                <tr key={c.feature}>
                  <td>{c.feature}</td>
                  <td>{displayNumber(c.value)}</td>
                  <td>{displayNumber(c.standardized)}</td>
                </tr>
              ))}
              <tr>
                <td>{t('Intercept', '截距')}</td>
                <td>{displayNumber(fit.intercept)}</td>
                <td>—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export default function Analyst() {
  const { t, record, notify, mlFile, setMlFile } = usePP()
  const file = mlFile || demo
  const input = React.useRef()
  const [busy, setBusy] = React.useState(false)
  const [config, setConfig] = React.useState(null)
  const [result, setResult] = React.useState(null)
  const initial = React.useMemo(() => {
    try {
      const settings = configure(file)
      return { settings, fit: file === demo ? runModel(file, settings) : null }
    } catch (e) {
      return { error: e.message }
    }
  }, [file])
  const s = config?.file === file ? config.settings : initial.settings
  const fit = result?.file === file ? result.fit : initial.fit

  function update(patch) {
    setConfig({ file, settings: { ...s, ...patch } })
    setResult({ file, fit: null })
  }
  function reset() {
    setMlFile(null)
    setConfig(null)
    setResult(null)
  }
  async function upload(event) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    setBusy(true)
    try {
      if (selected.size > 8_000_000) throw Error(t('Use a CSV under 8 MB.', '请选择小于 8 MB 的 CSV。'))
      const next = { text: await selected.text(), name: selected.name }
      configure(next)
      setMlFile(next)
      setConfig(null)
      setResult(null)
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  function train(event) {
    event.preventDefault()
    try {
      const next = runModel(file, s)
      setResult({ file, fit: next })
      const description = file === demo ? t('Synthetic demonstration data', '合成演示数据') : file.name
      record({
        title: t('Ridge regression', '岭回归') + ' · ' + s.target,
        kind: 'ml',
        model: 'Ridge regression',
        fit: next,
        parameters: {
          file: file.name,
          target: s.target,
          features: s.features,
          group: s.group,
          folds: next.folds,
          lambda: next.lambda,
        },
        description,
      })
    } catch (e) {
      notify(e.message)
    }
  }
  const candidates = s?.headers.filter((h) => h !== s.target && h !== s.group) || []
  return (
    <div className="split">
      <form className="card flow" onSubmit={train}>
        <div className="row">
          <h3>{t('Ridge regression', '岭回归')}</h3>
          {!mlFile && <span className="badge">{t('Synthetic data', '合成数据')}</span>}
        </div>
        <div className="inline">
          <input type="file" hidden ref={input} accept=".csv,.tsv,.txt" onChange={upload} />
          <button type="button" className="outline" onClick={() => input.current.click()} disabled={busy}>
            <Upload size={16} />
            {t('Import CSV', '导入 CSV')}
          </button>
          <button type="button" className="link" disabled={busy} onClick={reset}>
            {t('Load demo', '载入示例')}
          </button>
          <button type="button" className="link" onClick={() => save(demo.name, demo.text, csvType)}>
            {t('Template', '下载模板')}
          </button>
        </div>
        <small className="muted">{file.name}</small>
        {initial.error ? (
          <p role="alert">{initial.error}</p>
        ) : (
          <>
            <label>
              {t('Target', '目标列')}
              <select
                value={s.target}
                onChange={(e) =>
                  update({ target: e.target.value, features: s.features.filter((h) => h !== e.target.value) })
                }
              >
                {s.headers
                  .filter((h) => h !== s.group)
                  .map((h) => (
                    <option key={h}>{h}</option>
                  ))}
              </select>
            </label>
            <label>
              {t('Group by', '分组列')}
              <select
                value={s.group}
                onChange={(e) =>
                  update({ group: e.target.value, features: s.features.filter((h) => h !== e.target.value) })
                }
              >
                <option value="">{t('None · split rows', '不分组 · 按行拆分')}</option>
                {s.headers
                  .filter((h) => h !== s.target)
                  .map((h) => (
                    <option key={h}>{h}</option>
                  ))}
              </select>
            </label>
            <div className="row">
              <strong>
                {t('Features', '输入特征')} · {s.features.length}
              </strong>
              <button
                type="button"
                className="link"
                onClick={() => update({ features: s.features.length ? [] : candidates.slice(0, 24) })}
              >
                {s.features.length
                  ? t('Clear', '清空')
                  : candidates.length > 24
                    ? t('First 24', '前 24 项')
                    : t('Select all', '全选')}
              </button>
            </div>
            <div className="flow" role="group" aria-label={t('Features', '输入特征')}>
              {candidates.map((h) => (
                <label key={h} className="inline">
                  <input
                    type="checkbox"
                    checked={s.features.includes(h)}
                    disabled={!s.features.includes(h) && s.features.length >= 24}
                    onChange={(e) =>
                      update({
                        features: e.target.checked ? [...s.features, h] : s.features.filter((x) => x !== h),
                      })
                    }
                  />
                  {h}
                </label>
              ))}
            </div>
            <div className="row">
              <label>
                {t('Folds', '折数')}
                <select value={s.folds} onChange={(e) => update({ folds: Number(e.target.value) })}>
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('Penalty λ', '正则系数 λ')}
                <input
                  type="number"
                  min="0.000001"
                  max="1000000"
                  step="any"
                  required
                  value={s.lambda}
                  onChange={(e) => update({ lambda: e.target.value })}
                />
              </label>
            </div>
            <button className="primary full" disabled={busy || !s.features.length}>
              <Play size={16} />
              {t('Train model', '训练模型')}
            </button>
          </>
        )}
      </form>
      <FitResult fit={fit} />
    </div>
  )
}
