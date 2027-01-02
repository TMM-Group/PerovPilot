import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, Cpu, Network, Settings, Workflow, X } from 'lucide-react'
import { RuntimeSettings, providerNames } from './Connections.jsx'
import { hosted } from './conversation.js'
import { connection, destinations, endpoint } from './personalModel.js'
import { temporary } from './session.js'
import { usePP } from './util.js'

// Keep the prompt (including an attached File) mounted while the user configures a model.
function ModelSettings({ onClose }) {
  const { t } = usePP()
  const dialog = useRef()
  useLayoutEffect(() => {
    dialog.current.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="page-Settings model-settings"
      onClose={onClose}
      aria-labelledby="model-title"
    >
      <div className="row">
        <h3 id="model-title">{t('Model settings', '模型设置')}</h3>
        <button className="icon" onClick={() => dialog.current.close()} aria-label={t('Close', '关闭')}>
          <X size={19} />
        </button>
      </div>
      <RuntimeSettings />
    </dialog>
  )
}

// Both modes list the same configured endpoints, with separate selections.
export default function ModelPicker({ mode, setMode, busy }) {
  const { t, model, setModel, api } = usePP()
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const trigger = useRef()
  const root = useRef()
  const menu = useRef()
  const menuId = useId()
  const team = mode !== 'chat'
  const options = team
    ? [
        {
          id: 'browser',
          Icon: Workflow,
          name: t('Local rules', '本地规则'),
          detail: t('Run built-in tools without a model', '调用内置工具，不使用大模型'),
        },
      ]
    : [
        ...(hosted && !temporary
          ? [
              {
                id: 'auto',
                Icon: Network,
                name: t('Auto', '自动'),
                detail: t('Local knowledge first, then DeepSeek', '优先本地知识，复杂问题使用 DeepSeek'),
              },
            ]
          : []),
        {
          id: '',
          Icon: BookOpen,
          name: t('Local library', '本地知识库'),
          detail: t('Search and calculate without a model', '本地检索与计算，不使用大模型'),
        },
      ]
  if (!temporary) {
    for (const provider of Object.keys(destinations)) {
      const id = 'personal-' + provider
      const name = connection(id)
      if (name)
        options.push({
          id,
          name,
          Icon: Network,
          detail: t('Personal', '个人配置') + ' · ' + new URL(endpoint(id)).host,
        })
    }
  }
  if (!temporary)
    for (const p of api.providers || [])
      options.push({
        id: p.id,
        Icon: Cpu,
        name: p.model,
        detail: 'Python · ' + (p.id === 'custom' ? t('Custom', '自定义') : providerNames[p.id]),
      })
  const current = options.find(({ id }) => id === (mode === 'browser' ? 'browser' : model)) || options[0]

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function choose(id) {
    if (id !== 'browser') setModel(id)
    if (team) setMode(id === 'browser' ? 'browser' : 'agent')
    close()
  }
  useLayoutEffect(() => {
    if (!open) return
    menu.current.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true })
    const dismiss = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  useEffect(() => {
    if (busy) setOpen(false)
  }, [busy])
  function navigate(e) {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    const items = [...menu.current.querySelectorAll('[role^="menuitem"]')]
    const n = items.length
    const i = items.indexOf(document.activeElement)
    const at = { ArrowUp: (i + n - 1) % n, ArrowDown: (i + 1) % n, Home: 0, End: n - 1 }[e.key]
    if (typeof at === 'number') {
      e.preventDefault()
      items[at].focus()
    }
  }
  const label = t('Select model', '选择模型')
  return (
    <>
      <div ref={root} className="model-picker">
        <button
          type="button"
          className="model-trigger"
          ref={trigger}
          aria-haspopup="menu"
          aria-controls={open ? menuId : undefined}
          aria-expanded={open}
          aria-label={label + ' · ' + current.name}
          title={current.name + ' · ' + current.detail}
          onClick={() => setOpen(!open)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
            }
          }}
          disabled={busy}
        >
          <current.Icon size={15} />
          <span>{current.name}</span>
          <ChevronDown size={14} />
        </button>
        {open && (
          <div
            className="model-menu"
            role="menu"
            ref={menu}
            id={menuId}
            aria-label={label}
            onKeyDown={navigate}
          >
            {options.map(({ id, Icon, name, detail }) => (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={current.id === id}
                tabIndex={-1}
                onClick={() => choose(id)}
              >
                <Icon size={17} />
                <span>
                  <b>{name}</b>
                  <small>{detail}</small>
                </span>
                {current.id === id && <Check size={16} />}
              </button>
            ))}
            {temporary ? (
              <p>{t('Temporary chats use only built-in tools.', '临时会话只使用内置工具。')}</p>
            ) : (
              <>
                {team && (
                  <p>
                    {t(
                      'Model teams require tool calling. Up to 11 requests per study, billed by your provider.',
                      '协同模型需支持工具调用。每项研究最多请求 11 次，按所选接口计费。',
                    )}
                  </p>
                )}

                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    close()
                    setSettings(true)
                  }}
                >
                  <Settings size={16} /> {t('Model settings', '模型设置')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {settings && (
        <ModelSettings
          onClose={() => {
            setSettings(false)
            close()
          }}
        />
      )}
    </>
  )
}
