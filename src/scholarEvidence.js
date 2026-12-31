// Unit-bearing observations are independent candidates. A nearby processing verb
// helps identify the operation but is never a join key for a device or recipe.
const operations =
  /anneal|sinter|pre[- ]?heat|heat(?:ed|ing)|bake|dry(?:ing)?\b|dried|hot[- ]?(?:plate|cast)|spin[- ]?(?:coat|cast)|spun|stirr|deposi|evaporat|immers|soak|coat(?:ed|ing)|sputter|centrifug|plasma|MPPT|operat(?:ing|ion)|light[- ]soak|aging|aged|老化|光照|运行|退火|烧结|预热|加热|干燥|烘|旋涂|搅拌|沉积|蒸镀|浸泡|离心|溅射/i
const probes = [
  ['Temperature', /(-?\d{1,4}(?:\.\d+)?)\s*°\s*C(?![A-Za-z])/gi, '°C', operations],
  [
    'Duration',
    /(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h|秒|分钟|小时)(?![A-Za-z\d\/⁻^-])/gi,
    's',
    operations,
  ],
  ['Rotation', /([\d,]+)\s*(?:r\.?\s*p\.?\s*m\.?|rev\s*min\s*[-−]1|转\/分)(?![a-z])/gi, 'rpm'],
  ['Concentration', /(\d+(?:\.\d+)?)\s*(m?M|mg\s*(?:\/\s*m[Ll]|m[Ll]\s*[-−]1))(?![A-Za-z])/g, ''],
  ['Scan rate', /(\d+(?:\.\d+)?)\s*(m?V)\s*(?:\/\s*s|s\s*[-−]1)(?![a-z])/gi, 'mV/s'],
  ['Illumination', /(\d+(?:\.\d+)?)\s*(mW\s*\/?\s*cm\s*[-−]?2|W\s*\/?\s*m\s*[-−]?2)(?!\d)/gi, 'mW/cm²'],
  ['Thickness', /(\d+(?:\.\d+)?)\s*[- ]?\s*(nm|μm|um)(?![a-z])/gi, 'nm', /thick|厚度|厚的|厚膜/i],
  ['Area', /(\d+(?:\.\d+)?)\s*(cm|mm)\s*2(?!\d)/gi, 'cm²', /area|mask|aperture|面积/i],
  ['Humidity', /(\d+(?:\.\d+)?)\s*%\s*(?:RH\b|relative humidity|相对湿度)/gi, '%'],
]
function processValue(field, value, rawUnit) {
  switch (field) {
    case 'Duration':
      return value * (/^h|小时/i.test(rawUnit) ? 3600 : /^m|分钟/i.test(rawUnit) ? 60 : 1)
    case 'Scan rate':
      return value * (rawUnit.length === 1 ? 1000 : 1)
    case 'Illumination':
      return value * (/^W/i.test(rawUnit) ? 0.1 : 1)
    case 'Thickness':
      return value * (/^n/i.test(rawUnit) ? 1 : 1000)
    case 'Area':
      return value * (/^mm/i.test(rawUnit) ? 0.01 : 1)
    default:
      return value
  }
}
// Require at least three consecutive materials, with a recognized starting
// substrate or layer. Do not infer a missing electrode or reverse the stack.
const separator = /\s*[/|→]\s*/
const firstLayer =
  /(?:\b(?:glass|ITO|FTO|AZO|TCO|ETL|HTL|Au|Ag|Al|SnO\s?2|TiO\s?2|NiO[xX]?|PEDOT:PSS|front[- ]contact)|玻璃)(?=\s*[/|→])/gi
const layer =
  /^(?:(?:ALD|compact|mesoporous)\s+)?(?:[A-Za-z0-9:.,+\-−–₀-₉α-ω]+|\([^()]{1,55}\)|[\u4e00-\u9fff]+)(?:\s*\([^()]{1,55}\)|\s*[\d.]+[A-Za-z0-9.]*|\s+[A-Z][a-z]?\s*\d+|\s+(?:absorber|layer|contact)|[A-Za-z0-9:.,+\-−–]+)*/i
export function processEvidence(raw, page) {
  const text = raw
    .normalize('NFKC')
    .replace(/([a-z])-\s*\n([a-z])/g, '$1$2')
    .replace(/\s+/g, ' ')
  const hits = []
  const seen = new Set()
  function add(field, value, unit, match, category = 'process', extra = {}) {
    const snippet = text.slice(Math.max(0, match.index - 58), match.index + match[0].length + 72)
    const key = [field, value, unit, snippet].join('|')
    if (seen.has(key) || hits.length >= 100) return
    seen.add(key)
    hits.push({ field, value, unit, page, candidate: true, snippet, category, ...extra })
  }
  for (const [field, pattern, unit, context] of probes) {
    for (const match of text.matchAll(pattern)) {
      if (hits.length >= 100) break
      const local = text.slice(Math.max(0, match.index - 60), match.index + match[0].length + 24)
      if (context && !context.test(local)) continue
      const value = processValue(field, Number(match[1].replaceAll(',', '')), match[2])
      if (!Number.isFinite(value) || (value <= 0 && field !== 'Temperature')) continue
      add(field, value, unit || match[2], match, ['Thickness', 'Area'].includes(field) ? 'device' : 'process')
    }
  }
  for (const match of text.matchAll(
    /\b(?:spin[- ]coat(?:ing|ed)?|blade[- ]coat(?:ing|ed)?|slot[- ]die(?: coating)?|thermal evaporation|atomic layer deposition|hot[- ]casting|sputtering|spray pyrolysis)\b|旋涂|刮涂|热蒸镀|原子层沉积|溅射/gi,
  )) {
    if (!hits.some((e) => e.field === 'Method' && e.value.toLowerCase() === match[0].toLowerCase()))
      add('Method', match[0], '', match)
  }
  // Report a solvent mention only in an explicit formulation context.
  // The same chemical can serve different functions in different recipes.
  for (const [field, pattern, context] of [
    [
      'Solvent',
      /\b(?:DMF|DMSO|GBL|NMP|IPA|isopropanol|chlorobenzene|toluene|acetonitrile|ethyl acetate|dimethyl sulfoxide|dimethylformamide)\b|氯苯|甲苯|乙酸乙酯|异丙醇|乙腈/gi,
      /solvent|dissolv|mixture|solution|溶剂|溶解|混合液|溶液/i,
    ],
    [
      'Atmosphere',
      /\b(?:N2|nitrogen|argon|Ar)[- ](?:filled )?(?:atmosphere|glove ?box)|\bambient air\b|氮气(?:气氛|手套箱)|氩气(?:气氛|手套箱)/gi,
    ],
    ['Spectrum', /\bAM\s*1\.5\s*[GD]\b/gi],
  ]) {
    for (const match of text.matchAll(pattern)) {
      if (hits.length >= 100) break
      const local = text.slice(Math.max(0, match.index - 70), match.index + match[0].length + 45)
      if (context && !context.test(local)) continue
      if (!hits.some((e) => e.field === field && e.value === match[0])) add(field, match[0], '', match)
    }
  }
  for (const match of text.matchAll(/\b[nNpP]\s*[-−–‐]\s*[iI]\s*[-−–‐]\s*[nNpP]\b/g)) {
    const orientation = match[0].toLowerCase().replace(/[^nip]/g, '')
    if (
      ['nip', 'pin'].includes(orientation) &&
      !hits.some((e) => e.value === orientation.split('').join('-'))
    )
      add('Architecture', orientation.split('').join('-'), '', match, 'stack')
  }
  let covered = 0
  for (const match of text.matchAll(firstLayer)) {
    if (match.index < covered) continue
    const parts = text.slice(match.index, match.index + 300).split(separator, 16)
    const layers = [parts[0]]
    for (const part of parts.slice(1)) {
      // Restrict prose on the last layer to its first token.
      const material = part
        .match(layer)?.[0]
        .replace(/\s*\((?:fig(?:ure)?\b|图).*$/i, '')
        .replace(/[.,]+$/, '')
        .trim()
      if (!material || !/[a-z\u4e00-\u9fff]/i.test(material) || material.length > 90) break
      layers.push(material)
      if (material !== part) break
    }
    if (layers.length < 3) continue
    const value = layers.join(' / ')
    add('Stack', value, '', { index: match.index, 0: value }, 'stack', { layers })
    covered = match.index + layers.join('/').length
  }
  return hits
}

// Four unambiguous performance columns with a sample identifier. Retain each
// row label and the printed units so groups cannot be mistaken for one cell.
export function deviceTableEvidence(raw, page) {
  const lines = raw
    .normalize('NFKC')
    .replace(/[−\u0002]/g, '-')
    .split(/\r?\n/)
  const hits = []
  for (let i = 0; i < lines.length && hits.length < 100; i++) {
    const header = lines[i].replace(/[\s_()[\]·^/]/g, '')
    const columns = header.match(/(Vocm?VJscmAcm-?2|JscmAcm-?2Vocm?V)FF(%)?PCE%$/i)
    if (!columns) continue
    const fields = /^v/i.test(columns[1]) ? ['Voc', 'Jsc', 'FF', 'PCE'] : ['Jsc', 'Voc', 'FF', 'PCE']
    const units = { Voc: 'V', Jsc: 'mA/cm²', FF: '%', PCE: '%' }
    for (let k = i + 1; k < lines.length && hits.length < 100; k++) {
      const row = lines[k].trim().split(/\s+/)
      if (row.length < 5 || !row.slice(-4).every((v) => /^\d+(?:\.\d+)?$/.test(v))) break
      const sample = row.slice(0, -4).join(' ')
      if (!/[a-z\u4e00-\u9fff]/i.test(sample) || /\d,\s/.test(sample) || sample.length > 100) break
      const values = row.slice(-4).map(Number)
      if (/VocmV/i.test(columns[1])) values[fields.indexOf('Voc')] /= 1000
      if (!columns[2]) {
        if (values[2] > 1) continue
        values[2] *= 100
      }
      if (values.some((v, n) => !(v > 0 && v <= (fields[n] === 'Voc' ? 10 : 100)))) continue
      const snippet = lines[i].trim().slice(-130) + ' | ' + lines[k].trim()
      fields.forEach((field, n) =>
        hits.push({
          category: 'device',
          field,
          value: values[n],
          unit: units[field],
          sample,
          page,
          snippet,
          candidate: true,
        }),
      )
    }
  }
  return hits
}

// Preserve the full source excerpt while neutralizing spreadsheet formulas.
export function evidenceCSV(paper, entries = paper.evidence) {
  const quote = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
    const text = String(value ?? '')
    const escaped = /^\s*[=+@-]/.test(text) ? "'" + text : text
    return '"' + escaped.replaceAll('"', '""') + '"'
  }
  return [
    'source,doi,page,category,sample,field,value,unit,candidate,snippet',
    ...entries.map((e) =>
      [
        e.source || paper.source,
        paper.doi,
        e.page,
        e.category || 'device',
        e.sample,
        e.field,
        e.value,
        e.unit,
        e.candidate,
        e.snippet,
      ]
        .map(quote)
        .join(','),
    ),
  ].join('\r\n')
}
