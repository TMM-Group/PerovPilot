import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ArrowUp,
  Square,
  Paperclip,
  Globe2,
  ChevronRight,
  Check,
  Copy,
  ArrowDown,
  FileText,
  X,
  Layers3,
  ChartColumn,
  Atom,
  BookOpen,
} from 'lucide-react'
import { Logo } from './visuals.jsx'
import { usePP } from './util.js'
import { messageAgent, agentName } from './dialogs.js'
import './messages.css'

function format(text) {
  return text
    .split(/(\*\*[^*\n]+\*\*|\*[^* \n][^*\n]*\*|`[^`\n]+`)/g)
    .map((s, i) =>
      s.startsWith('**') && s.endsWith('**') ? (
        <strong key={i}>{s.slice(2, -2)}</strong>
      ) : s.startsWith('*') && s.endsWith('*') && s.length > 2 ? (
        <em key={i}>{s.slice(1, -1)}</em>
      ) : s.startsWith('`') && s.endsWith('`') ? (
        <code key={i}>{s.slice(1, -1)}</code>
      ) : (
        s
      ),
    )
}
// Render generated text as React text nodes only. Never execute provider HTML.
function RichText({ text }) {
  const lines = text.split('\n'),
    out = []
  const cells = (l) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((x) => x.trim())
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) continue
    if (l.includes('|') && /^[\s|:-]*---[\s|:-]*$/.test(lines[i + 1] || '')) {
      const head = cells(l),
        rows = []
      i++
      while (lines[i + 1]?.includes('|')) rows.push(cells(lines[++i]))
      out.push(
        <div className="chat-table" key={i}>
          <table>
            <thead>
              <tr>
                {head.map((v, j) => (
                  <th key={j}>{format(v)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  {r.map((v, j) => (
                    <td key={j}>{format(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
    } else if (/^#{1,5} /.test(l)) out.push(<h4 key={i}>{format(l.replace(/^#+ /, ''))}</h4>)
    else if (/^[-*] /.test(l))
      out.push(
        <div className="answer-point" key={i}>
          {format(l.slice(2))}
        </div>,
      )
    else out.push(<p key={i}>{format(l)}</p>)
  }
  return out
}
function Stats({ data }) {
  const { t } = usePP()
  const { metric, conditions, summary } = data
  const rows = [
    [t('Records', '器件记录'), 'count'],
    [t('Valid', '有效数据') + ' ' + metric, 'valid'],
    [t('Median', '中位数'), 'mid'],
    [t('Mean', '平均值'), 'mean'],
    [t('Range', '范围'), 'range'],
    [data.lowest ? t('Lowest record', '最低值记录') : t('Highest record', '最高值记录'), 'id'],
    [t('Absorber', '吸收层'), 'composition'],
  ]
  return (
    <>
      <p>{conditions}</p>
      <div className="chat-table">
        <table>
          <thead>
            <tr>
              <th>{metric}</th>
              {summary.map((d) => (
                <th key={d.arch}>{d.arch || t('All structures', '全部结构')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, key]) => (
              <tr key={key}>
                <td>{label}</td>
                {summary.map((d) => (
                  <td key={d.arch}>
                    {key === 'range' && d.low
                      ? d.low + ' – ' + d.high
                      : typeof d[key] === 'number'
                        ? d[key].toLocaleString('en-US')
                        : d[key] || '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          'Different records may come from the same publication. Check certification separately.',
          '同一论文可有多条记录，认证状态需单独核对。',
        )}
      </small>
    </>
  )
}
function Source({ msg }) {
  const { t } = usePP()
  const id = String(msg.provider || msg.source || '').toLowerCase()
  const engine =
    msg.source === 'Europe PMC'
      ? 'Europe PMC'
      : /deepseek|^auto$/.test(id)
        ? 'DeepSeek'
        : /kimi|moonshot/.test(id)
          ? 'Kimi'
          : msg.provider
            ? msg.source
            : t('Local knowledge', '本地知识')
  return (
    <div className="answer-label">
      <Logo />
      <b>{agentName(messageAgent(msg), t)}</b>
      <span className="provider-name" title={msg.source}>
        {engine}
      </span>
      {!!msg.webSources?.length && (
        <span className="web-checked">
          <Globe2 size={14} />
          {msg.webProvider === 'Europe PMC'
            ? t('Literature search', '在线文献')
            : t('Web search', '联网搜索')}
        </span>
      )}
    </div>
  )
}
function WebReferences({ msg }) {
  const { t } = usePP()
  const sources = msg.webSources?.filter((s) => /^https?:\/\//i.test(s.url))
  if (!sources?.length) return null
  const entry = (row, i) => {
    let host
    try {
      host = new URL(row.url).hostname.replace(/^www\./, '')
    } catch {
      return null
    }
    return (
      <a
        className="web-ref"
        key={row.url}
        href={row.url}
        target="_blank"
        rel="noreferrer noopener"
        title={row.title}
      >
        <span>{i + 1}</span>
        <div>
          <b>{row.title}</b>
          <small>
            {host}
            {row.date ? ' · ' + row.date : ''}
          </small>
        </div>
        <ArrowUpRight size={14} />
      </a>
    )
  }
  return (
    <section className="web-refs" aria-label={t('Online sources', '在线来源')}>
      <header>
        {msg.webProvider === 'Europe PMC' ? 'Europe PMC · ' : ''}
        {t('Online sources', '在线来源')} · {sources.length}
        <small>
          {t('Checked ', '检索于 ')}
          {msg.checkedAt}
        </small>
      </header>
      {sources.slice(0, 2).map(entry)}
      {sources.length > 2 && (
        <details>
          <summary>
            {t('More sources', '更多来源')} · {sources.length - 2}
          </summary>
          {sources.slice(2).map((r, i) => entry(r, i + 2))}
        </details>
      )}
    </section>
  )
}
function Evidence({ msg }) {
  const { t, visit, setAnalysisTab, notify } = usePP()
  const [done, set] = useState(false)
  const list = msg.evidence || [],
    links = msg.links || []
  async function copy() {
    try {
      await navigator.clipboard.writeText(msg.answer)
      set(true)
      setTimeout(() => set(false), 1600)
    } catch {
      notify(t('Clipboard unavailable. Select the answer to copy it.', '无法访问剪贴板，请选中回答复制。'))
    }
  }
  return (
    <div className="answer-meta">
      {!!(list.length || links.length) && (
        <details className="grounding">
          <summary>
            <ChevronRight size={14} />
            {t('Sources', '来源')} · {links.length ? 'Atlas' : agentName(list[0]?.page, t) || list[0]?.title}
          </summary>
          {links.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noreferrer">
              {l.label}
              <ArrowUpRight size={13} />
            </a>
          ))}
          {list.map((d, k) => (
            <div key={k}>
              <b>
                [{k + 1}] {d.title}
              </b>
              {d.page && d.page !== 'Pilot' && (
                <button
                  className="link"
                  onClick={() => {
                    if (d.page === 'Analyst') setAnalysisTab(/^Atlas/.test(d.title) ? 2 : 0)
                    visit(d.page)
                  }}
                >
                  {agentName(d.page, t)}
                  <ArrowUpRight size={14} />
                </button>
              )}
              {d.url && /^https:\/\//.test(d.url) && (
                <a href={d.url} target="_blank" rel="noreferrer">
                  {t('Original', '原始资料')} ↗
                </a>
              )}
              <p>{d.text}</p>
            </div>
          ))}
        </details>
      )}
      <button
        className="icon copy-answer"
        title={t('Copy answer', '复制回答')}
        aria-label={t('Copy answer', '复制回答')}
        onClick={copy}
      >
        {done ? <Check size={15} /> : <Copy size={15} />}
      </button>
    </div>
  )
}
export function Messages({ busy, pending, status, retry, children, run, Result }) {
  const { turns, history, origin, t, visit, setQuery, active, jumpTo } = usePP()
  const scroll = useRef(),
    prompt = useRef()
  const [away, setAway] = useState(false)
  const latest = new Map(history.filter((s) => s.thread === active).map((s) => [s.time, s]))
  const bottom = () => {
    const el = scroll.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    if (!scroll.current) return
    if (!prompt.current) {
      const target = scroll.current.querySelectorAll('.chat-turn')[jumpTo.current]
      jumpTo.current = null
      if (target) target.scrollIntoView({ block: 'start' })
      else if (!origin || turns.length) bottom()
      else scroll.current.scrollTop = 0
      prompt.current = true
      return
    }
    if (busy) {
      bottom()
      return
    }
    const last = scroll.current.querySelector('.chat-turn:last-of-type')
    if (last && last.offsetHeight > scroll.current.clientHeight) last.scrollIntoView({ block: 'start' })
    else bottom()
  }, [turns.length, busy])
  const blank = !turns.length && !busy && !origin
  const examples = [
    [
      ChartColumn,
      t('Compare cell efficiencies', '对比器件效率'),
      t('Compare p-i-n and n-i-p median PCE in Atlas', '比较 Atlas 中 p-i-n 和 n-i-p 的 PCE 中位数'),
      'Analyst',
    ],
    [
      Layers3,
      t('Simulate a 2T tandem', '模拟两端叠层电池'),
      t('Simulate a 2T tandem', '模拟两端叠层电池'),
      'Device',
    ],
    [BookOpen, t('Extract data from a PDF', '从论文提取器件参数'), null, 'Scholar'],
    [Atom, t('How is SLME calculated?', '了解 SLME 效率预测'), t('What is SLME?', '什么是 SLME？'), 'Atom'],
  ]
  return (
    <>
      <div
        className="messages"
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget
          setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 180)
        }}
        role="log"
        aria-live="polite"
      >
        {blank ? (
          <div className="intro">
            <Logo />
            <h2>{t('What would you like to explore?', '今天想研究什么？')}</h2>
            <div className="prompts">
              {examples.map(([Icon, label, q, agent]) => (
                <button key={label} onClick={() => (q ? run(q) : visit(agent))}>
                  <Icon data-agent={agent} size={19} />
                  {label}
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="thread">
            {origin && (
              <div className="thread-origin">
                <Result s={origin} />
              </div>
            )}
            {turns.map((m, i) => {
              const study = latest.get(m.studyTime)
              return (
                <article key={i} className="chat-turn">
                  <p className="question">{m.question}</p>
                  <Source msg={m} />
                  <div className="answer">
                    {m.table ? <Stats data={m.table} /> : <RichText text={m.answer} />}
                    <WebReferences msg={m} />
                    {m.warning && (
                      <small className="warning">
                        {m.warning}{' '}
                        <button className="link" disabled={busy} onClick={() => retry(m.question)}>
                          {t('Edit and retry', '修改后重试')}
                        </button>
                      </small>
                    )}
                    {study && study.kind !== 'scholar' && <Result s={study} />}
                    {m.agent === 'Scholar' && !m.research && (
                      <button
                        className="link"
                        onClick={() => {
                          setQuery(m.paperTitle || '')
                          visit('Scholar')
                        }}
                      >
                        {t('View in Scholar', '在文献助手中查看')} <ArrowUpRight size={14} />
                      </button>
                    )}
                    <Evidence msg={m} />
                  </div>
                </article>
              )
            })}
            {busy && (
              <article className="chat-turn">
                <p className="question">{pending}</p>
                <div className="answer-label">
                  <Logo />
                  <span role="status">{status || t('Working…', '正在处理…')}</span>
                </div>
                {children}
              </article>
            )}
          </div>
        )}
      </div>
      {away && !blank && (
        <button className="to-bottom" aria-label={t('Latest message', '回到最新消息')} onClick={bottom}>
          <ArrowDown size={16} />
        </button>
      )}
    </>
  )
}

export function Composer({ text, setText, file, setFile, busy, run, stop }) {
  const { t, turns } = usePP()
  const input = useRef(),
    attach = useRef()
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 152) + 'px'
    if (!busy && turns.length && matchMedia('(pointer:fine)').matches) el.focus({ preventScroll: true })
  }, [text, busy])
  return (
    <div className="composer">
      <div
        className="prompt"
        aria-busy={busy}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (!busy && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0])
        }}
      >
        {file && (
          <div className="file-chip">
            <FileText size={15} />
            <span>{file.name}</span>
            <button
              title={t('Remove', '移除')}
              className="icon"
              disabled={busy}
              onClick={() => setFile(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div className="write-line">
          <input
            ref={attach}
            hidden
            disabled={busy}
            type="file"
            onChange={(e) => {
              if (e.target.files[0]) setFile(e.target.files[0])
              e.target.value = ''
              input.current?.focus()
            }}
          />
          <button
            className="icon attach"
            disabled={busy}
            title={t('Attach file', '添加文件')}
            aria-label={t('Attach file', '添加文件')}
            onClick={() => attach.current.click()}
          >
            <Paperclip size={21} />
          </button>
          <textarea
            ref={input}
            rows={1}
            maxLength={1800}
            aria-label={t('Pilot', '科研助手')}
            readOnly={busy}
            value={busy ? '' : text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.keyCode !== 229 && !e.shiftKey && e.key === 'Enter') {
                e.preventDefault()
                run()
              }
            }}
            placeholder={
              busy
                ? t('Working…', '正在处理…')
                : turns.length
                  ? t('Ask a follow-up…', '继续追问…')
                  : t('Ask PerovPilot…', '向 PerovPilot 提问…')
            }
          />
          <button
            className="send"
            disabled={!busy && !file && !text.trim()}
            title={busy ? t('Stop', '停止') : t('Send', '发送')}
            aria-label={busy ? t('Stop', '停止') : t('Send', '发送')}
            onClick={busy ? stop : () => run()}
          >
            {busy ? <Square size={14} fill="currentColor" /> : <ArrowUp size={20} />}
          </button>
        </div>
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
        ...(m.webSources || []).map((l, i) =>
          quote(
            '[' +
              (i + 1) +
              '] ' +
              [l.title, l.date, l.url, m.webProvider, m.checkedAt].filter(Boolean).join(' · '),
          ),
        ),
      ].join('\n\n'),
    )
    .join('\n\n')
}
