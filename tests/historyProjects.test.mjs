import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendTurn, listRecent } from '../src/dialogs.js'
import {
  addStudy,
  changeFolder,
  forgetChat,
  groupChats,
  moveChat,
  readProjects,
  storeStudies,
  togglePin,
} from '../src/historyProjects.js'

const rows = [
  { id: 'b', title: 'J–V', agent: 'Analyst' },
  {
    id: 'a',
    title: 'SLME',
    agent: 'Pilot',
    turns: [{ question: 'hidden keyword', answer: 'reply' }, { question: 'latest' }],
  },
  { id: 'c', title: 'Methods', agent: 'Device' },
]
test('Old histories need no migration. Pinning does not change the conversation sort order or body.', () => {
  let state = readProjects(null)
  assert.deepEqual(
    groupChats(rows, state, '', 'en').others.map((r) => r.item),
    rows,
  )
  state = togglePin(togglePin(state, 'a'), 'c')
  const shown = groupChats(rows, state, '', 'en')
  assert.deepEqual(
    shown.pinned.map((r) => r.item.id),
    ['c', 'a'],
  )
  assert.deepEqual(
    shown.others.map((r) => r.item.id),
    ['b'],
  )
  assert.deepEqual(
    groupChats(rows, togglePin(state, 'a'), '', 'en').others.map((r) => r.item.id),
    ['b', 'a'],
  )
})

test('Move, change folder, remove from project and delete folder all retain pin state; deleting chat cleans both indexes', () => {
  let state = changeFolder(readProjects(null), null, { name: 'First' })
  const a = state.folders[0].id
  state = changeFolder(state, null, { name: 'Second' })
  const b = state.folders[0].id
  state = moveChat(togglePin(state, 'a'), 'a', a)
  state = changeFolder(state, b, { collapsed: true, name: '第三个' })
  state = moveChat(state, 'a', b)
  assert.equal(state.folders[0].collapsed, false)
  assert.deepEqual(state.folders[1].members, [])
  assert.deepEqual(state.pinned, ['a'])
  const saved = readProjects(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(saved, state)
  assert.equal(moveChat(state, 'a', 'missing'), state)
  assert.deepEqual(moveChat(state, 'a', null).folders[0].members, [])
  assert.deepEqual(changeFolder(state, b, null).pinned, ['a'])
  assert.deepEqual(forgetChat(state, 'a').folders[0].members, [])
  assert.deepEqual(forgetChat(state, 'a').pinned, [])
})

test('Search inside collapsed folders matches earlier turns and project names without duplicate hits', () => {
  const state = readProjects({
    pinned: ['a'],
    folders: [{ name: 'Materials', id: 'p', collapsed: true, members: ['a', 'c'] }],
  })
  const grouped = groupChats(rows, state, '', 'en')
  assert.equal(grouped.folders[0].rows.length, 2)
  const match = groupChats(rows, state, 'keyword', 'zh')
  assert.equal(match.pinned[0].match.index, 0)
  assert.equal(match.others.length + match.folders.length, 0)
  const project = groupChats(rows, state, 'material', 'en')
  assert.equal(project.pinned.length + project.others.length, 2)
  assert.equal(project.others[0].folderName, 'Materials')
  assert.equal(state.folders[0].collapsed, true)
})

test('Pinned and filed studies, including a study that becomes a chat and its linked results, survive the rolling limit', () => {
  const study = { time: '2026-01-01', title: 'Original', kind: 'atom' }
  const state = readProjects({
    pinned: ['pinned'],
    folders: [{ name: 'Materials', id: 'p', members: [study.time] }],
  })
  const chats = appendTurn([], study.time, { question: 'Follow up' }, 'en', '2026-02-02', study)
  let history = [{ time: 'pinned', title: 'Saved' }, { time: 'linked', thread: study.time }, study]
  for (let i = 0; i < 30; i++) history = addStudy({ time: String(i), title: 'Other' }, history, state)
  assert.equal(history.length, 15)
  assert.equal(history[11].time, '18')
  assert.deepEqual(
    history.slice(-3).map((r) => r.time),
    ['pinned', 'linked', study.time],
  )
  const recent = listRecent(chats, history)
  assert.equal(recent.length, 14)
  assert.equal(groupChats(recent, state, '', 'en').folders[0].rows[0].item.title, 'Original')
})

test('Corrupt or duplicate references never hide a conversation', () => {
  const state = readProjects({
    pinned: [null, 'a', 'a'],
    folders: [
      null,
      { id: 'x', name: 'First', members: ['a', 'a'] },
      { id: 'y', name: 'Second', members: ['a', 'b'] },
    ],
  })
  assert.deepEqual(state.pinned, ['a'])
  assert.deepEqual(
    state.folders.map((f) => f.members),
    [['a'], ['b']],
  )
})

test('Low storage preserves the newest and every protected result, and reports failure if those do not fit', () => {
  const projects = readProjects({ pinned: ['one'], folders: [{ name: 'x', id: 'y', members: ['two'] }] })
  const history = ['new', 'ignored', 'one', 'two'].map((time) => ({ time }))
  const attempts = []
  assert.equal(
    storeStudies(history, projects, (rows) => {
      attempts.push(rows.map((r) => r.time))
      return rows.length <= 3
    }),
    'reduced',
  )
  assert.deepEqual(attempts.at(-1), ['new', 'one', 'two'])
  assert.equal(history.length, 4)
  assert.equal(
    storeStudies(history, projects, () => false),
    'full',
  )
  assert.equal(
    storeStudies(history, projects, () => true),
    'ok',
  )
})

test('Long conversations keep linked results within the same 100-turn limit as appendTurn', () => {
  const projects = readProjects({ pinned: ['research'] })
  const origin = { time: 'research' }
  let rows = [origin]
  for (let i = 0; i < 120; i++) rows = addStudy({ time: String(i), thread: 'research' }, rows, projects)
  assert.equal(rows.length, 101)
  assert.equal(rows.at(-1), origin)
  assert.equal(rows[0].time, '119')
  assert.equal(rows[99].time, '20')
})
