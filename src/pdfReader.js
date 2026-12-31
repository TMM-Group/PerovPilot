// Imported only when a PDF is opened. Both scripts ship with the app.
import {
  getDocument,
  GlobalWorkerOptions,
  AnnotationMode,
  PDFWorker,
  OPS,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { extractPaper, pdfFile } from './scholar.js'

import { storeStrokes } from './pdfVectors.js'
import { bibliography, geometricRows, plotAxes } from './scholarPDF.js'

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
    let firstItems = []
    const layouts = [],
      panels = []
    for (let n = 1; n <= pdf.numPages; n++) {
      progress?.(n, pdf.numPages)
      const page = await pdf.getPage(n)
      const { items } = await page.getTextContent()
      if (n === 1) firstItems = items
      if (!page.rotate) panels.push(...plotAxes(items, page.view).map((panel) => ({ ...panel, page: n })))
      layouts.push(
        geometricRows(items)
          .map((r) => r.text)
          .join('\n'),
      )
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
    const paper = extractPaper(pages, file.name, { allowScans: true, layouts })
    const meta = await pdf.getMetadata().catch(() => null)
    Object.assign(
      paper,
      bibliography(meta?.info, (key) => meta?.metadata?.get(key), firstItems, pages),
    )
    const doc = paper.documents[0]
    // The File is available across tabs during this session. Symbol keys are
    // skipped by JSON.stringify, including localStorage and study exports.
    doc[pdfFile] = file
    doc.pdf = true
    if (panels.length) doc.panels = panels
    return paper
  })
}

export async function renderPage(file, n, signal, vectors = false) {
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
      signal.throwIfAborted()
      if (vectors) {
        page.cleanup()
        try {
          const list = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE })
          storeStrokes(canvas, list, viewport.transform, OPS, signal)
        } catch {
          // Scans and unsupported path encodings still have full pixel tracing.
          signal.throwIfAborted()
        }
      }
      return canvas
    },
    signal,
  )
}
