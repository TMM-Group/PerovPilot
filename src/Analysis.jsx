import React, { useState } from 'react'
import { Upload, Download } from 'lucide-react'
import { JV } from './visuals.jsx'
import Analyst from './Analyst.jsx'
import Atlas from './Atlas.jsx'
import { usePP, save, curveCSV } from './util.js'
import { baseline } from './pilot.js'
import { parseJV, metrics } from './analyst.js'
export default function Analysis() {
  const { t, notify, record, analysisTab, setAnalysisTab, measured, setMeasured, visit } = usePP()
  const [pin, setPin] = useState(measured?.metrics.pin || 100)
  async function read(file) {
    if (!file) return
    try {
      if (file.size > 8e6) throw Error('8 MB limit')
      const curve = parseJV(await file.text())
      setMeasured(
        record({
          title: file.name,
          kind: 'jv',
          curve,
          metrics: metrics(curve, +pin),
          model: 'Imported J–V · linear interpolation',
          parameters: { pin_mW_cm2: +pin },
        }),
      )
    } catch (e) {
      notify(e.message)
    }
  }
  function recalculate() {
    try {
      if (!(+pin > 0)) throw Error('Pin must be > 0.')
      setMeasured(
        record({ ...measured, metrics: metrics(measured.curve, +pin), parameters: { pin_mW_cm2: +pin } }),
      )
    } catch (e) {
      notify(e.message)
    }
  }
  const s = measured || baseline
  return (
    <div className="flow">
      <div className="tabs">
        {['J–V', t('Machine learning', '机器学习'), 'Perovskite Atlas'].map((a, i) => (
          <button key={a} className={i === analysisTab ? 'selected' : ''} onClick={() => setAnalysisTab(i)}>
            {a}
          </button>
        ))}
      </div>
      {analysisTab === 2 ? (
        <Atlas
          onCurve={(c) => {
            setMeasured(record(c))
            setPin(c.metrics.pin)
            setAnalysisTab(0)
          }}
        />
      ) : analysisTab === 1 ? (
        <Analyst />
      ) : (
        <div className="split">
          <div className="card flow">
            <h3>{t('Import a J–V scan', '导入 J–V 扫描')}</h3>
            <p>
              {t(
                'One monotonic sweep per file. Include both the short-circuit and open-circuit crossings.',
                '一个文件只放单方向的单调电压扫描，范围须覆盖短路和开路两个交点。',
              )}
            </p>
            <small>V, J · V / mA cm⁻²</small>
            <label>
              {t('Input power', '入射功率')} (mW/cm²)
              <input
                type="number"
                min="0.01"
                step="any"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
            </label>
            <label className="btn primary">
              <Upload size={16} />
              {t('Import CSV / TSV', '导入 CSV / TSV')}
              <input
                type="file"
                hidden
                accept=".csv,.tsv,.txt"
                onChange={(e) => {
                  read(e.target.files[0])
                  e.target.value = ''
                }}
              />
            </label>
            {measured && (
              <button className="outline" onClick={recalculate}>
                {t('Recalculate with new power', '按新功率重新计算')}
              </button>
            )}
            <button className="link" onClick={() => save('sample-JV.csv', curveCSV(baseline.curve))}>
              <Download size={16} />
              {t('Download synthetic example', '下载模拟示例')}
            </button>
            <button className="link" onClick={() => setAnalysisTab(2)}>
              {t('Browse Atlas data', '浏览 Atlas 数据')} ↗
            </button>
            {measured && (
              <button className="outline" onClick={() => visit('Device')}>
                {t('Fit this scan in Device', '在器件仿真中拟合这条曲线')}
              </button>
            )}
          </div>
          <div className="flow">
            <div className="row">
              <b>{measured ? s.title : t('Baseline cell', '基准器件')}</b>
              <span className="badge">{measured ? t('IMPORTED', '已导入') : t('DEMO', '示例')}</span>
            </div>
            <JV s={s} />
            {s.description && <small>{s.description}</small>}
            <small>
              Vmp {s.metrics.vmp.toFixed(4)} V · Jmp {s.metrics.jmp.toFixed(3)} mA/cm² · Pin {s.metrics.pin}{' '}
              mW/cm²
            </small>
          </div>
        </div>
      )}
    </div>
  )
}
