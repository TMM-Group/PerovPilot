import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  FolderOutput,
  FolderPlus,
  FolderInput,
  Globe2,
  MessageCircle,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { usePP } from './util.js'
import { agentName } from './dialogs.js'
import { changeFolder, groupChats, moveChat, togglePin } from './historyProjects.js'

// Render outside the scrolling list so even the last row of a short sidebar
// has room for its actions. Keep Escape local to the menu on mobile.
function Options({ anchor, close, actions }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    const rect = anchor.getBoundingClientRect()
    el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, rect.right - el.offsetWidth)) + 'px'
    el.style.top =
      Math.max(
        8,
        rect.bottom + el.offsetHeight + 12 <= innerHeight ? rect.bottom + 4 : rect.top - el.offsetHeight - 4,
      ) + 'px'
    el.firstElementChild.focus({ preventScroll: true })
    const outside = (e) => {
      if (!el.contains(e.target) && !anchor.contains(e.target)) close()
    }
    const scroll = (e) => {
      if (!el.contains(e.target) && anchor.getBoundingClientRect().top !== rect.top) close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [anchor])
  return createPortal(
    <div
      className="recent-actions"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
          anchor.focus({ preventScroll: true })
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const buttons = [...ref.current.children]
          buttons[
            (buttons.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
          ].focus()
        }
      }}
    >
      {actions.filter(Boolean).map(([Icon, label, run]) => (
        <button
          key={label}
          className={Icon === Trash2 ? 'remove' : ''}
          onClick={() => {
            close()
            anchor.focus({ preventScroll: true })
            run()
          }}
        >
          <Icon size={15} />
          {label}
        </button>
      ))}
    </div>,
    document.body,
  )
}

export default function HistorySidebar({
  recents,
  projects,
  organize,
  active,
  icons,
  select,
  choose,
  searching,
  search,
  query,
  set,
}) {
  const { t, lang } = usePP()
  const [menu, show] = useState(null)
  const box = useRef(null)
  const dragging = useRef(null)
  const [target, highlight] = useState(null)
  function endDrag() {
    dragging.current = null
    highlight(null)
  }
  const { folders, pinned, others } = groupChats(recents, projects, query, lang)
  useEffect(() => {
    box.current.scrollTop = 0
  }, [recents[0]?.updated, query, projects.pinned[0], projects.folders[0]?.id])
  function options(id, label, actions) {
    return (
      <button
        className="more"
        title={label}
        aria-label={label}
        aria-expanded={menu?.id === id}
        onClick={(e) => show(menu?.id === id ? null : { id, anchor: e.currentTarget, actions })}
      >
        <Ellipsis size={16} />
      </button>
    )
  }
  function chat({ item, match, pinned, folderId, folderName }, group) {
    const Icon = icons[item.agent] || MessageCircle
    const name = agentName(item.agent, t)
    const title = [folderName, name, match.title, match.engine, match.preview].filter(Boolean).join(' · ')
    const selected = active === item.id
    return (
      <div key={item.id} className={'recent-item' + (selected ? ' current' : '')}>
        <button
          className="recent-open"
          title={title}
          draggable={folders.length > 0}
          onDragStart={(e) => {
            dragging.current = item.id
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('application/x-perovpilot-chat', 'move')
          }}
          onDragEnd={endDrag}
          aria-current={selected ? 'true' : undefined}
          onClick={() => select(item, match.index)}
        >
          <span data-agent={item.agent}>
            <Icon size={16} />
            {name}
          </span>
          <span className="recent-text">{match.title}</span>
          {group !== 'folder' && folderName && (
            <span className="recent-path">
              <Folder size={12} />
              {folderName}
            </span>
          )}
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
        {options(group + ':' + item.id, t('Conversation options', '对话选项'), [
          [
            pinned ? PinOff : Pin,
            pinned ? t('Unpin', '取消置顶') : t('Pin', '置顶'),
            () => organize(togglePin(projects, item.id)),
          ],
          [FolderInput, t('Move to project', '移入项目'), () => choose({ action: 'move', item, folderId })],
          folderId && [
            FolderOutput,
            t('Remove from project', '移出项目'),
            () => organize(moveChat(projects, item.id, null)),
          ],
          [Pencil, t('Rename', '重命名'), () => choose({ item, title: match.title })],
          [Trash2, t('Delete', '删除'), () => choose({ action: 'delete', item, title: match.title })],
        ])}
      </div>
    )
  }
  const create = t('New project folder', '新建项目文件夹')
  const searchLabel = searching ? t('Close search', '关闭搜索') : t('Search chats', '搜索对话')
  function stopSearch() {
    set('')
    search(false)
  }
  return (
    <>
      <div className="recent-head">
        {searching ? (
          <input
            autoFocus
            type="search"
            aria-label={t('Search chats', '搜索对话')}
            placeholder={t('Search chats or projects', '搜索对话或项目')}
            value={query}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                stopSearch()
              }
            }}
            onChange={(e) => set(e.target.value)}
          />
        ) : (
          <>
            <span>{t('Recent chats', '最近对话')}</span>
            <button title={create} aria-label={create} onClick={() => choose({ action: 'new' })}>
              <FolderPlus size={17} />
            </button>
          </>
        )}
        <button
          title={searchLabel}
          aria-label={searchLabel}
          onClick={() => (searching ? stopSearch() : search(true))}
        >
          {searching ? <X size={15} /> : <Search size={15} />}
        </button>
      </div>
      <div className="history" ref={box}>
        {pinned.length > 0 && (
          <>
            <div className="history-label">
              <Pin size={13} />
              {t('Pinned', '已置顶')}
            </div>
            {pinned.map((row) => chat(row, 'pinned'))}
          </>
        )}
        {folders.length > 0 && (
          <>
            <div className="history-label">{t('Projects', '项目文件夹')}</div>
            {folders.map((folder) => {
              const { id, name, collapsed, rows } = folder
              const Icon = collapsed ? Folder : FolderOpen
              return (
                <div
                  className="history-folder"
                  key={id}
                  data-drop={target === id}
                  onDragOver={(e) => {
                    if (!dragging.current) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    highlight(id)
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) highlight(null)
                  }}
                  onDrop={(e) => {
                    if (!dragging.current) return
                    e.preventDefault()
                    organize(moveChat(projects, dragging.current, id))
                    endDrag()
                  }}
                >
                  <div className="recent-item">
                    <button
                      className="folder-row"
                      title={name}
                      aria-expanded={!collapsed}
                      onClick={() => organize(changeFolder(projects, id, { collapsed: !collapsed }))}
                    >
                      <ChevronRight size={13} />
                      <Icon size={16} />
                      <span className="recent-text">{name}</span>
                      <small>{rows.length}</small>
                    </button>
                    {options('project:' + id, t('Project options', '项目选项'), [
                      [
                        Pencil,
                        t('Rename project', '重命名项目'),
                        () => choose({ action: 'rename-project', folder, title: name }),
                      ],
                      [
                        Trash2,
                        t('Delete folder', '删除文件夹'),
                        () => choose({ action: 'delete-project', folder }),
                      ],
                    ])}
                  </div>
                  {!collapsed && (
                    <div className="folder-content">
                      {rows.map((row) => chat(row, 'folder'))}
                      {!rows.length && (
                        <small>{t('Drag a chat here or use its ⋯ menu.', '拖入对话或用 ⋯ 菜单移入。')}</small>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}
        {!!(pinned.length || folders.length) && others.length > 0 && (
          <div className="history-label">
            {query.trim() ? t('Matches', '搜索结果') : t('Other chats', '其他对话')}
          </div>
        )}
        {others.map((row) => chat(row, 'recent'))}
        {!others.length && !pinned.length && !folders.length && (
          <small>
            {query.trim() ? t('No matching chats', '没有匹配的对话') : t('No chats yet', '暂无对话')}
          </small>
        )}
      </div>
      {menu && <Options {...menu} close={() => show(null)} />}
    </>
  )
}

export function HistoryDialog({ edit, choose, projects, organize, rename, remove }) {
  const { t } = usePP()
  const ref = useRef(null)
  const { action, item, folder, folderId } = edit
  const [title, change] = useState(edit.title || '')
  const [failed, fail] = useState(false)
  const close = () => choose(null)
  const moving = action === 'move'
  const deleting = action === 'delete-project' || action === 'delete'
  const project = action === 'new' || action === 'rename-project'
  const duplicate =
    project &&
    projects.folders.some((f) => f.id !== folder?.id && f.name.toLowerCase() === title.trim().toLowerCase())
  const create = t('New project folder', '新建项目文件夹')
  const heading =
    {
      'delete-project': t('Delete this project folder?', '删除此项目文件夹？'),
      'rename-project': t('Rename project', '重命名项目'),
      new: create,
      move: t('Move to project', '移入项目'),
      delete: t('Delete this conversation?', '删除这条记录？'),
    }[action] || t('Rename', '重命名')
  useEffect(() => {
    ref.current.showModal()
    ref.current.querySelector('input')?.select()
  }, [action])
  function finish(next) {
    if (organize(next)) close()
    else fail(true)
  }
  function submit(e) {
    e.preventDefault()
    if (moving) return
    if (action === 'delete-project') return finish(changeFolder(projects, folder.id, null))
    if (action === 'delete') remove(item)
    else if (!title.trim() || duplicate) return
    else if (project) {
      const next = changeFolder(projects, folder?.id, { name: title.trim() })
      return finish(item ? moveChat(next, item.id, next.folders[0].id) : next)
    } else rename(item, title.trim())
    close()
  }
  return (
    <dialog ref={ref} className="edit-chat" aria-labelledby="history-dialog-title" onCancel={close}>
      <form className="flow" onSubmit={submit}>
        <h3 id="history-dialog-title">{heading}</h3>
        {moving ? (
          <>
            <small>{item.title}</small>
            <div className="folder-picker">
              {projects.folders.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  disabled={f.id === folderId}
                  onClick={() => finish(moveChat(projects, item.id, f.id))}
                >
                  <Folder size={16} />
                  <span>{f.name}</span>
                  {f.id === folderId && <Check size={16} />}
                </button>
              ))}
              <button type="button" className="link" onClick={() => choose({ action: 'new', item })}>
                <FolderPlus size={16} />
                {create}
              </button>
            </div>
          </>
        ) : deleting ? (
          <>
            <p>{folder?.name || title}</p>
            {folder && (
              <small>
                {t(
                  'All chats and pins will be kept. Only this folder will be deleted.',
                  '仅删除文件夹，保留其中的全部对话和置顶状态。',
                )}
              </small>
            )}
          </>
        ) : (
          <>
            {project && item && (
              <small>
                {t('Create a folder and move this chat into it.', '新建文件夹并将此对话移入其中。')}
              </small>
            )}
            <input
              required
              aria-label={project ? t('Project name', '项目名称') : t('Title', '标题')}
              placeholder={project ? t('Project name', '项目名称') : ''}
              maxLength={project ? 48 : 80}
              value={title}
              onChange={(e) => change(e.target.value)}
              aria-invalid={duplicate}
            />
            {duplicate && (
              <small role="alert">{t('A project with this name already exists.', '已存在同名项目。')}</small>
            )}
          </>
        )}
        {failed && (
          <small role="alert">
            {t(
              'Storage unavailable or full. This change was not saved.',
              '浏览器存储空间不足或不可用，本次更改未保存。',
            )}
          </small>
        )}
        <div className="inline">
          <button type="button" onClick={close}>
            {t('Cancel', '取消')}
          </button>
          {!moving && (
            <button
              disabled={!deleting && (!title.trim() || duplicate)}
              className={deleting ? 'remove' : 'primary'}
            >
              {deleting
                ? t('Delete', '删除')
                : action === 'new'
                  ? item
                    ? t('Create & move', '新建并移入')
                    : t('Create', '新建')
                  : t('Save', '保存')}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
