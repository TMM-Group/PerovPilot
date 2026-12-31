// Imported only when a PDF is opened. Both scripts ship with the app.
import { getDocument, GlobalWorkerOptions, AnnotationMode, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { extractPaper, pdfFile, paperDOI } from './scholar.js'

GlobalWorkerOptions.workerSrc = worker

async function withPDF(file, action, signal) {
  if (file.size > 10 * 1024 ** 2) throw Error('PDF limit 10 MiB. PDF 文件不得超过 10 MiB。')
  const data = await file.arrayBuffer()
  signal?.throwIfAborted()
  // The downloadable HTML has an opaque file: origin. Use the bundled
  // module directly instead of a cross-origin worker wrapper.
  const port = worker.startsWith('data:') ? new Worker(worker, { type: 'module' }) : null
  const inline = port ? new PDFWorker({ port }) : undefined
  const task = getDocument({
    worker: inline,
    data,
    isEvalSupported: false,
    enableXfa: false,
    useWasm: false,
    disableAutoFetch: true,
    maxImageSize: 16_000_000,
  })
  const cancel = () => task.destroy()
  if (port) port.onerror = cancel
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 100) throw Error('PDF limit 100 pages. PDF 不得超过 100 页。')
    return await action(pdf)
  } catch (e) {
    if (e.name === 'PasswordException') throw Error('Unlock the PDF before importing. 请先解锁加密的 PDF。')
    if (e.name === 'InvalidPDFException') throw Error('Cannot read this PDF. 请检查 PDF 文件是否损坏。')
    throw e
  } finally {
    signal?.removeEventListener('abort', cancel)
    try {
      if (!signal?.aborted) await task.destroy()
    } finally {
      inline?.destroy()
      port?.terminate()
    }
  }
}

export async function readPDF(file, progress) {
  return withPDF(file, async (pdf) => {
    const pages = []
    let size = 0
    let fallbackTitle = ''
    for (let n = 1; n <= pdf.numPages; n++) {
      progress?.(n, pdf.numPages)
      const page = await pdf.getPage(n)
      const { items } = await page.getTextContent()
      if (n === 1) {
        const large = items.find(
          (item) => item.height >= 14 && item.str.length > 12 && /[a-z]{3}|[\u4e00-\u9fff]/.test(item.str),
        )
        if (large) {
          const start = items.indexOf(large)
          const parts = []
          for (const item of items.slice(start, start + 18)) {
            if (item.height < large.height * 0.84 && /[a-z]{3}/i.test(item.str)) break
            parts.push(item.str + (item.hasEOL ? ' ' : ''))
          }
          fallbackTitle = parts
            .join('')
            .replace(/([–-]) /g, '$1')
            .trim()
        }
      }
      const text = items
        .map((item, i) => {
          const previous = items[i - 1]
          const gap =
            previous &&
            Math.abs(previous.transform[5] - item.transform[5]) > Math.max(30, previous.height * 2.6)
          return (gap ? '\n\n' : '') + item.str + (item.hasEOL ? '\n' : '')
        })
        .join('')
      size += text.length
      if (size > 500000) throw Error('PDF text limit 500,000 characters. 文字超过 50 万字符，请先拆分 PDF。')
      pages.push(text)
      page.cleanup()
    }
    const paper = extractPaper(pages, file.name, { allowScans: true })
    const meta = await pdf.getMetadata().catch(() => null)
    const title = meta?.info.Title?.trim()
    if (
      title &&
      title.length >= 8 &&
      title.length <= 280 &&
      !/^(?:untitled|microsoft word|science journals|document\d*\b|acrobat|elsevier)/i.test(title)
    )
      paper.title = title
    else if (fallbackTitle.length >= 12 && fallbackTitle.length <= 280) paper.title = fallbackTitle
    const custom = meta?.info.Custom
    const id =
      custom?.doi ||
      custom?.['prism:doi'] ||
      custom?.['WPS-ARTICLEDOI'] ||
      meta?.metadata?.get('prism:doi') ||
      meta?.metadata?.get('dc:identifier')
    const labelled =
      pages[0].match(/\bdoi\s*:\s*(10\.\d{4,9}\/\S+)/i) ||
      pages.at(-1).match(/^\s*doi\s*:\s*(10\.\d{4,9}\/\S+)/im)
    paper.doi = paperDOI(id) || paper.doi || paperDOI(labelled?.[1])
    const doc = paper.documents[0]
    // The File is available across tabs during this session. Symbol keys are
    // skipped by JSON.stringify, including localStorage and study exports.
    doc[pdfFile] = file
    doc.pdf = true
    return paper
  })
}

export async function renderPage(file, n, signal) {
  return withPDF(
    file,
    async (pdf) => {
      const page = await pdf.getPage(n)
      signal.throwIfAborted()
      const { width, height } = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(2400 / width, 3400 / height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE }).promise
      return canvas
    },
    signal,
  )
}
