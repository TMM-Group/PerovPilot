import React, { useRef, useEffect } from 'react'
import { Sparkle, ArrowUpRight, RotateCcw } from 'lucide-react'
import { usePP } from './util.js'
import './messages.css'

export function Messages({ busy, pending, status, retry }) {
  const { turns, setTurns, visit, setAnalysisTab, t } = usePP()
  const container = useRef()
  useEffect(() => {
    const el = container.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns, busy])
  function go(page) {
    if (page === 'Analyst') setAnalysisTab(2)
    visit(page)
  }
  if (!turns.length && !busy) return null
  return (
    <div className="thread">
      <div className="row">
        <b>
          <Sparkle size={16} /> Pilot
        </b>
        <button className="link" disabled={busy} onClick={() => setTurns([])}>
          <RotateCcw size={14} />
          {t('Clear chat', '清空对话')}
        </button>
      </div>
      <div className="messages" ref={container} role="log" aria-live="polite">
        {turns.map((m, i) => (
          <article key={i}>
            <p className="question">{m.question}</p>
            <div className="answer-label">{m.source}</div>
            <p className="answer">{m.answer}</p>
            {m.warning && (
              <small className="warning">
                {m.warning}{' '}
                <button className="link" disabled={busy} onClick={() => retry(m.question)}>
                  {t('Edit and retry', '编辑后重试')}
                </button>
              </small>
            )}
            {!!m.evidence?.length && (
              <details className="grounding">
                <summary>
                  {t('Sources', '检索依据')} ·{' '}
                  {m.evidence
                    .map((d) => d.title)
                    .join(' · ')
                    .slice(0, 120)}
                </summary>
                {m.evidence.map((d, k) => (
                  <div key={k}>
                    <b>
                      [{k + 1}] {d.title}{' '}
                    </b>
                    {d.page && d.page !== 'Pilot' && (
                      <button className="link" onClick={() => go(d.page)}>
                        {d.page} <ArrowUpRight size={15} />
                      </button>
                    )}
                    {d.url && (
                      <a href={d.url} target="_blank" rel="noreferrer">
                        {' '}
                        ↗
                      </a>
                    )}
                    <p>{d.text}</p>
                  </div>
                ))}
              </details>
            )}
            {m.links?.map((l) => (
              <a key={l.url + l.label} target="_blank" rel="noreferrer" href={l.url}>
                {l.label} ↗{' '}
              </a>
            ))}
          </article>
        ))}
        {busy && (
          <article>
            <p className="question">{pending}</p>
            <span role="status">{status || t('Working…', '正在处理…')}</span>
          </article>
        )}
      </div>
    </div>
  )
}
export function transcript(turns) {
  const quote = (value) =>
    String(value)
      .split('\n')
      .map((x) => '    ' + x)
      .join('\n')
  return turns
    .map((m, i) =>
      [
        '## ' + (i + 1) + ' · Pilot',
        quote(m.question),
        quote(m.source + '\n' + m.answer),
        quote(m.warning || ''),
        ...(m.evidence || []).map((d) => quote(d.title + ' ' + (d.url || '') + '\n' + d.text)),
        ...(m.links || []).map((l) => quote(l.url)),
      ].join('\n\n'),
    )
    .join('\n\n')
}
