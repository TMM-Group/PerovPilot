import { temporary } from './session.js'
import React, { useState, useEffect, useRef } from 'react'
import {
  SquarePen,
  Moon,
  Sun,
  Copyright,
  MessageCircle,
  GraduationCap,
  ChartColumn,
  Atom,
  Layers3,
  FlaskConical,
  Settings,
  PanelLeft,
  PanelLeftClose,
  Menu,
  Download,
  Pencil,
} from 'lucide-react'
import HistorySidebar, { HistoryDialog } from './HistorySidebar.jsx'
import { Logo } from './visuals.jsx'
import { usePP, readStore, writeStore } from './util.js'
import { agents, displayTitle } from './dialogs.js'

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
  projects,
  organize,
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
  const pin = page === 'Pilot'
  const label = t('New chat', '新对话')
  useEffect(() => {
    setOpen(false)
  }, [page])
  useEffect(() => {
    if (!open || edit) return
    const close = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [open, edit])
  useEffect(() => {
    document.title =
      (temporary ? t('Temporary mode', '临时模式') : pin ? heading || titles.Pilot : titles[page]) +
      ' · PerovPilot'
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
        <HistorySidebar
          {...{ recents, projects, organize, icons, choose, searching, search, query, set }}
          active={pin ? active : null}
          select={(item, index) => {
            setOpen(false)
            select(item, index)
          }}
        />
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
          {temporary && !pin && <span className="temp-flag">{t('Temporary', '临时')}</span>}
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
      {edit && <HistoryDialog key={edit.action} {...{ edit, choose, projects, organize, rename, remove }} />}
    </div>
  )
}
