// Deterministic statistics use a structured filter, never a generated SQL expression.
const mappings = {
  pce: ['PCE', '%'],
  voc: ['Voc', ' V'],
  jsc: ['Jsc', ' mA/cm²'],
  ff: ['FF', '%'],
  t80: ['T80', ' h'],
  gap: ['Eg', ' eV'],
}
const clean = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .toLowerCase()
    .trim()
export const numerical = (v) => (Number.isFinite(v) ? String(+v.toFixed(3)) : '—')
const architecture = /\b([pn])\s*[- ]?i\s*[- ]?([pn])\b/gi
const materials =
  /\b(?:MA|FA|Cs)(?:Pb|Sn)(?:I|Br|Cl)3\b|\b(?:NiO[x]?|SnO2|TiO2|ZnO|Spiro(?:-?OMeTAD|-?MeOTAD)?|PTAA|C60|PCBM|PEDOT|MeO-2PACz|2PACz|LiF|BCP|CuSCN|P3HT|Al2O3|ZnMgO)\b/gi
const statQuestion =
  /平均|最高|最低|最大|最小|中位|多少|数量|分布|统计|几条|几篇|对比|比较|筛选|超过|低于|记录|排名|排第|数据集|\b(?:avg|mean|median|highest|lowest|maximum|max|min|best|worst|count|papers|many|compare|records|rank|top|vs)\b/i
export const complexQuestion = (q) =>
  /为什么|为何|机理|机制|导致|影响|作用原理|原理是什么|如何.{0,20}(?:变化|降低|改变|实现|改善|调控)|(?:会|能).{0,12}吗|设计|建议|原因|解释|改进|怎么提高|如何提高|提升|怎么样|分析一下|如何优化|有何影响|why|how (?:does|can|would|will)|affect|impact|mechanism|explain|improve|suggest|recommend|hypothesis|design|optimi[sz]e/i.test(
    q,
  )

export function parseFilter(input, last) {
  const q = clean(input)
  const follow =
    !!last && q.length < 240 && !/重新|重置|全部器件|所有器件|清除筛选|start over|reset|all devices/.test(q)
  const prev = follow ? last : {}
  const detected = [
    ...new Set([...q.matchAll(architecture)].filter((m) => m[1] !== m[2]).map((m) => m[1] + '-i-' + m[2])),
  ]
  const both = /正反两种|两种结构|正置和倒置|倒置和正置|两类结构/.test(q)
  const archs = both
    ? ['p-i-n', 'n-i-p']
    : detected.length
      ? detected
      : /反式|倒置/.test(q)
        ? ['p-i-n']
        : /正式结构|正置/.test(q)
          ? ['n-i-p']
          : /不限结构|所有结构/.test(q)
            ? []
            : prev.archs || []
  const terms = [...new Set(q.match(materials) || [])]
  const year = q.match(/(?<![.\d])(?:19|20)\d{2}(?!\d)/)?.[0]
  const metric = /t\s*80|寿命/.test(q)
    ? 't80'
    : /voc|开路电压/.test(q)
      ? 'voc'
      : /jsc|短路电流/.test(q)
        ? 'jsc'
        : /\bff\b|填充因子/.test(q)
          ? 'ff'
          : /带隙|band ?gap/.test(q)
            ? 'gap'
            : /pce|效率/.test(q)
              ? 'pce'
              : prev.metric || 'pce'
  const source = q.match(/\b(?:nomad|pdp|perla)\b/)?.[0]
  const doi = q.match(/10\.\d{4,9}\/[-._;()/:\w]+/)?.[0]?.replace(/[.?]$/, '')
  const id = q.match(/\b(?:pdp|nomad|perla)-[\w-]+/)?.[0]
  const op = q.match(
    /(大于等于|小于等于|不低于|高于|超过|大于|小于|低于|至少|>=|<=|>|<|≥|≤|above|below|over)\s*(\d+(?:\.\d+)?)/,
  )
  const threshold = op
    ? {
        op: ['大于等于', '不低于', '至少', '>=', '≥'].includes(op[1])
          ? '>='
          : ['小于等于', '<=', '≤'].includes(op[1])
            ? '<='
            : ['低于', '小于', 'below', '<'].includes(op[1])
              ? '<'
              : '>',
        value: Number(op[2]),
      }
    : /不限|取消阈值|all values/.test(q) || metric !== prev.metric
      ? null
      : prev.threshold
  const mode = /室内|弱光|indoor/.test(q)
    ? 'indoor'
    : /全部光照|所有光照|all light|all illumination/.test(q)
      ? 'all'
      : /标准|太阳光|一倍|am ?1\.5|one sun/.test(q)
        ? 'sun'
        : source && source !== 'pdp'
          ? 'all'
          : prev.mode || 'sun'
  const stat = /中位|median/.test(q)
    ? 'median'
    : /平均|mean|average/.test(q)
      ? 'mean'
      : /最低|最小|lowest|minimum/.test(q)
        ? 'min'
        : /最高|最大|highest|maximum|best/.test(q)
          ? 'max'
          : prev.stat || 'all'
  const exact = !!(id || doi)
  const sameRecord =
    last &&
    (last.id || last.doi) &&
    /^(那|它|这个|这条|该|what about|voc|jsc|pce|ff|t80|带隙|结构)/.test(q) &&
    !detected.length &&
    !source &&
    !year &&
    !terms.length
  return {
    archs: exact ? [] : archs,
    terms: exact ? [] : terms.length ? terms : /所有材料|不限材料|所有组分/.test(q) ? [] : prev.terms || [],
    metric,
    source: exact ? '' : source || (/全部来源|all sources/.test(q) ? '' : prev.source || ''),
    year: exact ? null : year ? Number(year) : /不限年份|所有年份|all years/.test(q) ? null : prev.year,
    threshold: exact ? null : threshold,
    mode: exact ? 'all' : mode,
    stat,
    doi: doi || (sameRecord ? last.doi : undefined),
    id: id || (sameRecord ? last.id : undefined),
    certified:
      !exact &&
      (/仅认证|只看认证|certified only/.test(q) || (!!prev.certified && !/取消认证|含未认证/.test(q))),
  }
}
export function needsAtlas(input, last) {
  const q = clean(input)
  if (/(?:^|\s)10\.\d{4,9}\//.test(q)) return true
  if (/atlas|数据库|器件库|数据集里|文献库中.*器件|pdp-\d|nomad-|perla-|\b(?:pdp|nomad|perla)\b/.test(q))
    return true
  if (
    last &&
    (/那|呢|换成|其中|上一|继续|改成|它们|只看|仅认证|认证器件|不限|全部光照|室内|弱光|标准光|重置|清除筛选|[12]\d{3}年|what about|instead|those|them|only|all devices|all light|多少|中位数|平均值|最高值|最低值|^voc|^pce|^jsc|^ff/.test(
      q,
    ) ||
      q.match(architecture) ||
      q.match(materials)) &&
    !/模拟|计算|仿真|拟合|上传|本次|当前|我的|论文|原子|晶体|模拟器|simulate|fitted|slme|vasp|eigenval|poscar/.test(
      q,
    )
  )
    return true
  if (
    !/本次|上次|当前|我的|模拟|上传|厚度|仿真|论文|表格|计算|数据文件|simulate|my |this /.test(q) &&
    /pce|jsc|voc|填充因子|效率|器件/.test(q) &&
    /最高|最低|均值|中位数|平均值|最高值|highest|lowest|mean|median/.test(q)
  )
    return true
  return (
    statQuestion.test(q) &&
    !!(
      q.match(architecture) ||
      q.match(materials) ||
      /钙钛矿器件|器件记录|\bdevices?\b|认证器件|倒置器件/.test(q)
    ) &&
    !/模拟|厚度|仿真|simulate|nm\b/.test(q)
  )
}
function match(r, f) {
  if ((f.doi && clean(r.doi) !== f.doi) || (f.id && clean(r.id) !== f.id)) return false
  if (f.source && !clean(r.dataset).includes(f.source)) return false
  if ((f.year && r.year !== f.year) || (f.certified && !r.certified)) return false
  if (f.mode === 'sun' && (r.spectra !== 'AM 1.5' || r.intensity !== 100 || r.module !== false)) return false
  if (f.mode === 'indoor' && !/indoor/i.test(r.spectra)) return false
  if (
    !f.terms.every((term) =>
      clean([r.composition, r.etl, r.htl, r.additives, r.stack].join(' ')).includes(term),
    )
  )
    return false
  if (!f.threshold) return true
  const v = r[f.metric],
    a = f.threshold.value
  return Number.isFinite(v) && { '>': v > a, '<': v < a, '>=': v >= a, '<=': v <= a }[f.threshold.op]
}
export function atlasStats(rows, f, lang = 'zh') {
  const t = (en, zh) => (lang === 'zh' ? zh : en)
  const filtered = rows.filter((r) => match(r, f)),
    [metric, u] = mappings[f.metric]
  const conditions = [
    ...f.terms,
    f.id || f.doi,
    f.source,
    f.year,
    f.certified ? t('certified', '认证') : null,
    f.threshold && metric + ' ' + f.threshold.op + ' ' + f.threshold.value + u,
    f.mode === 'sun'
      ? t('AM 1.5, 100 mW/cm², single cells', 'AM 1.5，100 mW/cm²，单电池')
      : f.mode === 'indoor'
        ? t('Indoor light', '室内光')
        : t('All illumination conditions', '全部光照条件'),
  ]
    .filter(Boolean)
    .join(' · ')
  const links = [],
    groups = [],
    summary = []
  for (const a of f.archs.length ? f.archs : ['']) {
    const all = filtered.filter((r) => !a || r.architecture === a)
    const values = all.filter((r) => Number.isFinite(r[f.metric])).sort((l, r) => l[f.metric] - r[f.metric])
    const n = values.length
    const counts =
      (a ? a + ' · ' : '') +
      all.length.toLocaleString('en-US') +
      t(' records', ' 条记录') +
      t(', valid ', '，有效 ') +
      metric +
      ' ' +
      n.toLocaleString('en-US')
    if (!n) {
      summary.push({ arch: a, count: all.length, valid: 0 })
      const r = all[0]
      if (r && (f.id || f.doi)) {
        groups.push(counts + '\n' + [r.id, r.composition, r.stack, r.year].filter(Boolean).join(' · '))
        if (r.doi) links.push({ label: r.id + ' · ' + r.doi, url: 'https://doi.org/' + encodeURI(r.doi) })
      } else groups.push(counts)
      continue
    }
    const mid = (values[Math.floor((n - 1) / 2)][f.metric] + values[n >> 1][f.metric]) / 2
    const mean = values.reduce((s, r) => s + r[f.metric], 0) / n
    const r = f.stat === 'min' ? values[0] : values.at(-1)
    summary.push({
      arch: a,
      count: all.length,
      valid: n,
      mid: numerical(mid) + u,
      mean: numerical(mean) + u,
      low: numerical(values[0][f.metric]) + u,
      high: numerical(values.at(-1)[f.metric]) + u,
      id: r.id,
      composition: r.composition,
    })
    let line =
      counts +
      '\n' +
      t('Median ', '中位数 ') +
      numerical(mid) +
      u +
      t(' · Mean ', ' · 平均值 ') +
      numerical(mean) +
      u +
      t(' · Range ', ' · 范围 ') +
      numerical(values[0][f.metric]) +
      '–' +
      numerical(values.at(-1)[f.metric]) +
      u
    line +=
      '\n' +
      (f.stat === 'min' ? t('Minimum', '最低值') : t('Maximum', '最高值')) +
      ' · ' +
      r.id +
      ' · ' +
      (r.composition || '—') +
      ' · ' +
      numerical(r[f.metric]) +
      u
    if (f.id || f.doi)
      line +=
        '\n' +
        [r.architecture, r.stack, r.spectra, r.intensity != null ? r.intensity + ' mW/cm²' : '', r.year]
          .filter(Boolean)
          .join(' · ')
    if (r.doi) links.push({ label: r.id + ' · ' + r.doi, url: 'https://doi.org/' + encodeURI(r.doi) })
    groups.push(line)
  }
  return {
    answer:
      conditions +
      '\n\n' +
      groups.join('\n\n') +
      '\n\n' +
      t(
        'Published records, including repeated devices from the same paper. Maxima are not certified records unless explicitly filtered.',
        '同篇论文可含多个器件。最高值仅代表当前筛选结果，认证状态需单独核对。',
      ),
    links,
    conditions,
    matched: summary.reduce((sum, row) => sum + row.count, 0),
    valid: summary.reduce((sum, row) => sum + row.valid, 0),
    table: f.id || f.doi ? undefined : { metric, conditions, summary, lowest: f.stat === 'min' },
  }
}

export function tokens(input) {
  const lower = clean(input)
  const words = lower.match(/[a-z0-9]+(?:[.-][a-z0-9]+)*|[\u4e00-\u9fff]+/g) || []
  return [
    ...new Set(
      words
        .flatMap((w) =>
          /^[\u4e00-\u9fff]/.test(w) ? Array.from(w.slice(1), (_, i) => w.slice(i, i + 2)) : [w],
        )
        .filter(
          (w) =>
            w.length > 1 &&
            ![
              'the',
              'and',
              'of',
              'in',
              'is',
              'what',
              'an',
              'to',
              'how',
              'for',
              'of',
              '如何',
              '什么',
              '多少',
              '为什么',
              '这些',
              '可以',
            ].includes(w),
        ),
    ),
  ]
}
export function rankDocs(text, records, limit = 4) {
  const query = tokens(text)
  if (!query.length) return []
  const docs = records.map((r) => new Set(tokens(r.title + ' ' + r.text)))
  const scores = docs.map(() => 0)
  for (const w of query) {
    const df = docs.filter((set) => set.has(w)).length
    docs.forEach((set, i) => {
      if (set.has(w))
        scores[i] +=
          (Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) *
            (clean(records[i].title).includes(w) ? 2 : 1)) /
          (1 + set.size / 120)
    })
  }
  return records
    .map((d, i) => ({ ...d, score: scores[i] }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export function modelInput(question, lang, history, evidence, share) {
  const allowed = (x) => share || !x.private
  const context = evidence
    .filter(allowed)
    .slice(0, 6)
    .map((d) => (d.title + ' · ' + d.text).slice(0, 560))
  return {
    question,
    lang,
    context,
    history: history
      .filter(allowed)
      .slice(-5)
      .map((h) => [h.question.slice(0, 340), h.answer.slice(0, 450)]),
  }
}
