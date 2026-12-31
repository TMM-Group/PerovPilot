import { isPersonal, connection } from './personalModel.js'
import { parseFilter, modelInput } from './retrieval.js'
import { searchPapers } from './paperSearch.js'

// Classify the request before interpreting the year as another Atlas filter.
const current =
  /最新|近期|当前.{0,12}(?:纪录|记录|效率|进展|发表|报道)|最近.{0,6}(报道|研究|论文|进展|发表|数据|文献)|现阶段|新进展|迄今|截至|截止到|目前|如今|至今|时至今日|今年|现有.{0,6}纪录|[世全]界纪录|世界记录|效率纪录|效率记录|最高认证|最高(?:光电转换)?效率(?:是|有|达到)|最高PCE(?:是|有|达到)|\b(latest|recent|recently|nowadays|currently|as of|to date|this year|world records?|state[- ]of[- ]the[- ]art|record[- ]breaking|newest)\b|\bcurrent (?:world |certified |efficiency |research |published |best )*(?:records?|literature|reports?|status|efficienc(?:y|ies))\b/i
const seek =
  /联网|上网|在线搜|在线查|全网|网上查|网上搜|网络检索|搜索引擎|查一下.*文献|\b(?:search the web|search online|web search|google scholar|look up online)\b/i
const publications =
  /报道|报导|已发表|研究进展|新文献|新论文|研究现状|有哪些.{0,8}(?:论文|文献)|(?:推荐|查找|搜索|检索|搜一下|找几篇).{0,25}(?:论文|文献|papers?)|(?:19|20)\d\d.*(?:论文|文献|成果)|\b(?:recent publications?|published|reported|publications?|literature review|find papers|search for papers)\b/i
const confine =
  /只(?:用|看|查|根据|依据|统计|从|在).{0,6}(?:本地|知识库|atlas|数据库|文献库|山海)|不要联网|不联网|禁止联网|无需联网|离线|local only|offline only|only (?:in |use )?(?:the )?(?:atlas|local|database)|(?:atlas|database|library) only|do (?:not|n't) (?:search|browse|go online)/i
const localDocs =
  /上传|附件|这篇(?:文章|文献|论文)|该(?:文|论文)|(?:本地|我的|本次|这个).{0,6}(?:数据|计算|曲线|实验|器件|测量|记录|文件|结果|文献|论文|库|模拟)|当前的?(?:模拟结果|实验数据|文件|测量结果)|山海|\b(?:my (?:own |current )?(?:sample|measurement|results?|files?|data|paper|library|cell)|attached|upload(?:ed)?|this (?:paper|file|study|measurement)|local library|shanhai)\b/i
const dataset = /atlas|数据库|器件库|数据集|pdp-|nomad-|perla-|\b(?:pdp|perla|nomad)\b/i
const newDomain =
  /声子|铁电|压电|热电|催化|发光|(?:^|\W)(?:ferroelectric|piezoelectric|phonons?|catalysis|leds?|electroluminescen\w*)(?:\W|$)|换个(?:话题|问题)|new topic/i
export function limitedToLocal(q) {
  return confine.test(q)
}
export function userMaterial(q) {
  return localDocs.test(q)
}
export function scopedData(q) {
  return dataset.test(q) && !seek.test(q)
}
export function wantsOnline(q, previous) {
  if (confine.test(q) || localDocs.test(q)) return false
  if (seek.test(q)) return true
  if (dataset.test(q) && !/库外|以外|之外|之外的|没有.{0,12}(?:上网|查)|outside/.test(q)) return false
  if (/(?:目前|最新|current).{0,6}(?:版本|设置|配置|模型名|浏览器|version|settings|setup)/i.test(q))
    return false
  if (current.test(q) || publications.test(q)) return true
  return (
    !!previous?.research &&
    /^(?:那|换成|再查|只看|有没有|作者|出处|来源|doi|哪篇|what about|which paper|source|how about)|(?:19|20)\d\d年|呢[？? ]*$/i.test(
      q,
    )
  )
}

// Preserve a follow-up's topic, but never silently carry an old date into a request for newer work.
export function researchScope(question, previous, fallbackFilter) {
  const prior =
    previous?.private || newDomain.test(question) ? null : previous?.research?.filter || previous?.filter
  const inherit = prior && !/叠层|tandem|硅电池|\b(?:2t|4t)\b/i.test(question)
  const f = parseFilter(
    question,
    inherit ? { archs: prior.archs, metric: prior.metric, terms: prior.terms } : undefined,
  )
  if (!f.year && !current.test(question)) f.year = fallbackFilter?.year || previous?.research?.filter?.year
  const genericReport =
    !previous &&
    /^(?:(?:19|20)\d\d年?|目前|为止|最新|的|报道|进展|今年|最近|数据|成果|效率|截至|[，。？? ])+$/.test(
      question,
    )
  const solar = !!(
    inherit ||
    fallbackFilter ||
    genericReport ||
    /钙钛矿.{0,8}(?:电池|效率|光伏)|钙钛矿太阳能|perovskite (?:photovoltaic|solar)|p[- ]?i[- ]?n|n[- ]?i[- ]?p|倒置电池|正置电池/i.test(
      question,
    )
  )
  const summary = solar
    ? [
        'Perovskite solar cells',
        ...f.terms,
        f.archs.join(' vs '),
        inherit || /PCE|效率|Voc|Jsc|填充因子|电压|带隙|T80|\bFF\b/i.test(question)
          ? f.metric.toUpperCase()
          : null,
        f.year,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  return { filter: solar ? f : null, summary }
}

const dateToday = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10)
const verified = (rows) =>
  Array.isArray(rows)
    ? rows.filter((row) => row && typeof row.title === 'string' && /^https?:\/\//i.test(row.url)).slice(0, 8)
    : []
// DeepSeek's inline numbers refer to the tool's internal list. The URLs we receive
// can be deduplicated, filtered and reordered, so they cannot be indexed by these numbers.
function webAnswer(answer) {
  return answer
    .replace(/[ \t]*\[(?:citation|ref)[:：]\s*\d+\]/gi, '')
    .replace(
      /[ \t]*(?:\[[1-9]\d?(?:[,，、–-]\s*[1-9]\d?)*\](?!\())+(?=[ \t]*(?:[。，、；：！？),.!?;]|$))/gm,
      '',
    )
}
export async function onlineReply({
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
}) {
  const t = (en, zh) => (lang === 'zh' ? zh : en)
  const previous = turns.at(-1)
  const research = researchScope(question, previous, filter)
  const label = model.endsWith('kimi')
    ? 'Kimi'
    : model === 'custom' || model === 'personal-compatible'
      ? t('Custom', '自定义模型')
      : 'DeepSeek'
  const native =
    label === 'DeepSeek' && (model !== 'personal-deepseek' || connection(model) === 'deepseek-flash')
  const readPapers = async () => {
    if (!research.filter) return []
    status(t('Searching Europe PMC…', '正在检索 Europe PMC 文献…'))
    return searchPapers({
      question: question + ' ' + research.summary,
      filter: research.filter,
      lang,
      signal,
    })
  }
  let papers = native ? [] : await readPapers()
  signal.throwIfAborted()
  const context = papers.map((p) => ({ ...p, title: p.date + ' · ' + p.title }))
  const payload = modelInput(question, lang, turns, context, false)
  if (research.summary || gap)
    payload.context.push(['Search scope', research.summary, gap].filter(Boolean).join(' · ').slice(0, 560))
  if (native) payload.search = true
  // Clarify short follow-ups for the search planner. Keep the original wording in the UI and history.
  if (research.summary && explicit) {
    const comparison = research.filter.archs?.length && !/叠层|tandem/i.test(question)
    const focus = comparison
      ? t(
          'Limit results to these single-junction architectures. Search each separately. Give a recent primary publication with its title, journal and date per architecture, omit all tandems.',
          '仅查单结器件，分别检索各结构，每种给一篇近期原始论文，注明题名、期刊和发布日期，排除叠层。',
        )
      : ''
    const request =
      (native
        ? t('Search the web for primary sources. Scope: ', '请联网查证原始来源。检索范围为 ')
        : t(
            'Use only the indexed papers provided in context. Scope: ',
            '仅依据提供的文献检索结果回答，检索范围为 ',
          )) +
      research.summary +
      '。' +
      focus +
      t(' Answer in at most 220 words.', '用中文简要回答，不超过 350 字。')
    if (question.length + request.length < 1798) payload.question = question + '\n' + request
  }
  status(
    native
      ? t('DeepSeek · Looking up sources…', 'DeepSeek · 正在联网检索…')
      : label + t(' · Checking evidence…', ' · 正在核对依据…'),
  )
  let ai, problem
  try {
    ai = await generate(model, payload, signal)
  } catch (err) {
    signal.throwIfAborted()
    problem = err
  }
  signal.throwIfAborted()
  const sources = ai?.searched ? verified(ai.webSources) : []
  // Do not silently substitute a second model call if the provider skipped search.
  if (!sources.length && !papers.length && native && (explicit || gap)) papers = await readPapers()
  signal.throwIfAborted()
  const webSources = sources.length ? sources : papers.map(({ title, url, date }) => ({ title, url, date }))
  if (problem && !papers.length) throw problem
  const paperList = papers.length && (native || problem)
  const unverified = !webSources.length && (explicit || gap)
  const paperAnswer =
    t(
      'Related papers from Europe PMC. Check the original measurements before comparing efficiencies.',
      'Europe PMC 检索到以下相关论文。比较效率前请核对原文中的器件结构与认证条件。',
    ) +
    '\n' +
    papers.map((p, i) => '[' + (i + 1) + '] ' + p.date + ' · ' + p.title + '\n' + p.text).join('\n\n')
  return {
    question,
    research,
    agent: research.filter || webSources.length ? 'Scholar' : 'Pilot',
    provider: paperList ? undefined : model,
    source: paperList ? 'Europe PMC' : ai.model,
    answer: paperList
      ? paperAnswer
      : unverified
        ? t(
            'I could not verify a current source for this question. Please retry or specify a material or paper.',
            '本次未取得可核验的在线来源，暂时无法确认最新报道。可重试或补充材料名称和论文线索。',
          )
        : sources.length
          ? webAnswer(ai.answer)
          : ai.answer,
    webSources,
    webProvider: sources.length ? 'DeepSeek' : papers.length ? 'Europe PMC' : undefined,
    checkedAt: webSources.length ? dateToday() : undefined,
    warning: [
      gap,
      paperList
        ? problem
          ? providerError(problem, model, t)
          : t(
              'DeepSeek returned no verifiable links. Showing independent literature results.',
              'DeepSeek 未返回可核验链接，已单独检索文献。',
            )
        : unverified
          ? t('Online lookup not verified.', '联网检索未能核实。')
          : ai.truncated
            ? t('Length limit reached. Ask a follow-up.', '已达到长度上限，可继续追问。')
            : '',
    ]
      .filter(Boolean)
      .join(' '),
    evidence: [],
    links: [],
    private: false,
  }
}

export function providerError(e, model, t) {
  return e.message === 'key'
    ? t('The provider rejected your key. Check Settings.', '服务商拒绝了密钥，请在设置中检查。')
    : model === 'personal-compatible' && e.message !== 'rate' && e.message !== 'balance'
      ? t(
          'Could not reach this model. Check the endpoint, model ID, key and whether the server allows cross-origin browser requests (CORS).',
          '自定义模型请求失败。请核对接口地址、模型名和密钥，并确认服务端允许浏览器跨域访问（CORS）。',
        )
      : e.message === 'balance'
        ? t('Check your account balance.', '请检查模型账户余额。')
        : e.message === 'rate'
          ? t('The provider is rate limiting requests.', '服务商限制了调用频率，请稍后重试。')
          : isPersonal(model)
            ? t(
                'Provider unavailable. Check the model ID, connection and key in Settings.',
                '个人接口不可用，请检查设置中的模型名、网络与密钥。',
              )
            : e.message === 'limit'
              ? t(
                  'Request limit reached. Try later or after midnight in Beijing.',
                  '请求过快或今日额度已用完。请稍后或北京时间次日再试。',
                )
              : t('Model unavailable. Showing only local evidence.', '模型暂时不可用，仅显示本地检索依据。')
}
