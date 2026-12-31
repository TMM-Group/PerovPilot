import { sentences, sampleName, excerpt, normalized } from './scholarMetrics.js'
export { deviceTableEvidence } from './scholarMetrics.js'

const fabrication = [
  ['Spin coating', /spin[- ]?coat|spin[- ]?cast|spun|spin speed|旋涂/i],
  ['Annealing', /anneal|sinter|退火|烧结/i],
  ['Preheating', /pre[- ]?heat|hot[- ]?plate|预热/i],
  ['Drying', /drying|dried|baked|干燥|烘干/i],
  ['Hot casting', /hot[- ]cast|热浇铸/i],
  [
    'Deposition',
    /deposit(?:ed|ion)|sputter|evaporat(?:ed|ion)|blade[- ]coat|slot[- ]die|喷涂|沉积|蒸镀|刮涂|溅射/i,
  ],
  ['Solution', /dissolv|precursor solution|stirr|centrifug|solvent mixture|溶解|溶液|搅拌|离心/i],
  ['Preparation', /fabricat(?:ed|ion)|prepar(?:ed|ation)|制备/i],
]
const tests = [
  [
    'Thermal cycling',
    /thermal cycl|temperature cycl|temperature (?:variation|starts)|cycles? between|ramp rate|(?:from|between) [-+]\d+\s*°|热循环|温度循环/i,
  ],
  ['MPPT', /MPPT|(?:maximum power point|MPP) track|最大功率点跟踪/i],
  [
    'Stability',
    /retai[n]|retention|maintain|durability|continuous (?:illumin|light|operation)|operat(?:ed|ing|ion)|stability|degrad|light[- ]?soak|\bag(?:ing|ed)\b|damp[- ]heat|老化|运行|稳定性|保持|保留|衰减/i,
  ],
  [
    'Measurement',
    /illumination|scan rate|measured|measurement|sunlight|test(?:ed|ing)?\b|光照|测试|测量|扫描/i,
  ],
]

function actionIn(operations, sentence) {
  return operations.find(([, pattern]) => pattern.test(sentence))?.[0]
}
const firstLayer =
  /(?:\b(?:glass|ITO|FTO|AZO|TCO|ETL|HTL|Au|Ag|Al|SnO\s?2|TiO\s?2|NiO[xX]?|PEDOT:PSS|front[- ]contact)|玻璃)(?=\s*[/|→])/gi
function stackEvidence(raw, page) {
  const text = normalized(raw).replace(/\s+/g, ' ')
  const hits = []
  let covered = 0
  for (const match of text.matchAll(firstLayer)) {
    if (match.index < covered) continue
    const parts = text.slice(match.index, match.index + 500).split(/\s*[/|→]\s*/, 16)
    const layers = [parts[0]]
    let end = match.index + parts[0].length
    for (const part of parts.slice(1)) {
      const chunk = part.split(/\.(?=\s|$)|\s+\((?:fig(?:ure)?|table|图)\b|[;。；]/i)[0].trim()
      // Long chemical names often carry an explicit abbreviation in brackets.
      // Use that abbreviation only when printed, and retain the long name in the source.
      const short = chunk.match(/\(([A-Za-z][a-zA-Z0-9:+.-]{1,28})\)$/)?.[1]
      const name =
        short ||
        chunk
          .match(
            /^(?:(?:ALD|compact|mesoporous) )?(?:[a-zA-Z\d.:+α-ω-]+|\([^()]{1,55}\)|[\u4e00-\u9fff]+)(?:\s*\([^()]{1,55}\)|\s*\d+[A-Za-z0-9.]*|\s+[A-Z][a-z]?\s*\d+)*/,
          )?.[0]
          ?.replace(/[.,]+$/, '')
          .trim()
      if (
        !name ||
        !/[a-z\u4e00-\u9fff]/i.test(name) ||
        name.length > 100 ||
        /^(?:and|the|or|is|was|for|cm|s|nm|mA)$/i.test(name)
      )
        break
      layers.push(name.replace(/([a-zA-Z\d])\s+(?=\d)/g, '$1').replace(/(\d)\s+(?=[A-Z][a-z]?\d)/g, '$1'))
      end += (short ? chunk.length : name.length) + 1
      if ((!short && name !== chunk) || chunk !== part) break
    }
    if (layers.length < 3) continue
    hits.push({
      page,
      category: 'stack',
      field: 'Stack',
      value: layers.join(' / '),
      layers,
      unit: '',
      snippet: excerpt(text, match.index, end),
      candidate: true,
    })
    covered = end
  }
  for (const m of text.matchAll(/\b(?:n\s*-\s*i\s*-\s*p|p\s*-\s*i\s*-\s*n)\b/gi)) {
    const value = m[0].replace(/\s/g, '').toLowerCase()
    if (hits.some((h) => h.value === value)) continue
    hits.push({
      page,
      category: 'stack',
      field: 'Architecture',
      value,
      unit: '',
      snippet: excerpt(text, m.index, m.index + 5),
      candidate: true,
    })
  }
  return hits
}

export function processEvidence(raw, page) {
  const hits = stackEvidence(raw, page)
  let index = 0
  const clauses = sentences(raw).flatMap((text) =>
    text.split(
      /(?:,?\s+(?:and then|and|then|followed by|before|prior to)\s+|,?随后|,?然后)(?=(?:was |were )?(?:anneal|stir|spin[- ]|dried|baked|aged|tested|measured|stored|heated|(?:在.{1,12})?(?:老化|旋涂|退火|测试)))/i,
    ),
  )
  for (const sentence of clauses) {
    if (hits.length >= 100) break
    const process = actionIn(fabrication, sentence)
    const test = actionIn(tests, sentence)
    const testing = !!test && (test !== 'Measurement' || !process)
    const sample = sampleName(sentence)
    const action = testing ? test : process
    let group = 'conditions-' + index++
    function add(
      field,
      value,
      unit,
      m,
      category = testing ? 'test' : 'process',
      operation = action,
      material,
    ) {
      if ((typeof value === 'number' && !Number.isFinite(value)) || hits.length >= 100) return
      hits.push({
        field,
        value,
        unit,
        page,
        category,
        operation,
        ...(material ? { material } : {}),
        group,
        sample,
        snippet: excerpt(sentence, m.index, m.index + m[0].length),
        candidate: true,
      })
    }
    const start = hits.length
    for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*[- ]?\s*(nm|μm|um)\b/gi)) {
      const local = sentence.slice(Math.max(0, m.index - 40), m.index + m[0].length + 24)
      if (/thick|厚度|厚的|厚膜/i.test(local) && !/wavelength|波长/i.test(local))
        add('Thickness', +m[1] * (/^n/i.test(m[2]) ? 1 : 1000), 'nm', m, 'device')
    }
    for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*(cm|mm)\s*2(?!\d)/gi)) {
      if (
        /area|mask|aperture|面积/i.test(sentence.slice(Math.max(0, m.index - 45), m.index + m[0].length + 14))
      )
        add('Area', +(m[1] * (/^mm/i.test(m[2]) ? 0.01 : 1)).toPrecision(8), 'cm²', m, 'device')
    }
    for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*(m?V)\s*(?:\/\s*s|s\s*-1)(?![a-z])/gi))
      add('Scan rate', +m[1] * (m[2].length === 1 ? 1000 : 1), 'mV/s', m, 'test', 'Measurement')
    for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*(mW\s*\/?\s*cm\s*-?2|W\s*\/?\s*m\s*-?2)(?!\d)/gi))
      add('Illumination', +m[1] * (/^W/i.test(m[2]) ? 0.1 : 1), 'mW/cm²', m, 'test', test || 'Measurement')
    for (const m of sentence.matchAll(/\bAM\s*1\.5\s*[GD]\b/gi))
      add('Spectrum', m[0].replace(/\s/g, '').toUpperCase(), '', m, 'test', test || 'Measurement')
    for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*%\s*(?:RH\b|relative humidity|相对湿度)/gi))
      add('Humidity', +m[1], '%', m, process && !testing ? 'process' : 'test', action || 'Measurement')
    for (const m of sentence.matchAll(/(\d[\d,]*)\s*(?:r\.?\s*p\.?\s*m\.?|rev\s*min\s*-1|转\/分)(?![a-z])/gi))
      if (!testing) add('Rotation', +m[1].replaceAll(',', ''), 'rpm', m, 'process', process || 'Spin coating')
    if (!(process || test)) {
      // Some papers state a selected formulation without a preparation verb.
      // Require a named material, an explicit mass concentration and a usage
      // statement. Do not use this rule to infer a preparation temperature.
      const selected = sentence.match(
        /(\d+(?:\.\d+)?)\s*mg\s*(?:\/\s*m[Ll]|m[Ll]\s*-1)\s+([\p{L}][\p{L}\d-]{1,35})(?=\s+(?:of [\d,.]+ molecular weight )?(?:was|were) (?:used|selected|added)\b)/u,
      )
      if (selected && /[A-Z\d]/.test(selected[2]) && +selected[1] > 0) {
        add('Concentration', +selected[1], 'mg/mL', selected, 'process', 'Formulation', selected[2])
      }
      continue
    }
    if (testing) {
      // Paired retention values have meaning only alongside their own
      // temperatures. Handle both explicit pairs and 'respectively' clauses.
      const parallel = sentence.match(
        /retain(?:ed|ing|s)?\s+(\d+(?:\.\d+)?)%? and (\d+(?:\.\d+)?)%[^.]{0,155}?after (\d+)\s*(?:hours?|h)\b[^.]{0,120}?at ([+-]?\d+)\s*°(?:C)? and ([+-]?\d+)\s*°C,? respectively/i,
      )
      const paired = sentence.match(
        /retain(?:ed|ing|s)?\s+(\d+(?:\.\d+)?)% at ([+-]?\d+)\s*°C and (\d+(?:\.\d+)?)% at ([+-]?\d+)\s*°C[^.]{0,50}?after (\d+) (?:thermal )?cycles/i,
      )
      if (parallel || paired) {
        const m = parallel || paired
        for (let n = 0; n < 2; n++) {
          group = 'conditions-' + index++
          add('Retention', m[parallel ? 1 + n : 1 + 2 * n], '%', m)
          add('Temperature', +m[parallel ? 4 + n : 2 + 2 * n], '°C', m)
          if (parallel) add('Duration', +m[3] * 3600, 's', m)
          else add('Cycles', +m[5], '', m)
        }
        continue
      }
      for (const m of sentence.matchAll(/([<>≥≤~≈]?\s*\d+(?:\.\d+)?)\s*%/g)) {
        const around = sentence.slice(Math.max(0, m.index - 26), m.index + m[0].length + 36)
        const before = sentence.slice(Math.max(0, m.index - 28), m.index)
        const after = sentence.slice(m.index + m[0].length, m.index + m[0].length + 28)
        if (
          !/(?:retain(?:ed|s|ing)?|maintain(?:ed|s|ing)?|decay to|保持|保留)\s*(?:more than |over |about )?$/i.test(
            before,
          ) &&
          !/^\s*(?:(?:of )?(?:the |its )?(?:initial|original)|PCE was retained)/i.test(after)
        )
          continue
        if (
          !/(?:retained?|retain(?:s|ing)?|maintain(?:s|ed)?|decay to|保持|保留).{0,17}\d|%\s*(?:(?:of )?(?:the |its )?(?:initial|original)|PCE was retained)/i.test(
            around,
          )
        )
          continue
        if (/relative humidity|%\s*RH/i.test(around)) continue
        add('Retention', m[1].trim(), '%', m)
      }
      for (const m of sentence.matchAll(/(\d+)\s*(?:thermal )?cycles?\b/gi)) add('Cycles', +m[1], '', m)
    } else {
      for (const m of sentence.matchAll(
        /(\d+(?:\.\d+)?)\s*(m?M|mg\s*(?:\/\s*m[Ll]|m[Ll]\s*-1))(?![A-Za-z])/g,
      ))
        add('Concentration', +m[1], m[2], m)
      if (/solvent|dissolv|mixture|solution|溶剂|溶解|混合液|溶液/i.test(sentence))
        for (const m of sentence.matchAll(
          /\b(?:DMF|DMSO|GBL|NMP|IPA|isopropanol|chlorobenzene|toluene|acetonitrile|ethyl acetate|dimethyl sulfoxide|dimethylformamide)\b|氯苯|甲苯|乙酸乙酯|异丙醇|乙腈/gi,
        ))
          add('Solvent', m[0], '', m)
    }
    for (const m of sentence.matchAll(
      /\b(?:N\s*2|nitrogen|argon|Ar)[- ](?:filled )?(?:atmosphere|glove ?box)|\bambient air\b|氮气(?:气氛|手套箱)|氩气(?:气氛|手套箱)/gi,
    ))
      add('Atmosphere', m[0], '', m)
    for (const m of sentence.matchAll(
      /([+-]?\d{1,4}(?:\.\d+)?)\s*°(?:\s*C\b|(?=\s*(?:to|and|through|至|-|~)\s*[+-]?\d+\s*°C))/gi,
    )) {
      const rate = /^\s*(?:per|\/)\s*min/.test(sentence.slice(m.index + m[0].length))
      add(rate ? 'Ramp rate' : 'Temperature', +m[1], rate ? '°C/min' : '°C', m)
    }
    for (const m of sentence.matchAll(
      /(\d[\d,]*(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h|秒|分钟|小时)(?![A-Za-z\d\/^-])/gi,
    )) {
      if (
        /^[SH]$/.test(m[2]) ||
        /(?:T\s*80|near)\s*$/i.test(sentence.slice(Math.max(0, m.index - 20), m.index))
      )
        continue
      const seconds =
        +m[1].replaceAll(',', '') * (/^h|小时/i.test(m[2]) ? 3600 : /^m|分钟/i.test(m[2]) ? 60 : 1)
      if (seconds > 0) add('Duration', seconds, 's', m)
    }
    if (
      !testing &&
      hits.length === start &&
      /(?:was|were|using|by|via|performed|采用|使用)/i.test(sentence) &&
      /coating|casting|Annealing|Deposition/.test(process)
    )
      add('Method', process, '', { index: 0, 0: '' })
  }
  return hits
}

// Preserve the full source excerpt while neutralizing spreadsheet formulas.
function quote(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  const text = String(value ?? '')
  const escaped = /^\s*[=+@-]/.test(text) ? "'" + text : text
  return '"' + escaped.replaceAll('"', '""') + '"'
}
export function deviceCSV(paper, rows) {
  return [
    'source,doi,page,sample,area,qualifier,PCE (%),Voc (V),Jsc (mA/cm²),FF (%),candidate,snippet',
    ...rows.map((r) =>
      [
        r.source || paper.source,
        paper.doi,
        r.page,
        r.sample,
        r.area,
        r.qualifier,
        ...['PCE', 'Voc', 'Jsc', 'FF'].map((k) => r.metrics[k]?.value),
        true,
        r.snippet,
      ]
        .map(quote)
        .join(','),
    ),
  ].join('\r\n')
}
export function evidenceCSV(paper, entries = paper.evidence) {
  return [
    'source,doi,page,category,sample,field,value,unit,candidate,snippet,operation,qualifier,area,uncertainty,bound,material',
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
        e.operation,
        e.qualifier,
        e.area,
        e.uncertainty,
        e.bound,
        e.material,
      ]
        .map(quote)
        .join(','),
    ),
  ].join('\r\n')
}
