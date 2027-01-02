import {
  wantsOnline,
  scopedData,
  limitedToLocal,
  onlineReply,
  providerError,
  userMaterial,
} from './research.js'
import { paperSummary } from './paperSummary.js'
import { askPersonal, isPersonal } from './personalModel.js'
import { cachedAtlas, syncAtlas, atlasURL, fetchAtlas } from './atlas.js'
import { parseFilter, needsAtlas, atlasStats, complexQuestion, modelInput } from './retrieval.js'
import { isPotentialQuestion } from './potentialSources.js'
import { docMatches, guide, paperDocs } from './knowledge.js'
import { readStore, writeStore } from './util.js'

export const hosted =
  globalThis.location?.origin === 'https://tmm-group.github.io' &&
  location.pathname.startsWith('/PerovPilot-Web/')
const gateway = 'https://perovpilot-api.gtangluck.chatgpt.site/api/answer'
let visitor
async function generate(model, payload, signal) {
  if (isPersonal(model)) return askPersonal(model, payload, signal)
  if (model === 'auto') {
    if (!hosted) throw Error('offline')
    visitor ||= readStore('visitor', null) || crypto.randomUUID()
    writeStore('visitor', visitor)
    payload.visitor = visitor
  } else payload.provider = model
  const response = await fetch(model === 'auto' ? gateway : '/api/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(payload.search ? 68000 : 45000)]),
  })
  if (response.status === 429) throw Error('limit')
  if (!response.ok) throw Error('HTTP ' + response.status)
  const result = await response.json()
  if (!result.answer?.trim()) throw Error('reply')
  return result
}

const localQuery = (q) => /本地|文献库|论文里|local paper|my library/i.test(q)
const library =
  /^(perovskite\s*)?atlas[?？ ]*$|数据库有哪些|有哪些.*数据|哪些.*数据库|atlas.*(介绍|来源|收录|包含|哪些|sources|coverage|datasets)|what (?:is|does) (?:perovskite )?atlas|数据来源|曲线库|哪些曲线|多少.*曲线|多少.*数据集/i
const followUp =
  /^那|呢|它|再|上述|刚才|上面|继续|前面|他们|它们|后者|两者|这个|这组|这篇|^what about|them|these|those|that|previous|above|continue|elaborate|more detail/i
const definition =
  /什么是|含义|定义|是啥|区别|怎么用|怎么计算|是什么意思|是什么|什么叫|如何使用|what (is|are|does)|difference|define|how (do i|to) (use|calculate)/i
const dataQuery =
  /atlas|数据库中|数据库里|最高|最低|中位|均值|平均|记录|认证|超过|筛选|统计|highest|lowest|median|average|records|count/i
export function route(q, plan, previous, force = false) {
  if (force || wantsOnline(q, previous)) return 'chat'
  if (
    !/仿真|模拟|simulate|run /i.test(q) &&
    (library.test(q) || (needsAtlas(q, previous?.filter) && (!definition.test(q) || dataQuery.test(q))))
  )
    return 'chat'
  if (/^(打开|前往|open|go to)\s*(atom|analyst|device|scholar|器件|文献|原子|数据|晶体计算)/i.test(q))
    return 'open'
  if (isPotentialQuestion(q) && plan.action !== 'scholar') return 'chat'
  if (
    previous?.simulation &&
    !complexQuestion(q) &&
    /换成|改成|再算|那|instead|what about/i.test(q) &&
    /([24]t|[pn]-?i-?[pn]|正置|倒置)/i.test(q)
  )
    return 'run'
  if (complexQuestion(q) || definition.test(q) || /\?|？|怎么|如何|能否|吗$|what|which|how /i.test(q))
    return 'chat'
  if (/查找|搜索|检索|search|find/i.test(q) && plan.action === 'scholar') return 'papers'
  if (plan.thicknesses.length || /厚度扫描|对比厚度|compare thickness/i.test(q)) return 'run'
  if (
    /模拟|仿真|算一下|计算.*效率|simulate|run .*cell/i.test(q) &&
    /器件|电池|叠层|光伏|[ij][–-]?v|[pn]-?i-?[pn]|tandem|cell|device|迟滞|效率|drift/i.test(q) &&
    !/slme|dft|vasp/i.test(q)
  )
    return 'run'
  return 'chat'
}
export function simulationOptions(q, previous) {
  const arch = /n[- ]?i[- ]?p|正置/i.test(q) ? 'nip' : /p[- ]?i[- ]?n|倒置/i.test(q) ? 'pin' : null
  const tandem = /叠层|[24]t|tandem|四端|两端/i.test(q)
  const scan = /离子|迟滞|滞后|hysteresis|正反扫/i.test(q)
  if (tandem)
    return { connection: /4t|四端/i.test(q) ? '4T' : '2T', ...(arch ? { top: { architecture: arch } } : {}) }
  if (arch || scan || /多层|异质结|stack/i.test(q))
    return { architecture: arch || previous?.simulation?.architecture || 'pin', scan }
  return null
}
export async function respond({
  question,
  attached = false,
  lang,
  turns,
  papers,
  studies,
  model,
  force,
  share,
  signal,
  status,
}) {
  const t = (en, zh) => (lang === 'zh' ? zh : en)
  const previous = turns.at(-1)
  const complex = complexQuestion(question)
  const followPrivate = !!(
    previous?.private &&
    (/这|那|呢|上面|刚才|继续|它|该文|他们|those|them|previous|above|my |this (?:paper|result)/i.test(
      question,
    ) ||
      question.length < 14)
  )
  const privateQuery = attached || userMaterial(question) || followPrivate
  const restricted = limitedToLocal(question)
  const online = !privateQuery && wantsOnline(question, previous)
  const local = t('Local search', '本地检索')
  const offline = t(
    'Online search is off. Select Auto or a configured model beside Send.',
    '联网检索已关闭。可在发送键旁选择 Auto 或已配置的模型。',
  )
  const search = async (filter, gap = '', explicit = false) => {
    if (!model)
      return {
        question,
        answer: gap || offline,
        warning: gap ? offline : '',
        source: local,
        filter,
        evidence: [],
      }
    try {
      signal.throwIfAborted()
      return await onlineReply({
        question,
        lang,
        turns,
        model,
        signal,
        status,
        filter,
        gap,
        generate,
        explicit,
      })
    } catch (e) {
      signal.throwIfAborted()
      return {
        question,
        answer:
          gap ||
          t('No verified online results are available for this question.', '本次未能获得可核验的在线结果。'),
        source: local,
        warning: providerError(e, model, t),
        filter,
        evidence: [],
      }
    }
  }
  if (online) return search(undefined, '', true)
  const overview =
    /(?:atlas|数据库|器件库).*(?:总数|有多少|几条|多少条|how many|size)|how many (?:records|devices|papers) (?:does|in).*atlas/i.test(
      question,
    ) &&
    !/p[- ]?i[- ]?n|n[- ]?i[- ]?p|[12]\d{3}|认证|超过|大于|低于|[<>]|室内|pce|voc|jsc|[A-Z][a-z]?\d|基于|收录了多少.*曲线/i.test(
      question,
    )
  const potential = isPotentialQuestion(question) && !/\batlas\b|器件数据库/i.test(question)
  const lookup = !attached && !potential && (library.test(question) || overview)
  const atlas =
    !potential &&
    !lookup &&
    (!complex || scopedData(question) || dataQuery.test(question)) &&
    !attached &&
    needsAtlas(question, previous?.filter) &&
    (!definition.test(question) || dataQuery.test(question))
  const follow =
    previous && (followUp.test(question) || (complex && question.length < 18 && !guide(question, lang)))
  let docs = attached ? paperDocs(papers, lang) : docMatches(question, papers, studies, lang)
  const paper =
    studies[0]?.kind === 'scholar' && studies[0]?.records?.length === 1 ? studies[0].records[0] : null
  const paperFollow =
    paper?.evidence?.length &&
    !atlas &&
    !lookup &&
    !attached &&
    /这篇|该文|论文中|这项研究|测试条件|工艺参数|制备工艺|这篇文章|热循环|配方|稳定性呢|this paper|this study|testing conditions|fabrication conditions/i.test(
      question,
    )
  let filter = follow && !guide(question, lang) ? previous?.filter : undefined
  let table
  let answer = '',
    links = [],
    warning = ''
  let source = local
  if (atlas) {
    filter = parseFilter(question, previous?.filter)
    status(t('Reading Atlas…', '正在读取 Atlas…'))
    try {
      let db = await cachedAtlas()
      if (!db?.rows[0] || !Object.hasOwn(db.rows[0], 'stack')) db = await syncAtlas()
      signal.throwIfAborted()
      const result = atlasStats(db.rows, filter, lang)
      source = 'Atlas · ' + db.manifest.accessed
      const specific = scopedData(question) || filter.id || filter.doi || restricted
      const countQuestion = /多少条|几条|数量|多少个|how many|count/i.test(question)
      if (!result.valid && !(result.matched && (filter.id || filter.doi))) {
        const gap =
          'Atlas · ' +
          result.conditions +
          ' · ' +
          (result.matched
            ? t(
                'No valid ' + filter.metric.toUpperCase() + ' values for the matched records.',
                '匹配记录没有可用的 ' + filter.metric.toUpperCase() + ' 数值。',
              )
            : t(
                '0 matching records in this snapshot. This does not rule out published results.',
                '此快照中有 0 条匹配记录，不能据此判断是否已有文献报道。',
              ))
        if (!specific && !countQuestion && !privateQuery) return search(filter, gap, true)
        return {
          question,
          filter,
          source,
          answer: gap,
          links: result.links,
          evidence: [{ title: source, text: gap, page: 'Analyst', url: atlasURL }],
        }
      }
      answer = result.answer
      table = result.table
      links = result.links
      docs.unshift({
        title: source,
        text: answer + ' ' + links.map((l) => l.label).join(' '),
        url: atlasURL,
        page: 'Analyst',
      })
    } catch {
      signal.throwIfAborted()
      const gap = t(
        'Atlas could not be loaded. Local statistics are unavailable.',
        '暂时无法读取 Atlas，本地统计不可用。',
      )
      if (!restricted && !scopedData(question) && !privateQuery && !filter.id && !filter.doi)
        return search(filter, gap, true)
      return {
        question,
        filter,
        source,
        answer: gap,
        warning: t('Retry in Analyst.', '请在 Analyst 重试。'),
        evidence: [],
      }
    }
  } else if (lookup) {
    const card = guide('atlas sources', lang)
    docs = [{ ...card, url: atlasURL }]
    answer = card.text
    try {
      const cache = await cachedAtlas()
      const m =
        cache?.manifest ||
        JSON.parse(new TextDecoder().decode(await fetchAtlas('data/manifest.json', 128000)))
      const fmt = (n) => n.toLocaleString('en-US')
      answer +=
        '\n\n' +
        m.accessed +
        ' · ' +
        fmt(m.records) +
        t(' devices · ', ' 条器件记录 · ') +
        fmt(m.publications) +
        t(' publications', ' 篇论文') +
        '\n' +
        Object.entries(m.datasets)
          .map(([k, v]) => k + ' ' + fmt(v))
          .join(' · ')
      answer +=
        '\n' +
        t('Stability tests ', '稳定性测试 ') +
        fmt(m.coverage.stability_measured) +
        ' · T80 ' +
        fmt(m.coverage.measured_with_t80)
      source = 'Atlas · ' + m.accessed
      docs[0].text = answer
    } catch {
      if (overview) warning = t('Snapshot counts unavailable.', '暂时无法核对快照记录数。')
    }
  } else {
    if (
      follow &&
      !attached &&
      !definition.test(question) &&
      !guide(question, lang) &&
      previous.evidence?.length
    )
      docs = [...previous.evidence, ...docs].filter(
        (d, i, a) => a.findIndex((x) => x.title === d.title) === i,
      )
    if (paperFollow) {
      const text = paperSummary(paper, lang, question)
      const detail = { ...paperDocs([paper], lang)[0], text }
      docs = [detail, ...docs.filter((d) => d.title !== detail.title)]
    }
    if (docs[0]) answer = docs[0].text
    if (!answer && previous && /上一(个|次|轮).*问|刚才问|what did i ask/i.test(question))
      return { question, answer: previous.question, source: local, private: previous.private, evidence: [] }
  }
  // A word like “PCE” is not by itself an answer to a detailed research question.
  const card = guide(question, lang)
  const simple =
    card &&
    (card.page === 'Pilot' ||
      definition.test(question) ||
      question.length < 16 ||
      /^(?:how (?:do i|to) (?:use|calculate)|how is SLME calculated|what is|define)\b/i.test(question))
  if (!privateQuery && !share && !localQuery(question) && !atlas && !lookup && docs[0]?.private) {
    docs = docs.filter((d) => !d.private)
    answer = docs[0]?.text || ''
  }
  const grounding = atlas || lookup || docs[0]?.private || simple
  const direct =
    grounding &&
    !complex &&
    !/帮我|帮忙|应用于|能否|是否|推导|评估|诊断|推荐|策略|讨论|方案|有何|怎样|给出|针对|差异|影响|进一步|展开|详细|优化|怎么做|如何(?!使用|计算)|how (can|would|should)|predict|evaluate|discuss|detailed|suggest|compare .*with|advantage|can you/i.test(
      question,
    ) &&
    (!follow || atlas || lookup || definition.test(question) || docs[0]?.private) &&
    !(
      (previous?.provider || previous?.source?.includes('deepseek')) &&
      follow &&
      !definition.test(question) &&
      !atlas
    )
  const need = force || !direct
  if (need && !attached) {
    try {
      const { searchMethods } = await import('./manuals.js')
      const hits = searchMethods(question, guide(question, lang))
      if (!docs.length && !answer && !atlas && hits.length) answer = hits[0].text
      docs = [...docs.slice(0, 4), ...hits]
    } catch {
      /* Offline readers retain the built-in cards and the user's data. */
    }
  }
  docs = docs.slice(0, 6).map(({ title, text, page, private: priv, url }) => ({
    title,
    text: text.slice(0, 1000),
    page,
    private: !!priv,
    url,
  }))
  const localOnly = !!(
    privateQuery ||
    docs[0]?.private ||
    (follow && previous.private && !definition.test(question) && !atlas)
  )
  const safe = docs.filter((d) => share || !d.private)
  const groundedFollow =
    previous &&
    !previous.private &&
    (follow || complex) &&
    !!(previous.filter || previous.research) &&
    /这|那|它们|上面|上述|两组|两种|差异|不同|them|those|differ|these|above|that|previous/i.test(question)
  if (
    need &&
    model &&
    !restricted &&
    !localOnly &&
    !atlas &&
    !lookup &&
    !groundedFollow &&
    !scopedData(question) &&
    (complex || !card || !simple)
  )
    return search()
  if (need && model && !restricted && (!localOnly || share) && (!atlas || answer)) {
    const payload = modelInput(question, lang, turns, docs, share)
    status(
      t('Checking evidence with ', '正在结合检索结果调用 ') +
        (model.endsWith('kimi')
          ? 'Kimi'
          : model === 'custom' || model === 'personal-compatible'
            ? t('Custom', '自定义模型')
            : 'DeepSeek') +
        '…',
    )
    try {
      signal.throwIfAborted()
      const ai = await generate(model, payload, signal)
      return {
        question,
        answer: ai.answer,
        source: ai.model,
        provider: model,
        filter,
        links,
        evidence: safe,
        private: safe.some((x) => x.private) || !!(share && turns.slice(-5).some((x) => x.private)),
        warning: ai.truncated
          ? t('Length limit reached. Ask a follow-up.', '已达到长度上限，可继续追问。')
          : '',
      }
    } catch (e) {
      signal.throwIfAborted()
      warning = providerError(e, model, t)
    }
  } else if (need && !warning) {
    warning =
      !restricted && localOnly && model && !share
        ? t(
            'Private results stay local. Sharing is off in Settings.',
            '本地资料受到保护。可在设置中允许模型读取相关摘要。',
          )
        : t('Local evidence only. Model reasoning is disabled.', '当前仅显示本地检索依据，未启用模型推理。')
  }
  if (!answer)
    answer = t(
      'No matching evidence. Add a metric, material, DOI or import a paper in Scholar.',
      '未检索到足够依据。可补充指标、材料、DOI 或在「文献助手」导入论文。',
    )
  return {
    question,
    answer,
    source,
    table,
    filter,
    links,
    warning,
    evidence: docs.slice(0, need ? 4 : 1),
    private: localOnly || docs.slice(0, need ? 4 : 1).some((d) => d.private),
  }
}
