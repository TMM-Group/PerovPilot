import { temporary } from './session.js'
import { SessionButton } from './SessionControls.jsx'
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
  pilotBusy,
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
      (temporary ? t('Temporary chat', '临时会话') : pin ? heading || titles.Pilot : titles[page]) +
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
            <SessionButton disabled={pilotBusy} />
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
            <a
              className="source-link"
              href="https://github.com/TMM-Group/PerovPilot"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub"
              title={t('PerovPilot on GitHub', '在 GitHub 查看 PerovPilot 源码')}
            >
              <svg aria-hidden="true" width="21" height="21" fill="currentColor" viewBox="0 0 24 24">
                <path d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943" />
              </svg>
            </a>
          </div>
        </header>
        <div className={'workspace page-' + page}>{children}</div>
      </main>
      {edit && <HistoryDialog key={edit.action} {...{ edit, choose, projects, organize, rename, remove }} />}
    </div>
  )
}
