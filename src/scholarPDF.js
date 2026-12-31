import { timeUnit, lifetimeUnit } from './scholarLifetime.js'
import { paperDOI } from './scholar.js'

// A selectable table can be stored column-by-column. Rebuild aligned rows from
// coordinates for table recognition only, preserving the text stream for prose.
export function geometricRows(items, stream = false) {
  const runs = items.filter((item) => item.str.trim() && item.height > 0 && !item.transform[1])
  if (!stream) runs.sort((a, b) => b.transform[5] - a.transform[5])
  const rows = []
  for (const item of runs) {
    const y = item.transform[5]
    const previous = rows.at(-1)
    if (!previous || Math.abs(previous.y - y) > 0.49 * Math.max(item.height, previous.height))
      rows.push({ y, height: item.height, items: [item] })
    else {
      previous.items.push(item)
      previous.height = Math.max(previous.height, item.height)
    }
  }
  return rows.map((row) => {
    row.items.sort((a, b) => a.transform[4] - b.transform[4])
    let last = -Infinity,
      text = ''
    for (const item of row.items) {
      if (item.transform[4] - last > item.height * 0.15) text += ' '
      text += item.str
      last = item.transform[4] + item.width
    }
    return { ...row, text: text.trim() }
  })
}
const validTitle = (t) =>
  t &&
  t.length >= 8 &&
  t.length <= 280 &&
  !/^(?:untitled|microsoft word|science journals|document\d*\b|acrobat|elsevier|PowerPoint Presentation|Template |www\.|https?:|research articles?\b|LETTER\b)/i.test(
    t,
  )
function authorNames(text) {
  return text
    .replace(/&#x([0-9a-f]{1,4});/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s*\(ORCID[^)]*\)/gi, '')
    .replace(/[†‡*§]/g, '')
    .replace(/\s+\band\s+|\s*&\s*/g, ',')
    .split(/[,;，、]+/)
    .map((s) => s.trim())
    .filter(
      (name) =>
        name.length >= 2 &&
        name.length < 70 &&
        !/\b(?:of|department|university|institute|laboratory|abstract|doi)\b|[0-9@]/i.test(name),
    )
}

export function bibliography(info = {}, get, items, pages) {
  const first = pages[0],
    last = pages.at(-1)
  const subject = info.Subject || ''
  const custom = info.Custom || {}
  const doi =
    paperDOI(
      custom.doi ||
        custom['prism:doi'] ||
        custom['WPS-ARTICLEDOI'] ||
        get('prism:doi') ||
        get('dc:identifier'),
    ) ||
    paperDOI(subject) ||
    paperDOI(first.match(/(?:doi\s*:?\s*|doi\.org\/)(10\.\d{4,9}\/\S+)/i)?.[1]) ||
    paperDOI(last.match(/^(?:[A-Za-z. ]+\d+ \(\d+\),?\s*\.\s*)?\s*doi\s*:\s*(10\.\d{4,9}\/\S+)/im)?.[1])
  const source = subject.match(/^([^,:\d(]+?)\s*(?:,|\(|(?:\d{4}|0)\.)/)?.[1]?.trim()
  const journal =
    get('prism:publicationname') ||
    source ||
    (/\bSci\. Adv\. |10\.1126\/sciadv\./i.test(first + ' ' + doi)
      ? 'Science Advances'
      : /^10\.1126\/science\./.test(doi)
        ? 'Science'
        : /^10\.1038\/nature\d+/.test(doi)
          ? 'Nature'
          : '')
  const issue = first.match(
    /(?:Adv\. [^\n]{1,48}?|Sci\. Adv\.|Science \d+, [\d–-]+|©)\s*\(?((?:19|20)\d\d)\b/,
  )?.[1]
  const year =
    (get('prism:publicationdate') || get('prism:coverdate') || '').match(/^(?:19|20)\d\d/)?.[0] ||
    issue ||
    subject.match(/(?:\(| )((?:19|20)\d\d)(?:\.|\)|,|$)/)?.[1] ||
    first.match(/\b(?:published|publication|available online)[^\n]{0,32}?((?:19|20)\d\d)\b/i)?.[1] ||
    first.match(/\b(2 0 [0-9] [0-9])\s*\|/)?.[1].replaceAll(' ', '') ||
    (doi && !/Downloaded from/i.test(first) ? info.CreationDate?.match(/^D:((?:19|20)\d\d)/)?.[1] : '')
  const rows = geometricRows(items, true)
  const meta = info.Title?.trim() || get('dc:title')
  const start = rows.findIndex(
    (r) =>
      (r.height >= 14 && validTitle(r.text) && /[a-z]{3}|[\u4e00-\u9fff]/i.test(r.text)) ||
      (validTitle(meta) &&
        r.text.toLowerCase().replace(/[‐–]/g, '-') === meta.toLowerCase().replace(/[‐–]/g, '-')),
  )
  let title = '',
    byline = ''
  if (start >= 0) {
    const row = rows[start]
    let k = start
    while (
      k < rows.length &&
      k < start + 6 &&
      Math.abs(row.height - rows[k].height) < row.height * 0.15 &&
      row.y - rows[k].y < row.height * (k - start + 1) * 1.6
    )
      title += ' ' + rows[k++].text
    title = title.replace(/([–-]) /g, '$1').trim()
    const firstAuthor = rows[k]
    for (; k < rows.length && firstAuthor.y - rows[k].y < 120; k++) {
      const candidate = rows[k].text
      if (
        !candidate ||
        (rows[k] !== firstAuthor && rows[k - 1].y - rows[k].y > firstAuthor.height * 1.95) ||
        rows[k].y > firstAuthor.y ||
        (firstAuthor.y - rows[k].y > 0 && Math.abs(rows[k].height - firstAuthor.height) > 0.5) ||
        /(?:\b(?:the|we|for|through|of|is|by|and the|from|this|are|to|on|was|article|abstract|doi|introduction|perovskite|solar|University|Department)\b|@|\.$)/i.test(
          candidate,
        )
      )
        break
      byline += ' ' + candidate.replace(/,?\s*\d+(?:,\d+)*[†‡*]*/g, ',')
    }
  }
  const creators = get('dc:creator')
  const authors = Array.isArray(creators) ? creators.flatMap((a) => authorNames(a)) : []
  const fallback = authorNames(byline)
  if (!authors.length && info.Author && /\s/.test(info.Author)) authors.push(...authorNames(info.Author))
  const result = {
    title: validTitle(meta) ? meta : validTitle(title) ? title : '',
    authors: authors.length ? authors : fallback,
    year,
    journal,
    doi,
  }
  return Object.fromEntries(Object.entries(result).filter(([, v]) => v?.length))
}

// A label alone is insufficient. Require explicit units, independent linear
// progressions on both axes, and a shared corner near the origin. Store only
// normalized locations so they scale with the rendered page.
function linearTicks(ticks, requireZero = true) {
  if (ticks.length < 4 || ticks.length > 30) return false
  const n = ticks.length - 1
  const dv = (ticks[n].v - ticks[0].v) / n,
    dx = (ticks[n].p - ticks[0].p) / n
  return (
    dx > 5 &&
    dv > 0 &&
    (!requireZero || ticks.some((t) => t.v === 0)) &&
    ticks.every(
      (t, i) =>
        Math.abs(t.v - ticks[0].v - i * dv) < dv * 0.001 && Math.abs(t.p - ticks[0].p - i * dx) < dx * 0.07,
    )
  )
}

export function plotAxes(items, box) {
  const labels = items.filter((i) => i.str.trim())
  const xtitles = labels.filter(
    (i) => !i.transform[1] && (timeUnit(i.str) || /^(?:voltage|bias|电压)\s*\(V\)$/i.test(i.str.trim())),
  )
  if (!xtitles.length || xtitles.length > 20) return []
  const ytitles = labels.filter(
    (i, n) =>
      i.transform[1] > 0 &&
      (lifetimeUnit(i.str) ||
        /^(?:current density|电流密度)\s*\(mA\s*\/?\s*cm[−-]?2\)/i.test(
          labels
            .slice(n, n + 3)
            .map((r) => r.str)
            .join('')
            .normalize('NFKC'),
        )),
  )
  const numeric = labels.filter((i) => !i.transform[1] && /^[-−+]?\d+(?:\.\d+)?$/.test(i.str.trim()))
  const panels = []
  const [left, bottom, right, top] = box
  for (const x of xtitles) {
    const center = x.transform[4] + x.width / 2,
      baseline = x.transform[5],
      h = x.height
    for (const y of ytitles) {
      const xUnit = timeUnit(x.str),
        yUnit = lifetimeUnit(y.str)
      if (!!xUnit !== !!yUnit) continue
      const yAxis = y.transform[4]
      if (yAxis > center - 5 * h || Math.abs(y.transform[5] - baseline) > 9 * h) continue
      const ticks = numeric
        .filter((i) => Math.abs(i.height - h) < h * 0.35)
        .map((i) => ({
          v: Number(i.str.trim().replace('−', '-')),
          h: i.height,
          x: i.transform[4] + i.width / 2,
          right: i.transform[4] + i.width,
          y: i.transform[5],
        }))
      const xs = ticks
        .filter(
          (t) =>
            t.y > baseline + 0.5 * h &&
            t.y < baseline + 1.95 * h &&
            t.x > yAxis + 1.2 * h &&
            t.x < center + (center - yAxis) - h,
        )
        .map((t) => ({ ...t, p: t.x }))
        .sort((a, b) => a.p - b.p)
      if (!linearTicks(xs, !xUnit)) continue
      const x0 = xs[0],
        x1 = xs.at(-1)
      if (Math.abs((x0.p + x1.p) / 2 - center) > h || x0.p - yAxis > 4 * h) continue
      const ys = ticks
        .filter(
          (t) =>
            t.y > x0.y + 0.45 * h &&
            t.y < y.transform[5] + y.width + 5 * h &&
            t.right > x0.x - 2 * h &&
            t.right < x0.x,
        )
        .map((t) => ({ ...t, p: t.y + 0.355 * t.h }))
        .sort((a, b) => a.p - b.p)
      if (!linearTicks(ys, !xUnit)) continue
      const y0 = ys[0],
        y1 = ys.at(-1)
      if (y0.p - x0.y > 2 * h || Math.abs((y0.p + y1.p) / 2 - y.transform[5] - y.width / 2) > 3 * h) continue
      const point = (u, v) => ({ x: (u.p - left) / (right - left), y: (top - v.p) / (top - bottom) })
      panels.push({
        ...(xUnit ? { kind: 'age', xUnit, yUnit } : {}),
        anchors: [point(x0, y0), point(x1, y0), point(x0, y1)],
        limits: { x0: x0.v, x1: x1.v, y0: y0.v, y1: y1.v },
      })
      break
    }
  }
  return panels
}
