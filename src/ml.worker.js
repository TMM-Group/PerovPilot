import { compareCSV } from './analyst.js'
self.onmessage = ({ data: { text, settings } }) => {
  try {
    self.postMessage({ fits: compareCSV(text, settings.target, settings.features, settings) })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
