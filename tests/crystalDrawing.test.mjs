import { test } from 'node:test'
import assert from 'node:assert/strict'
import { examplePOSCAR, analyzePOSCAR } from '../src/atom.js'
import {
  axialView,
  buildCrystal,
  initialView,
  measureAtoms,
  pickAtom,
  projectCrystal,
} from '../src/atomView.js'
import { crystalSVG } from '../src/crystalDrawing.js'

const cube = analyzePOSCAR(examplePOSCAR)
const size = { width: 674, height: 310 }
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8)

test('Measurements distinguish periodic images and use real positions in Å, including the chosen vertex', () => {
  const model = buildCrystal(cube)
  const frame = projectCrystal(model, initialView, 1, size.width, size.height)
  const iodines = frame.atoms.filter((a) => a.site === 3)
  const pb = frame.atoms.find((a) => a.site === 2)
  for (const a of iodines) assert.equal(pickAtom(frame.atoms, a.x, a.y).id, a.id)
  close(measureAtoms(iodines).lengths[0], 6.3)
  close(measureAtoms([iodines[0], pb]).lengths[0], 3.15)
  close(measureAtoms([iodines[0], pb, frame.atoms.find((a) => a.site === 4)]).angle, 90)
  close(measureAtoms([iodines[0], pb, iodines[1]]).angle, 180)
})

test('View tiling preserves source geometry, and unbounded XYZ data is never wrapped or replicated', () => {
  const repeated = buildCrystal(cube, true, 2)
  assert.equal(repeated.atoms.length, 27 + 8 + 36)
  assert.equal(repeated.faces.length, 8 * 8)
  assert.equal(buildCrystal(cube, false, 3).atoms.length, 5 * 27)
  const xyz = { ...cube, nonPeriodic: true }
  const simple = buildCrystal(xyz, true, 3)
  assert.equal(simple.repeat, 1)
  assert.equal(simple.atoms.length, 5)
  assert.equal(simple.faces.length, 0)
  assert.deepEqual(
    simple.atoms.map((a) => a.cart),
    cube.sites.map((a) => a.cart),
  )
  const frame = projectCrystal(simple, initialView, 1, size.width, size.height)
  const left = Math.min(...frame.atoms.map((a) => a.x - a.r))
  const right = Math.max(...frame.atoms.map((a) => a.x + a.r))
  close(left + right, size.width)
  assert.deepEqual(cube, analyzePOSCAR(examplePOSCAR))
})

test('Oblique axial views look along direct lattice vectors and remain orthonormal', () => {
  const model = buildCrystal(
    analyzePOSCAR(examplePOSCAR.replace('0 6.30 0', '2.25 6.30 0').replace('0 0 6.30', '1 -.2 6.30')),
  )
  for (const axis of [0, 1, 2]) {
    const view = axialView(model.axes, axis)
    const frame = projectCrystal(model, view, 1, size.width, size.height)
    close(frame.axes[axis][0], 0)
    close(frame.axes[axis][1], 0)
    close(frame.axes[axis][2], 1)
    for (const row of view) close(Math.hypot(...row), 1)
  }
})

test('SVG exports native primitives, colors and annotations and respects display toggles', () => {
  const model = buildCrystal(cube)
  const frame = projectCrystal(model, initialView, 1, size.width, size.height)
  const options = {
    cell: true,
    showAxes: true,
    labels: true,
    picks: [8, 9],
    measuring: true,
    style: 'octahedra',
    colors: { Pb: '#62aa28' },
  }
  const svg = crystalSVG(model, frame, size, options)
  assert.match(svg, /viewBox="0 0 674 310"/)
  assert.match(svg, /fill="#62aa28"/)
  assert.match(svg, />Pb<\/text>/)
  assert.match(svg, /3.150 Å/)
  assert.equal(svg.match(/<polygon /g).length, 8)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity|<image|base64|<rect/)
  const noCell = crystalSVG(
    model,
    frame,
    size,
    {
      ...options,
      cell: false,
      showAxes: false,
      labels: false,
      measuring: false,
      picks: [],
      style: 'spheres',
    },
    true,
  )
  assert.match(noCell, /<rect.*fill="white"/)
  assert.equal(noCell.match(/<circle /g).length, 15)
  assert.doesNotMatch(noCell, /<polygon|<line |<text /)
})
