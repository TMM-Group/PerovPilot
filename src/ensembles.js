// Histogram CART. Every split range, leaf mean and residual uses this training fold only.
function grow(x, y, rows, depth, random) {
  const sum = rows.reduce((a, i) => a + y[i], 0),
    leaf = { value: sum / rows.length }
  if (depth === 0 || rows.length < 6) return leaf
  const columns = x[0].map((_, i) => i)
  if (random) {
    for (let i = columns.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[columns[i], columns[j]] = [columns[j], columns[i]]
    }
    columns.length = Math.ceil(Math.sqrt(columns.length))
  }
  let best = null,
    gain = 0
  for (const col of columns) {
    let lo = Infinity,
      hi = -Infinity
    for (const k of rows) {
      lo = Math.min(lo, x[k][col])
      hi = Math.max(hi, x[k][col])
    }
    if (hi === lo) continue
    const bins = 24,
      counts = new Uint32Array(bins),
      sums = new Float64Array(bins)
    for (const i of rows) {
      const bin = Math.min(bins - 1, Math.floor(((x[i][col] - lo) / (hi - lo)) * bins))
      counts[bin]++
      sums[bin] += y[i]
    }
    let a = 0,
      leftSum = 0
    for (let j = 0; j < bins - 1; j++) {
      a += counts[j]
      leftSum += sums[j]
      const b = rows.length - a
      if (!counts[j] || a < 2 || b < 2) continue
      const delta = ((leftSum / a - (sum - leftSum) / b) ** 2 * a * b) / rows.length
      if (delta > gain) {
        gain = delta
        best = { col, cut: lo + (hi - lo) * ((j + 1) / bins) }
      }
    }
  }
  if (!best) return leaf
  const left = [],
    right = []
  for (const i of rows) (x[i][best.col] < best.cut ? left : right).push(i)
  if (left.length < 2 || right.length < 2) return leaf
  return { ...best, left: grow(x, y, left, depth - 1, random), right: grow(x, y, right, depth - 1, random) }
}

export function treeValue(tree, row) {
  while (tree.left) tree = row[tree.col] < tree.cut ? tree.left : tree.right
  return tree.value
}

export function ensemble(x, y, rows, method, random) {
  const trees = [],
    forest = method === 'forest',
    rounds = forest ? 24 : 40
  const bias = forest ? 0 : rows.reduce((s, i) => s + y[i], 0) / rows.length
  const weight = forest ? 1 / rounds : 0.12
  const residual = new Float64Array(y.length)
  for (const i of rows) residual[i] = y[i] - bias
  for (let t = 0; t < rounds; t++) {
    const indices = forest ? rows.map(() => rows[Math.floor(random() * rows.length)]) : rows
    const tree = grow(x, residual, indices, forest ? 5 : 3, forest ? random : null)
    trees.push(tree)
    if (!forest) for (const i of rows) residual[i] -= weight * treeValue(tree, x[i])
  }
  return {
    trees,
    weight,
    bias,
    predict: (row) => trees.reduce((s, tree) => s + weight * treeValue(tree, row), bias),
  }
}

// Exact interventional Shapley values for a tree at one (observation, background) pair.
// A leaf's coalition indicator requires a distinct features from x and b from z.
// A required feature is pivotal after a-1 inclusions and before b exclusions.
// Repeated splits reuse the same coalition membership.
const fact = [1, 1, 2, 6, 24, 120]
export function treeSHAP(tree, x, z, phi, weight = 1) {
  const sign = new Int8Array(x.length),
    path = []
  function walk(node, a, b) {
    if (!node.left) {
      if (!path.length) return
      const scale = (weight * node.value) / fact[a + b]
      for (const j of path) phi[j] += scale * (sign[j] > 0 ? fact[a - 1] * fact[b] : -fact[a] * fact[b - 1])
      return
    }
    const i = node.col
    const xx = x[i] < node.cut ? node.left : node.right,
      zz = z[i] < node.cut ? node.left : node.right
    if (xx === zz || sign[i]) return walk(sign[i] < 0 ? zz : xx, a, b)
    path.push(i)
    sign[i] = 1
    walk(xx, a + 1, b)
    sign[i] = -1
    walk(zz, a, b + 1)
    path.pop()
    sign[i] = 0
  }
  walk(tree, 0, 0)
}

export function explain(model, x, features, random) {
  const indices = x.map((_, i) => i)
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[indices[i], indices[j]] = [indices[j], indices[i]]
  }
  const background = indices.slice(0, 32).map((i) => x[i])
  const base = background.reduce((s, r) => s + model.predict(r), 0) / background.length
  const means = features.map((_, j) => background.reduce((s, r) => s + r[j], 0) / background.length)
  const samples = indices
    .slice(0, 128)
    .sort((a, b) => a - b)
    .map((i) => {
      const values = features.map((_, j) => (model.slopes ? (x[i][j] - means[j]) * model.slopes[j] : 0))
      if (model.trees)
        for (const z of background)
          for (const tree of model.trees) treeSHAP(tree, x[i], z, values, model.weight / background.length)
      const prediction = model.predict(x[i])
      const error = values.reduce((s, v) => s + v, base) - prediction
      if (!Number.isFinite(error) || Math.abs(error) > 1e-7 * (1 + Math.abs(prediction)))
        throw Error('SHAP additivity check failed. Rescale the data.')
      return { row: i + 1, prediction, values, inputs: x[i] }
    })
  const importance = features
    .map((feature, j) => ({
      feature,
      meanAbs: samples.reduce((s, p) => s + Math.abs(p.values[j]), 0) / samples.length,
    }))
    .sort((a, b) => b.meanAbs - a.meanAbs)
  return {
    base,
    background: background.length,
    backgroundRows: indices.slice(0, 32).map((i) => i + 1),
    importance,
    samples,
  }
}
