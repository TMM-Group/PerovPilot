import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { solveTandem } from '../src/tandem.js'
import { scanStack } from '../src/stack.js'
import { baseline } from '../src/pilot.js'
import { fitJV } from '../src/fit.js'

// Load the same JSX as the app, without a browser, a listener, or a file watcher.
const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { DeviceDetails } = await vite.ssrLoadModule('/src/Device.jsx')
const { Context } = await vite.ssrLoadModule('/src/util.js')

function render(s, standalone = true) {
  const element = createElement(DeviceDetails, { s, standalone })
  const html = renderToStaticMarkup(createElement(Context.Provider, { value: { t: (en) => en } }, element))
  assert.equal(html.match(/class="chart"/g)?.length, 1)
  assert.doesNotMatch(html, /NaN|undefined/)
  return html
}

test('2T and 4T initially show a single plot and expose profiles and optics on demand', () => {
  for (const connection of ['2T', '4T']) {
    const s = solveTandem({ connection })
    for (const standalone of [true, false]) {
      const html = render(s, standalone)
      for (const label of ['J–V', 'I–V', 'P–V', 'Profiles', 'Optics']) {
        assert.ok(html.includes('>' + label + '</button>'))
      }
      assert.equal(html.includes('>Inputs</button>'), standalone)
      assert.doesNotMatch(html, /Short-circuit profile/)
      assert.equal(html.match(/<polyline /g)?.length, connection === '2T' ? 3 : 2)
      assert.equal(html.includes('>MPP</text>'), connection === '2T')
    }
  }
})

test('Hysteresis and fit results offer their respective diagnostics without stacking plots', () => {
  const loop = render(scanStack())
  assert.match(loop, />Hysteresis<\/button>/)
  assert.match(loop, /Show reverse scan/)
  assert.equal(loop.match(/<polyline /g)?.length, 2)
  const fit = render(fitJV(baseline.curve))
  assert.match(fit, /Measured vs fitted/)
  assert.match(fit, />Residuals<\/button>/)
  assert.doesNotMatch(fit, />Profiles<\/button>/)
})

test('Pilot displays imported curves with no simulation inputs or layer profiles', () => {
  const html = render({ kind: 'jv', curve: baseline.curve, metrics: baseline.metrics }, false)
  assert.match(html, /J–V characteristic/)
  assert.doesNotMatch(html, /device-views|Profiles|Optics/)
})
