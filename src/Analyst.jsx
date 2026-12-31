import React from 'react'
import { Download, Play, Upload } from 'lucide-react'
import { usePP, save } from './util.js'
import { Plot } from './visuals.jsx'
import { trainingDefaults, demoCSV, compareCSV, analysisError } from './analyst.js'
import MLWorker from './ml.worker.js?worker&inline'
import { Compare, Explain, Residuals, methods, fieldName } from './Models.jsx'
import './data.css'

const demo = { text: demoCSV(), name: 'PerovPilot-synthetic.csv' }
const csvType = 'text/csv;charset=utf-8'
const displayNumber = (x) => (Number.isFinite(x) ? String(+x.toPrecision(5)) : '—')
function configure(file) {
  return trainingDefaults(file.text)
}
function runModel(file, s) {
  return compareCSV(file.text, s.target, s.features, s)
}
function exportPredictions(fit, ids) {
  // Export numeric columns and sanitized dataset IDs only.
  const lines = fit.actual.map((v, i) =>
    [
      i + 1,
      ...(ids
        ? [
            String(ids[i])
              .replace(/[^A-Za-z0-9_-]/g, '')
              .replace(/^-+/, ''),
          ]
        : []),
      v,
      fit.predicted[i],
      v - fit.predicted[i],
    ].join(','),
  )
  save(
    'PerovPilot-predictions.csv',
    ['record,' + (ids ? 'atlas_id,' : '') + 'observed,out_of_fold_prediction,residual', ...lines].join('\n'),
    csvType,
  )
}

function FitResult({ fit, ids }) {
  const [panel, select] = React.useState(0)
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
    <div className="flow data-ml-results">
      <div className="data-subnav">
        {[
          t('Predictions', '预测结果'),
          t('Residuals', '残差图'),
          'SHAP',
          ...(fit.coefficients ? [t('Coefficients', '拟合系数')] : []),
        ].map((name, i) => (
          <button type="button" key={i} aria-pressed={panel === i} onClick={() => select(i)}>
            {name}
          </button>
        ))}
      </div>
      {panel === 0 && (
        <section className="card flow">
          <div className="row">
            <h3>
              {t('Held-out predictions', '折外预测')} · {fieldName(fit.target, t)} ·{' '}
              {t(...methods[fit.method])}
            </h3>
            <button type="button" className="outline" onClick={() => exportPredictions(fit, ids)}>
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
            {fit.group && t(' grouped by ', '，分组列为 ') + fieldName(fit.group, t)}
            {fit.method === 'ridge'
              ? t('. Scaling is fitted on each training fold.', '。仅用各折训练集拟合标准化参数。')
              : t('.', '。')}
            {fit.n > 2500 && t(' Only a subset is plotted.', ' 图中仅展示部分样本。')}
          </small>

          {fit.warnings.map((w) => (
            <small key={w}>{t(w, zhWarnings[w] || w)}</small>
          ))}
        </section>
      )}
      {panel === 1 && <Residuals fit={fit} />}
      {panel === 2 && <Explain key={fit.method} fit={fit} />}
      {panel === 3 && fit.coefficients && (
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
                    <td title={c.feature}>{fieldName(c.feature, t)}</td>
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
      )}
    </div>
  )
}

export default function Analyst() {
  const { t, record, notify, mlFile, setMlFile } = usePP()
  const file = mlFile || demo
  const input = React.useRef()
  const [busy, setBusy] = React.useState(false)
  const worker = React.useRef(null)
  React.useEffect(() => () => worker.current?.terminate(), [])
  const [index, setIndex] = React.useState(0)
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
  const fits = result?.file === file ? result.fit : initial.fit
  const fit = fits?.[index] || fits?.[0]

  function update(patch) {
    setConfig({ file, settings: { ...s, ...patch } })
    setResult({ file, fit: null })
  }
  function reset() {
    setIndex(0)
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
      notify(analysisError(e.message, t))
    } finally {
      setBusy(false)
    }
  }
  function train(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    function done() {
      worker.current?.terminate()
      worker.current = null
      setBusy(false)
    }
    try {
      worker.current = new MLWorker()
      worker.current.onerror = () => {
        done()
        notify(t('Training worker failed.', '训练进程失败。'))
      }
      worker.current.onmessage = ({ data }) => {
        done()
        if (data.error) {
          notify(analysisError(data.error, t))
          return
        }
        const [best] = data.fits
        setIndex(0)
        setResult({ file, fit: data.fits })
        const leaderboard = data.fits.map(({ method, r2, mae, rmse }) => ({ method, r2, mae, rmse }))
        // Bound study history. All held-out predictions remain downloadable on this page.
        const stride = Math.ceil(best.n / 2500)
        const kept = (_, i) => i % stride === 0
        const summary = {
          ...best,
          actual: best.actual.filter(kept),
          predicted: best.predicted.filter(kept),
          shap: { ...best.shap, samples: best.shap.samples.slice(0, 3) },
          leaderboard,
          plotStride: stride,
        }
        record({
          title: t('Model comparison', '模型对比') + ' · ' + s.target,
          kind: 'ml',
          model: methods[best.method][0],
          fit: summary,
          parameters: {
            file: file.name,
            target: s.target,
            features: s.features,
            group: s.group,
            folds: best.folds,
            lambda: Number(s.lambda),
            atlasSHA256: file.manifest,
            query: file.query,
            architecture: file.arch,
            linkedDOI: file.linked,
          },
          description:
            (file === demo ? t('Synthetic demonstration data', '合成演示数据') : file.name) +
            t(
              ' · Lowest validation MAE. History retains up to three SHAP examples.',
              ' · 验证 MAE 最小的模型。历史记录最多保留三个 SHAP 示例。',
            ),
        })
      }
      worker.current.postMessage({ text: file.text, settings: { ...s, lambda: Number(s.lambda) } })
    } catch (e) {
      done()
      notify(analysisError(e.message, t))
    }
  }
  const candidates = s?.headers.filter((h) => h !== s.target && h !== s.group) || []
  return (
    <div className="split data-split ml-split">
      <form className="card flow" onSubmit={train}>
        <fieldset className="ml-fields flow" disabled={busy}>
          <div className="row">
            <h3>{t('Train & compare', '多模型训练')}</h3>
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
          {file.ids && (
            <small>
              {t(
                'Binary labels inferred from the architecture, absorber and transport layers. A zero means the token was absent from the label. DOI groups papers.',
                '特征取自结构、组分与传输层标签。0 表示未匹配到该关键词。按论文 DOI 分组。',
              )}
            </small>
          )}
          {initial.error ? (
            <p role="alert">{analysisError(initial.error, t)}</p>
          ) : (
            <>
              <div className="formgrid">
                <label>
                  {t('Target', '目标列')}
                  <select
                    value={s.target}
                    onChange={(e) =>
                      update({
                        target: e.target.value,
                        features: s.features.filter((h) => h !== e.target.value),
                      })
                    }
                  >
                    {s.headers
                      .filter((h) => h !== s.group)
                      .map((h) => (
                        <option key={h} value={h}>
                          {fieldName(h, t)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {t('Group by', '分组列')}
                  <select
                    value={s.group}
                    onChange={(e) =>
                      update({
                        group: e.target.value,
                        features: s.features.filter((h) => h !== e.target.value),
                      })
                    }
                  >
                    <option value="">{t('None · split rows', '不分组 · 按行拆分')}</option>
                    {s.headers
                      .filter((h) => h !== s.target)
                      .map((h) => (
                        <option key={h} value={h}>
                          {fieldName(h, t)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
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
                    <span title={h}>{fieldName(h, t)}</span>
                  </label>
                ))}
              </div>
              <div className="formgrid">
                <label>
                  {t('Folds', '折数')}
                  <select value={s.folds} onChange={(e) => update({ folds: Number(e.target.value) })}>
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('Ridge penalty λ', '岭回归系数 λ')}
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
                {busy ? t('Working…', '运行中…') : t('Train 3 models', '训练 3 个模型')}
              </button>
            </>
          )}
        </fieldset>
        {busy && worker.current && (
          <button
            type="button"
            className="outline"
            onClick={() => {
              worker.current.terminate()
              worker.current = null
              setBusy(false)
            }}
          >
            {t('Cancel training', '取消训练')}
          </button>
        )}
      </form>
      <div className="flow card ml-preview">
        {fits && <Compare fits={fits} index={index} setIndex={setIndex} />}
        <FitResult key={file.name + fit?.method} fit={fit} ids={file.ids} />
      </div>
    </div>
  )
}
