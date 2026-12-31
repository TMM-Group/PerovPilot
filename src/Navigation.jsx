import React, { useState, useEffect, useRef } from 'react'
import {
  SquarePen,
  Moon,
  Sun,
  Globe2,
  Copyright,
  MessageCircle,
  GraduationCap,
  ChartColumn,
  Atom,
  Layers3,
  FlaskConical,
  Settings,
  Search,
  PanelLeft,
  PanelLeftClose,
  Menu,
  Download,
  X,
  Ellipsis,
  Pencil,
  Trash2,
} from 'lucide-react'
import { Logo } from './visuals.jsx'
import { usePP, readStore, writeStore } from './util.js'
import { agents, recentMatch, displayTitle, agentName } from './dialogs.js'

export const icons = {
  Pilot: MessageCircle,
  Scholar: GraduationCap,
  Analyst: ChartColumn,
  Atom,
  Device: Layers3,
  Settings,
  Methodology: FlaskConical,
  Credits: Copyright,
}

function RecentItem({ item, match, active, select, rename, remove }) {
  const { t } = usePP()
  const [menu, setMenu] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!menu) return
    const close = (e) => {
      if (!ref.current?.contains(e.target) || e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menu])
  const Icon = icons[item.agent] || MessageCircle
  const name = agentName(item.agent, t)
  const fullTitle = [name, match.title, match.engine, match.preview].filter(Boolean).join(' · ')
  return (
    <div className={'recent-item' + (active ? ' current' : '')} ref={ref}>
      <button
        className="recent-open"
        aria-current={active ? 'true' : undefined}
        title={fullTitle}
        onClick={() => select(item, match.index)}
      >
        <span data-agent={item.agent}>
          <Icon size={16} />
          {name}
        </span>
        <span className="recent-text">{match.title}</span>
        {match.preview && (
          <span className="recent-preview">
            {match.engine && (
              <span className="recent-web">
                <Globe2 size={13} />
                {match.engine}
              </span>
            )}
            <span>{match.preview}</span>
          </span>
        )}
      </button>
      <button
        className="more"
        aria-expanded={menu}
        onClick={() => setMenu(!menu)}
        aria-label={t('Conversation options', '对话选项')}
      >
        <Ellipsis size={16} />
      </button>
      {menu && (
        <div
          className={
            'recent-actions' +
            (ref.current?.getBoundingClientRect().bottom + 100 >
            ref.current?.parentElement.getBoundingClientRect().bottom
              ? ' up'
              : '')
          }
        >
          <button
            onClick={() => {
              setMenu(false)
              rename(item)
            }}
          >
            <Pencil size={14} />
            {t('Rename', '重命名')}
          </button>
          <button
            className="remove"
            onClick={() => {
              setMenu(false)
              remove(item)
            }}
          >
            <Trash2 size={14} />
            {t('Delete', '删除')}
          </button>
        </div>
      )}
    </div>
  )
}
const minSide = 224
const sideLimit = () => Math.max(minSide, Math.min(460, window.innerWidth - 710))
const bounded = (v, max) => Math.min(max, Math.max(minSide, Math.round(v)))

function SidebarDivider({ width, max, onWidth }) {
  const { t } = usePP()
  const start = useRef(null)
  const label = t('Resize sidebar', '调整侧栏宽度')
  const reset = () => onWidth(null, true)
  function end(e) {
    if (e.pointerId !== start.current?.id) return
    const origin = start.current
    start.current = null
    if (e.type === 'pointercancel') onWidth(origin.saved, true)
    else if (origin.moved) onWidth(bounded(origin.width + e.clientX - origin.x, max), true)
  }
  return (
    <div
      className="sidebar-divider"
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-controls="pilot-navigation"
      aria-valuemin={minSide}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={width + ' px'}
      title={t('Drag or use ← → to resize · Double-click to reset', '拖动或按 ← → 调整宽度，双击恢复默认')}
      onDoubleClick={reset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 32 : 8
        const values = { ArrowLeft: width - step, ArrowRight: width + step, Home: minSide, End: max }
        if (e.key === 'Enter') reset()
        else if (Object.hasOwn(values, e.key)) onWidth(bounded(values[e.key], max), true)
        else return
        e.preventDefault()
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        start.current = { width, id: e.pointerId, x: e.clientX, saved: readStore('sidebarWidth', null) }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const origin = start.current
        if (e.pointerId !== origin?.id) return
        if (Math.abs(e.clientX - origin.x) >= 2) origin.moved = true
        if (origin.moved) onWidth(bounded(origin.width + e.clientX - origin.x, max))
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={() => {
        start.current = null
      }}
    />
  )
}

export default function Navigation({
  page,
  titles,
  recents,
  active,
  select,
  reset,
  rename,
  remove,
  children,
  exportReport,
  hasReport,
}) {
  const { lang, setLang, t, visit } = usePP()
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const switchLabel = dark
    ? t('Switch to light mode', '切换至浅色模式')
    : t('Switch to dark mode', '切换至深色模式')
  function applyTheme(next) {
    const theme = next ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]').content = next ? '#10191e' : '#ffffff'
    writeStore('theme', theme)
    setDark(next)
  }
  const [compact, collapse] = useState(() => readStore('compact', false)),
    [open, setOpen] = useState(false)
  const [prefWidth, setPrefWidth] = useState(() => readStore('sidebarWidth', null))
  const [viewport, setViewport] = useState(window.innerWidth)
  useEffect(() => {
    const resized = () => setViewport(window.innerWidth)
    window.addEventListener('resize', resized)
    return () => window.removeEventListener('resize', resized)
  }, [])
  const limit = sideLimit()
  const width = bounded(
    Number.isFinite(prefWidth) ? prefWidth : Math.max(249, Math.min(284, viewport * 0.185)),
    limit,
  )
  function resize(width, persist) {
    setPrefWidth(width)
    if (persist) writeStore('sidebarWidth', width)
  }
  const [searching, search] = useState(false),
    [query, set] = useState('')
  const current = recents.find((x) => x.id === active)
  const heading = current && displayTitle(current, lang)
  const [edit, choose] = useState(null)
  const dialog = useRef(null)
  const pin = page === 'Pilot'
  const label = t('New chat', '新对话')
  useEffect(() => {
    if (edit) dialog.current?.showModal()
  }, [edit])
  useEffect(() => {
    setOpen(false)
  }, [page])
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [open])
  useEffect(() => {
    document.title = (pin ? heading || titles.Pilot : titles[page]) + ' · PerovPilot'
  }, [page, lang, heading])
  function toggle() {
    if (matchMedia('(max-width:960px)').matches) {
      setOpen(false)
      return
    }
    collapse(!compact)
    writeStore('compact', !compact)
  }
  function go(p) {
    setOpen(false)
    visit(p)
  }
  function fresh() {
    setOpen(false)
    set('')
    search(false)
    reset()
  }
  function row(name) {
    const Icon = icons[name]
    return (
      <button
        key={name}
        type="button"
        onClick={() => go(name)}
        className={page === name ? 'active' : ''}
        title={titles[name]}
        aria-label={titles[name]}
        aria-current={page === name ? 'page' : undefined}
      >
        <Icon size={19} />
        <span>{titles[name]}</span>
      </button>
    )
  }
  const list = recents
    .map((item) => ({ item, match: recentMatch(item, query, lang) }))
    .filter(({ match }) => match)
  const historyBox = useRef(null)
  useEffect(() => {
    if (historyBox.current) historyBox.current.scrollTop = 0
  }, [recents[0]?.updated, query])
  return (
    <div
      style={{ '--nav': width + 'px' }}
      className={'shell' + (compact ? ' compact' : '') + (pin ? ' chatting' : '')}
    >
      {open && <div className="overlay" onClick={() => setOpen(false)} />}
      <aside id="pilot-navigation" className={open ? 'visible' : ''} aria-label={t('Navigation', '导航')}>
        <div className="side-head">
          <button className="brand" aria-label="PerovPilot" onClick={() => go('Pilot')}>
            <Logo />
            <span>
              Perov<span className="pilot-word">Pilot</span>
            </span>
          </button>
          <button
            className="toggle-side"
            title={compact ? t('Expand sidebar', '展开侧栏') : t('Collapse sidebar', '收起侧栏')}
            aria-label={t('Toggle sidebar', '切换侧栏')}
            onClick={toggle}
          >
            {compact ? <PanelLeft size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        <button className="new" onClick={fresh} aria-label={label} title={label}>
          <SquarePen size={19} />
          <span>{label}</span>
        </button>
        <nav>{agents.map(row)}</nav>
        <div className="recent-head">
          {searching ? (
            <input
              autoFocus
              type="search"
              aria-label={t('Search chats', '搜索对话')}
              placeholder={t('Search chats', '搜索对话')}
              value={query}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  set('')
                  search(false)
                }
              }}
              onChange={(e) => set(e.target.value)}
            />
          ) : (
            <span>{t('Recent chats', '最近对话')}</span>
          )}
          <button
            title={t('Search chats', '搜索对话')}
            aria-label={t('Search chats', '搜索对话')}
            onClick={() => {
              set('')
              search(!searching)
            }}
          >
            {searching ? <X size={15} /> : <Search size={15} />}
          </button>
        </div>
        <div className="history" ref={historyBox}>
          {!list.length && (
            <small>{query ? t('No matching chats', '没有匹配的对话') : t('No chats yet', '暂无对话')}</small>
          )}
          {list.map(({ item, match }) => (
            <RecentItem
              key={item.id}
              item={item}
              match={match}
              active={pin && item.id === active}
              select={(item, index) => {
                setOpen(false)
                select(item, index)
              }}
              rename={(item) => choose({ item, title: match.title })}
              remove={(item) => choose({ item, remove: true })}
            />
          ))}
        </div>
        <footer>
          {row('Settings')}
          {row('Methodology')}
          {row('Credits')}
        </footer>
      </aside>
      {!compact && viewport > 960 && <SidebarDivider width={width} max={limit} onWidth={resize} />}
      <main>
        <header className="app-header">
          <button className="icon mobile" aria-label={t('Menu', '菜单')} onClick={() => setOpen(true)}>
            <Menu size={20} />
          </button>
          <h1>{titles[page]}</h1>
          {pin && current && (
            <button
              className="chat-title"
              title={heading}
              aria-label={t('Rename', '重命名') + ' ' + heading}
              onClick={() => choose({ item: current, title: heading })}
            >
              <span>{heading}</span>
              <Pencil size={13} />
            </button>
          )}
          <div className="toolbar">
            {pin && hasReport && (
              <button
                className="export"
                aria-label={t('Export report', '导出报告')}
                title={t('Export report', '导出报告')}
                onClick={exportReport}
              >
                <Download size={16} />
                <span>{t('Export', '导出')}</span>
              </button>
            )}
            {pin && (
              <button className="icon mobile" title={label} aria-label={label} onClick={fresh}>
                <SquarePen size={18} />
              </button>
            )}
            <button
              className="icon theme-switch"
              aria-label={switchLabel}
              title={switchLabel}
              onClick={() => applyTheme(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="lang">
              <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
                EN
              </button>
              <span>/</span>
              <button aria-pressed={lang === 'zh'} onClick={() => setLang('zh')}>
                中文
              </button>
            </div>
          </div>
        </header>
        <div className={'workspace page-' + page}>{children}</div>
      </main>
      {edit && (
        <dialog ref={dialog} className="edit-chat" onCancel={() => choose(null)}>
          <form
            className="flow"
            onSubmit={(e) => {
              e.preventDefault()
              if (edit.remove) remove(edit.item)
              else if (edit.title.trim()) rename(edit.item, edit.title.trim())
              else return
              choose(null)
            }}
          >
            <h3>{edit.remove ? t('Delete this conversation?', '删除这条记录？') : t('Rename', '重命名')}</h3>
            {edit.remove ? (
              <p>{edit.item.title}</p>
            ) : (
              <input
                aria-label={t('Title', '标题')}
                autoFocus
                required
                maxLength={80}
                value={edit.title}
                onChange={(e) => choose({ ...edit, title: e.target.value })}
              />
            )}
            <div className="inline">
              <button type="button" onClick={() => choose(null)}>
                {t('Cancel', '取消')}
              </button>
              <button
                disabled={!edit.remove && !edit.title.trim()}
                className={edit.remove ? 'remove' : 'primary'}
              >
                {edit.remove ? t('Delete', '删除') : t('Save', '保存')}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}
