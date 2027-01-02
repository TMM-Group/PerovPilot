import React from 'react'
import { usePP } from './util.js'
import { potentialGuide, potentialSources } from './potentialSources.js'

export function PotentialReferences({ engine, hash, task }) {
  const { t } = usePP()
  const links = potentialSources(engine, hash, task)
  return (
    <details className="potential-references">
      <summary>{t('Methods & citations', '方法与引用')}</summary>
      <small>
        {engine === 'nep89'
          ? t(
              'NEP89 estimates energy and forces. Report the weight revision and the simulation settings. Check important predictions with DFT.',
              'NEP89 预测能量和受力。引用时请注明权重版本和模拟参数，关键预测请用 DFT 复核。',
            )
          : t(
              'For local single points, cite the calculator and the actual checkpoint, version and training data. Verify the origin of imported results.',
              '本机单点计算请注明计算器、实际权重版本和训练数据来源。外部导入的结果请核实所用方法。',
            )}
      </small>
      <small className="inline">
        {links.map(([label, url, title]) => (
          <a key={url} href={url} target="_blank" rel="noreferrer" title={title}>
            {label} ↗
          </a>
        ))}
        <a href={potentialGuide} target="_blank" rel="noreferrer">
          {t('Citation guide', '引用指南')} ↗
        </a>
      </small>
    </details>
  )
}

export default PotentialReferences
