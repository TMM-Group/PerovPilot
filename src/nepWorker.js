import { loadNEP } from './nep89.js'
import { runStudy, checkWeights, modelBytes, modelURL } from './nepStudy.js'

let model
async function weights(file) {
  if (file) {
    if (file.size !== modelBytes) throw Error('weights')
    return file.arrayBuffer()
  }
  try {
    const response = await fetch(modelURL, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(90000),
    })
    if (!response.ok) throw Error()
    return await response.arrayBuffer()
  } catch {
    throw Error('download')
  }
}

self.onmessage = async ({ data: { cell, settings, file } }) => {
  try {
    if (!model) {
      const buffer = await weights(file)
      await checkWeights(buffer)
      model = loadNEP(new TextDecoder().decode(buffer))
    }
    self.postMessage({ ready: true })
    let last = 0
    const result = runStudy(model, cell, settings, (frame) => {
      if (performance.now() - last > 100) {
        last = performance.now()
        self.postMessage({ progress: frame.step })
      }
    })
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ failure: e.message })
  }
}
