import { readStore, writeStore } from './util.js'

export const agents = ['Pilot', 'Scholar', 'Analyst', 'Atom', 'Device']
export function studyAgent(s) {
  if (agents.includes(s?.agent)) return s.agent
  if (s?.kind === 'atom') return 'Atom'
  if (s?.kind === 'scholar') return 'Scholar'
  if (s?.fit?.shap || ['ml', 'jv'].includes(s?.kind)) return 'Analyst'
  return !s || ['plan', 'demo'].includes(s.kind) ? 'Pilot' : 'Device'
}
export function messageAgent(m) {
  if (agents.includes(m.agent)) return m.agent
  if (m.filter || /^atlas/i.test(m.source)) return 'Analyst'
  if (m.simulation) return 'Device'
  if (agents.includes(m.source)) return m.source
  const page = m.evidence?.[0]?.page
  return agents.includes(page) ? page : 'Pilot'
}
export function shortTitle(text, lang = 'en') {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:请问|请你|请|麻烦|可以|帮我|能否|能不能|我想知道|我想|关于|一下|please |can you |could you |tell me about )+/i,
      '',
    )
    .replace(/(?:[。？，！?!.]|好吗|吗|呢|吧|一下)+$/g, '')
    .trim()
  const chars = Array.from(clean)
  const max = /[一-鿿]/.test(clean) ? 19 : 39
  return !clean
    ? lang === 'zh'
      ? '新对话'
      : 'New chat'
    : chars.length <= max
      ? clean
      : chars
          .slice(0, max)
          .join('')
          .replace(/\s+\S{1,6}$/, '') + '…'
}
export function dialogTitle(m, lang) {
  const q = m.question || ''
  const zh = /[一-鿿]/.test(q) || lang === 'zh'
  const t = (en, cn) => (zh ? cn : en)
  const f = m.filter
  if (f) {
    const key = f.id || f.doi
    if (key) return shortTitle(key, lang)
    const tag = { voc: 'Voc', jsc: 'Jsc', pce: 'PCE', t80: 'T80', gap: 'Eg', ff: 'FF' }[f.metric] || 'PCE'
    const arch = f.archs?.[0]
    const stat =
      {
        max: t('maximum', '最高值'),
        min: t('minimum', '最低值'),
        median: t('median', '中位数'),
        mean: t('mean', '平均值'),
      }[f.stat] || ''
    if (f.archs?.length === 2)
      return shortTitle(
        [f.year, ...(f.terms || []), t(tag + ' by architecture', '正倒置 ' + tag + ' 对比')]
          .filter(Boolean)
          .join(' '),
        lang,
      )
    return shortTitle(
      [f.year, ...(f.terms || []), arch || f.source?.toUpperCase() || 'Atlas', tag, stat]
        .filter(Boolean)
        .join(' '),
      lang,
    )
  }
  if (m.simulation?.connection) return m.simulation.connection + t(' tandem simulation', ' 叠层器件仿真')
  if (m.simulation?.architecture)
    return (
      (m.simulation.architecture === 'nip' ? 'n-i-p' : 'p-i-n') +
      (m.simulation.scan ? t(' hysteresis', ' 迟滞分析') : t(' device simulation', ' 器件仿真'))
    )
  if (m.simulation && /nm|厚度/.test(q)) return t('Absorber thickness comparison', '吸收层厚度对比')
  if (m.paperTitle) return shortTitle(m.paperTitle, lang)
  if (
    /^(how (is|do you calculate) |如何计算|怎么算|怎么计算|什么是|what is )?\s*slme( calculated|怎么计算|怎么算|是什么)?[?？。. ]*$/i.test(
      q,
    )
  )
    return t('SLME', 'SLME 效率预测')
  const topic = q
    .replace(
      /^(?:帮我|请|解释|介绍|总结|比较|分析|对比|查询|查找|一下|什么是|什么叫|[Ww]hat (?:are|is) (?:the )?)+/,
      '',
    )
    .replace(/是什么[？?]?$/, '')
    .trim()
  return shortTitle(topic || q, lang)
}
export function appendTurn(list, id, message, lang, now = new Date().toISOString(), origin) {
  const prev = list.find((x) => x.id === id)
  const intro =
    prev?.turns.length === 1 &&
    /^(你好|hello|hi|您好|你是谁|你能做什么)[.?!。！？ ]*$/i.test(prev.turns[0].question)
  const m = { ...message, agent: messageAgent(message) }
  const update = !prev || (!prev.manual && intro)
  const chat = {
    ...prev,
    id,
    updated: now,
    agent: update ? (origin ? studyAgent(origin) : m.agent) : prev.agent,
    title: update ? origin?.title || dialogTitle(m, lang) : prev.title,
    turns: [...(prev?.turns || []), m].slice(-100),
  }
  return [chat, ...list.filter((x) => x.id !== id)]
}
export function listRecent(chats, history) {
  const ids = new Set(chats.map((x) => x.id))
  return [
    ...chats,
    ...history
      .filter((x) => !x.thread && !ids.has(x.time))
      .map((x) => ({ id: x.time, title: x.title, agent: studyAgent(x), updated: x.time, study: true })),
  ].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))
}

// Store one thread per row, independently of large simulation arrays and PDF extracts.
// Fall back to browser storage for file:// and restricted environments.
let db
function open() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('perovpilot-conversations', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('threads', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}
async function useDB(type, fn) {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('threads', type)
    const r = fn(tx.objectStore('threads'))
    tx.oncomplete = () => resolve(r?.result)
    tx.onabort = () => reject(tx.error)
  })
}
export async function getChats(lang) {
  const recent = await useDB('readonly', (s) => s.getAll()).catch(() => [])
  const pending = readStore('chatBackup', [])
  const all = [...new Map([...recent, ...pending].map((x) => [x.id, x])).values()].sort((a, b) =>
    b.updated.localeCompare(a.updated),
  )
  if (!all.length) {
    const legacy = readStore('turns', [])
    if (legacy.length) {
      let list = []
      for (const m of legacy) list = appendTurn(list, 'legacy', m, lang)
      return list
    }
  }
  return all
}
export async function saveChat(item) {
  try {
    await useDB('readwrite', (s) => s.put(item))
    const pending = readStore('chatBackup', [])
    if (pending.length)
      writeStore(
        'chatBackup',
        pending.filter((x) => x.id !== item.id),
      )
  } catch {
    if (!writeStore('chatBackup', [item, ...readStore('chatBackup', []).filter((x) => x.id !== item.id)]))
      return false
  }
  if (item.id === 'legacy') writeStore('turns', [])
  return true
}
export async function dropChat(id) {
  const backup = readStore('chatBackup', [])
  writeStore('chatBackup', id ? backup.filter((x) => x.id !== id) : [])
  if (!id || id === 'legacy') writeStore('turns', [])
  await useDB('readwrite', (s) => (id ? s.delete(id) : s.clear())).catch(() => {})
}
