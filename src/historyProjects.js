import { recentMatch } from './dialogs.js'

// Keep organisation separate from both chat bodies (IndexedDB) and standalone
// studies (localStorage). A study keeps its ID when it becomes a conversation.
export function readProjects(value) {
  const ids = (list) =>
    Array.isArray(list) ? [...new Set(list.filter((id) => typeof id === 'string' && id))] : []
  const assigned = new Set()
  const folders = []
  for (const folder of Array.isArray(value?.folders) ? value.folders : []) {
    if (
      !folder ||
      typeof folder.id !== 'string' ||
      !folder.id ||
      typeof folder.name !== 'string' ||
      !folder.name.trim() ||
      folders.some((f) => f.id === folder.id)
    )
      continue
    const members = ids(folder.members).filter((id) => !assigned.has(id))
    members.forEach((id) => assigned.add(id))
    folders.push({ id: folder.id, name: folder.name.trim(), collapsed: !!folder.collapsed, members })
  }
  return { folders, pinned: ids(value?.pinned) }
}

export function togglePin(state, id) {
  const pinned = state.pinned.includes(id) ? state.pinned.filter((key) => key !== id) : [id, ...state.pinned]
  return { ...state, pinned }
}

export function moveChat(state, id, target) {
  if (target && !state.folders.some((f) => f.id === target)) return state
  const folders = state.folders.map((f) => {
    const members = f.members.filter((key) => key !== id)
    return f.id === target ? { ...f, collapsed: false, members: [id, ...members] } : { ...f, members }
  })
  return { ...state, folders }
}

export function forgetChat(state, id) {
  return moveChat({ ...state, pinned: state.pinned.filter((key) => key !== id) }, id, null)
}

export function changeFolder(state, id, patch) {
  if (!patch) return { ...state, folders: state.folders.filter((f) => f.id !== id) }
  if (!id) {
    const folder = { id: crypto.randomUUID(), name: patch.name, members: [], collapsed: false }
    return { ...state, folders: [folder, ...state.folders] }
  }
  return { ...state, folders: state.folders.map((f) => (f.id === id ? { ...f, ...patch } : f)) }
}

export function groupChats(recents, projects, query, lang) {
  const term = query.trim().toLowerCase()
  const folders = projects.folders.map((f) => ({ ...f, rows: [] }))
  const byChat = new Map()
  for (const folder of folders) for (const id of folder.members) byChat.set(id, folder)
  const pinned = new Set(projects.pinned)
  const shortcuts = new Map(),
    others = []
  for (const item of recents) {
    const folder = byChat.get(item.id)
    const match =
      recentMatch(item, query, lang) ||
      (folder?.name.toLowerCase().includes(term) && recentMatch(item, '', lang))
    if (!match) continue
    const row = { item, match, pinned: pinned.has(item.id), folderId: folder?.id, folderName: folder?.name }
    if (row.pinned) shortcuts.set(item.id, row)
    // Pinned items are shortcuts to the same thread. Return a single hit in search.
    if (folder && !term) folder.rows.push(row)
    else if (!row.pinned) others.push(row)
  }
  return {
    pinned: projects.pinned.map((id) => shortcuts.get(id)).filter(Boolean),
    folders: term ? [] : folders,
    others,
  }
}

function protectedIds(projects) {
  return new Set([...projects.pinned, ...projects.folders.flatMap((f) => f.members)])
}

export function addStudy(item, previous, projects) {
  const keep = protectedIds(projects)
  let ordinary = 0
  const linked = new Map()
  return [item, ...previous].filter((row) => {
    if (!keep.has(row.thread || row.time)) return ++ordinary <= 12
    if (!row.thread) return true
    // appendTurn keeps at most 100 turns per conversation.
    const n = (linked.get(row.thread) || 0) + 1
    linked.set(row.thread, n)
    return n <= 100
  })
}

// A long-lived project may exceed localStorage with a few large analyses.
// Retry with fewer unfiled studies, never discarding the new or protected rows.
// setItem is atomic, so a failed write leaves the last saved version intact.
export function storeStudies(history, projects, write) {
  if (write(history)) return 'ok'
  const keep = protectedIds(projects)
  const rows = history.slice()
  for (let i = rows.length - 1; i > 0; i--) {
    if (keep.has(rows[i].thread || rows[i].time)) continue
    rows.splice(i, 1)
    if (write(rows)) return 'reduced'
  }
  return 'full'
}
