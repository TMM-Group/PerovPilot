// NEP4/NEP89 energy and analytical Cartesian forces. Adapted from
// TMM-Group/Phonon-Studio src/nep89.js at 10f02f4a82be25a4eb0529d225d38f6160c5cf52.
// Copyright (c) 2026, TMM Group and Phonon Studio contributors.
// BSD-3-Clause. Full license, conditions and disclaimer in THIRD_PARTY.md.
// Fan et al. (2022), https://arxiv.org/abs/2205.10046, Eqs. 1–11.
// All contractions are in real Cartesian coordinates, in double precision.
const elements =
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(
    ' ',
  )
const norm2 = 5 / (4 * Math.PI)
const q222 = -4 * Math.sqrt(2 / 35) * norm2 ** 1.5

function readModel(text) {
  let start = 0
  function line(name, n) {
    const end = text.indexOf('\n', start)
    const fields = text.slice(start, end).trim().split(/\s+/)
    start = end + 1
    if (end < 0 || fields.shift() !== name || fields.length !== n || fields.some((x) => !Number.isFinite(+x)))
      throw Error('Invalid NEP4 ' + name + ' header.')
    return fields.map(Number)
  }
  const end = text.indexOf('\n')
  const [version, count, ...names] = text.slice(0, end).trim().split(/\s+/)
  start = end + 1
  const N = names.length
  const Z = names.map((t) => elements.indexOf(t) + 1)
  if (
    !['nep4_zbl', 'nep4'].includes(version) ||
    !N ||
    N !== +count ||
    Z.includes(0) ||
    new Set(names).size !== N
  )
    throw Error('Use an NEP4 potential with valid element names, e.g. NEP89 from GPUMD v4.9.')
  const [inner, outer] = version === 'nep4_zbl' ? line('zbl', 2) : [0, 0]
  const [rr, ra] = line('cutoff', 4)
  const [nr, na] = line('n_max', 2).map((v) => v + 1)
  const [kr, ka] = line('basis_size', 2).map((v) => v + 1)
  const [l, m, p] = line('l_max', 3)
  const [width, final] = line('ANN', 2)
  if (
    l !== 4 ||
    m !== 2 ||
    p !== 1 ||
    final !== 0 ||
    !(ra > 0 && rr >= ra && rr <= 30) ||
    (version === 'nep4_zbl' && !(0 <= inner && inner < outer && outer <= rr)) ||
    ![nr, na, kr, ka].every((t) => Number.isInteger(t) && t >= 1 && t <= 32) ||
    !Number.isInteger(width) ||
    width < 1 ||
    width > 512
  )
    throw Error('This evaluator needs an NEP4 model with l_max 4 2 1 and fixed cutoffs.')
  const dim = nr + 6 * na,
    stride = (dim + 2) * width
  const bias = stride * N,
    coeff = bias + 1,
    scales = coeff + (nr * kr + na * ka) * N * N
  const size = scales + dim
  if (size > text.length || size > 10000000) throw Error('NEP4 weight count exceeds file or browser limits.')
  // Stream numeric tokens to avoid allocating an array of ~1M strings.
  const values = new Float64Array(size)
  const tokens = /\S+/g
  tokens.lastIndex = start
  for (let i = 0; i < size; i++) {
    const token = tokens.exec(text)
    if (!token || !Number.isFinite((values[i] = Number(token[0]))))
      throw Error('Missing or invalid NEP4 parameter.')
  }
  if (tokens.exec(text)) throw Error('Unexpected data after NEP4 parameters.')
  const pairs = new Map()
  function coefficients(a, b) {
    const pair = a * N + b
    if (!pairs.has(pair)) {
      const block = new Float64Array(nr * kr + na * ka)
      for (let i = 0; i < block.length; i++) block[i] = values[coeff + i * N * N + pair]
      pairs.set(pair, block)
    }
    return pairs.get(pair)
  }
  function site(t, q, grad) {
    for (let d = 0; d < dim; d++) q[d] *= values[scales + d]
    grad.fill(0)
    let e = -values[bias],
      i = t * stride
    const b = i + width * dim
    for (let k = 0; k < width; k++) {
      let h = -values[b + k]
      for (let d = 0; d < dim; d++) h += q[d] * values[i++]
      const act = Math.tanh(h),
        w = values[b + width + k]
      e += w * act
      const chain = w * (1 - act * act)
      for (let d = 0; d < dim; d++) grad[d] += chain * values[i - dim + d]
    }
    for (let d = 0; d < dim; d++) grad[d] *= values[scales + d]
    return e
  }
  return {
    names,
    Z,
    inner,
    outer,
    rr,
    ra,
    nr,
    na,
    kr,
    ka,
    dim,
    coefficients,
    site,
  }
}

function zbl(r, a, b, inner, outer) {
  // Rounded inverse screening length (1 / 0.46848 Å) and Coulomb factor as in CPUNEP.

  const c = (a ** 0.23 + b ** 0.23) * 2.134563
  let f = 0,
    df = 0
  for (const [w, k] of [
    [0.18175, 3.1998],
    [0.50986, 0.94229],
    [0.28022, 0.4029],
    [0.02817, 0.20162],
  ]) {
    const t = w * Math.exp(-k * r * c)
    f += t
    df -= k * c * t
  }
  const phase = (Math.PI * Math.max(0, r - inner)) / (outer - inner)
  const cut = (1 + Math.cos(phase)) / 2
  const dcut = (-Math.PI * Math.sin(phase)) / (2 * (outer - inner))
  const scale = (0.5 * 14.399645 * a * b) / r
  return [scale * f * cut, scale * ((df - f / r) * cut + f * dcut)]
}

// Cosine-windowed Chebyshev basis and derivative with respect to distance.
function project(r, rc, basis, deriv, c, offset, n, k, out, slope) {
  const s = r / rc
  const x = 2 * (s - 1) ** 2 - 1,
    dx = (4 * (s - 1)) / rc
  const w = (1 + Math.cos(Math.PI * s)) / 4,
    dw = (-Math.PI * Math.sin(Math.PI * s)) / (4 * rc)
  let a = 1,
    b = x,
    da = 0,
    db = dx
  for (let j = 0; j < k; j++) {
    basis[j] = (1 + a) * w
    deriv[j] = da * w + (1 + a) * dw
    const next = 2 * x * b - a,
      dnext = 2 * (dx * b + x * db) - da
    a = b
    b = next
    da = db
    db = dnext
  }
  for (let h = 0; h < n; h++) {
    let sum = 0,
      dsum = 0
    for (let j = 0; j < k; j++) {
      sum += basis[j] * c[offset]
      dsum += deriv[j] * c[offset++]
    }
    out[h] = sum
    slope[h] = dsum
  }
}

// Real solid harmonics on the unit sphere. Normalization factors are
// absorbed into the power spectrum, so derivatives of P_l need no roots.
function harmonics(x, y, z, s) {
  const z2 = z * z,
    u = x * x - y * y,
    v = 2 * x * y,
    r = x * u - y * v,
    t = y * u + x * v
  s[0] = x
  s[1] = y
  s[2] = z
  s[3] = (3 * z2 - 1) / 2
  s[4] = x * z
  s[5] = y * z
  s[6] = u
  s[7] = v
  s[8] = (z * (5 * z2 - 3)) / 2
  s[9] = x * (5 * z2 - 1)
  s[10] = y * (5 * z2 - 1)
  s[11] = u * z
  s[12] = v * z
  s[13] = r
  s[14] = t
  s[15] = (35 * z2 * z2 - 30 * z2 + 3) / 8
  s[16] = x * z * (7 * z2 - 3)
  s[17] = y * z * (7 * z2 - 3)
  s[18] = u * (7 * z2 - 1)
  s[19] = v * (7 * z2 - 1)
  s[20] = z * r
  s[21] = z * t
  s[22] = u * u - v * v
  s[23] = 2 * u * v
}

function angular(q, moments, nr, na) {
  const f = 1 / (4 * Math.PI)
  for (let n = 0; n < na; n++) {
    const s = moments[n],
      i = nr + n
    const pair = (k) => s[k] ** 2 + s[k + 1] ** 2
    q[i] = 3 * f * (pair(0) + s[2] ** 2)
    q[i + na] = 5 * f * (s[3] ** 2 + 3 * pair(4) + 0.75 * pair(6))
    q[i + 2 * na] = 7 * f * (s[8] ** 2 + (3 / 8) * pair(9) + (15 / 4) * pair(11) + (5 / 8) * pair(13))
    q[i + 3 * na] =
      9 *
      f *
      (s[15] ** 2 + (5 / 8) * pair(16) + (5 / 16) * pair(18) + (35 / 8) * pair(20) + (35 / 64) * pair(22))
    // Wigner contractions in Cartesian form. The l=2 traceless tensor
    // T = sum_j g_j (3 u_j u_j' - I)/2 has one cubic invariant, det(T).
    const zz = s[3],
      xx = 0.75 * s[6] - zz / 2,
      yy = -zz - xx
    const xz = 1.5 * s[4],
      yz = 1.5 * s[5],
      xy = 0.75 * s[7]
    q[i + 4 * na] = q222 * (xx * yy * zz + 2 * xy * xz * yz - zz * xy * xy - yy * xz * xz - xx * yz * yz)
    q[i + 5 * na] = (7 / 15) * q[i] ** 2
  }
}

function cross(a, b) {
  return [a[1] * b[2] - b[1] * a[2], a[2] * b[0] - b[2] * a[0], a[0] * b[1] - a[1] * b[0]]
}
function vector(a) {
  return a?.length === 3 && a.every(Number.isFinite)
}
function imageRanges(cell, cutoff) {
  if (cell.length !== 3 || !cell.every(vector)) throw Error('Invalid lattice.')
  const normals = cell.map((_, k) => cross(cell[(k + 1) % 3], cell[(k + 2) % 3]))
  const volume = Math.abs(cell[0].reduce((a, v, i) => a + normals[0][i] * v, 0))
  if (!Number.isFinite(volume) || volume < 1e-9) throw Error('Singular lattice.')
  const bounds = normals.map((normal) => (Math.hypot(...normal) * cutoff) / volume)
  if (bounds.reduce((p, v) => p * (1 + 2 * v), 1) > 100000)
    throw Error('Ill-conditioned cell. Reduce its basis or check units.')
  return bounds
}

// Back-propagate the site-network gradient through the rotational invariants.
// The moment buffer can be reused as its own adjoint after the forward pass.
function reverseAngular(grad, q1, moments, nr, na) {
  const f = 1 / (4 * Math.PI)
  for (let n = 0; n < na; n++) {
    const i = nr + n,
      s = moments[n]
    const p1 = 6 * f * (grad[i] + (14 / 15) * q1[n] * grad[i + 5 * na])
    const p2 = 10 * f * grad[i + na],
      p3 = 14 * f * grad[i + 2 * na],
      p4 = 18 * f * grad[i + 3 * na]
    const zz = s[3],
      xx = 0.75 * s[6] - zz / 2,
      yy = -zz - xx,
      xz = 1.5 * s[4],
      yz = 1.5 * s[5],
      xy = 0.75 * s[7]
    const det = q222 * grad[i + 4 * na]
    const dxx = yy * zz - yz * yz,
      dyy = xx * zz - xz * xz,
      dzz = xx * yy - xy * xy
    for (let t = 0; t < 3; t++) s[t] *= p1
    s[3] = p2 * s[3] + det * (dzz - 0.5 * (dxx + dyy))
    s[4] = 3 * (p2 * s[4] + det * (xy * yz - yy * xz))
    s[5] = 3 * (p2 * s[5] + det * (xy * xz - xx * yz))
    s[6] = 0.75 * (p2 * s[6] + det * (dxx - dyy))
    s[7] = 0.75 * p2 * s[7] + 1.5 * det * (xz * yz - zz * xy)
    s[8] *= p3
    s[15] *= p4
    for (let j = 0; j < 2; j++) {
      s[9 + j] *= (p3 * 3) / 8
      s[11 + j] *= (p3 * 15) / 4
      s[13 + j] *= (p3 * 5) / 8
      s[16 + j] *= (p4 * 5) / 8
      s[18 + j] *= (p4 * 5) / 16
      s[20 + j] *= (p4 * 35) / 8
      s[22 + j] *= (p4 * 35) / 64
    }
  }
}

// Reverse of harmonics(). The component parallel to the unit vector
// is removed when chaining through u = displacement / |displacement|.
function reverseHarmonics(x, y, z, s, d) {
  const z2 = z * z,
    u = s[6],
    v = s[7],
    r = s[13],
    t = s[14]
  const dr = d[13] + z * d[20],
    dt = d[14] + z * d[21]
  const du = d[6] + z * d[11] + (7 * z2 - 1) * d[18] + x * dr + y * dt + 2 * (u * d[22] + v * d[23])
  const dv = d[7] + z * d[12] + (7 * z2 - 1) * d[19] - y * dr + x * dt + 2 * (u * d[23] - v * d[22])
  const gx =
    d[0] + z * d[4] + (5 * z2 - 1) * d[9] + z * (7 * z2 - 3) * d[16] + u * dr + v * dt + 2 * (x * du + y * dv)
  const gy =
    d[1] +
    z * d[5] +
    (5 * z2 - 1) * d[10] +
    z * (7 * z2 - 3) * d[17] -
    v * dr +
    u * dt +
    2 * (x * dv - y * du)
  const gz =
    d[2] +
    3 * z * d[3] +
    x * d[4] +
    y * d[5] +
    ((15 * z2 - 3) * d[8]) / 2 +
    10 * z * (x * d[9] + y * d[10]) +
    u * d[11] +
    v * d[12] +
    ((35 * z2 - 15) * z * d[15]) / 2 +
    (21 * z2 - 3) * (x * d[16] + y * d[17]) +
    14 * z * (u * d[18] + v * d[19]) +
    r * d[20] +
    t * d[21]
  return [gx, gy, gz]
}

export function loadNEP(text) {
  const { names, Z, inner, outer, rr, ra, nr, na, kr, ka, dim, coefficients, site } = readModel(text)
  function evaluate(lattice, types, fractionalCoordinates) {
    const [a, b, c] = lattice
    const [rx, ry, rz] = imageRanges(lattice, rr)
    const N = types.length
    if (!N || fractionalCoordinates.length !== N || !fractionalCoordinates.every(vector))
      throw Error('Expected three finite fractional coordinates per atom.')
    if (N > 96 || N * N * (1 + 2 * rx) * (1 + 2 * ry) * (1 + 2 * rz) > 4e6) throw Error('cell-size')
    const ids = types.map((name) => {
      const type = names.indexOf(name)
      if (type < 0) throw Error('No NEP weights for ' + name + '.')
      return type
    })
    const pos = fractionalCoordinates.map((row) => row.map((x) => x - Math.floor(x)))
    const basis = new Float64Array(Math.max(kr, ka))
    const g = new Float64Array(Math.max(nr, na))
    const s = new Float64Array(24)
    const moments = Array.from({ length: na }, () => new Float64Array(24))
    const q = new Float64Array(dim)
    const grad = new Float64Array(dim),
      q1 = new Float64Array(na)
    const deriv = new Float64Array(basis.length),
      slope = new Float64Array(g.length)
    const adj = new Float64Array(24)
    const forces = types.map(() => [0, 0, 0])
    let total = 0
    for (let i = 0; i < N; i++) {
      const u = ids[i],
        p = pos[i]
      const neighbors = []
      q.fill(0)
      for (const row of moments) row.fill(0)
      for (let j = 0; j < N; j++) {
        const v = ids[j],
          rj = pos[j]
        const X = rj[0] - p[0],
          Y = rj[1] - p[1],
          D = rj[2] - p[2]
        const left = Math.ceil(-rx - X),
          right = Math.floor(rx - X)
        if (left > right) continue
        const lo = Math.ceil(-ry - Y),
          hi = Math.floor(ry - Y)
        if (lo > hi) continue
        const first = Math.ceil(-rz - D),
          last = Math.floor(rz - D)
        if (first > last) continue
        const weights = coefficients(u, v)
        for (let h = left; h <= right; h++)
          for (let k = lo; k <= hi; k++)
            for (let l = first; l <= last; l++) {
              if (i === j && h === 0 && k === 0 && l === 0) continue
              const dx = (X + h) * a[0] + (Y + k) * b[0] + (D + l) * c[0]
              const dy = (X + h) * a[1] + (Y + k) * b[1] + (D + l) * c[1]
              const dz = (X + h) * a[2] + (Y + k) * b[2] + (D + l) * c[2]
              const r2 = dx * dx + dy * dy + dz * dz
              if (r2 >= rr * rr) continue

              if (r2 < 0.16) throw Error('overlap')
              const r = Math.sqrt(r2)
              const [repulsion, repulsiveSlope] = r < outer ? zbl(r, Z[u], Z[v], inner, outer) : [0, 0]
              total += repulsion
              project(r, rr, basis, deriv, weights, 0, nr, kr, g, slope)
              for (let n = 0; n < nr; n++) q[n] += g[n]
              // Self images contribute energy, but their displacements
              // are fixed when the central site moves at fixed lattice.
              if (i !== j) neighbors.push([j, dx / r, dy / r, dz / r, r, repulsiveSlope, weights])
              if (r >= ra) continue
              project(r, ra, basis, deriv, weights, nr * kr, na, ka, g, slope)
              harmonics(dx / r, dy / r, dz / r, s)
              for (let n = 0; n < na; n++) {
                const row = moments[n]
                for (let k = 0; k < 24; k++) row[k] += g[n] * s[k]
              }
            }
      }
      angular(q, moments, nr, na)
      q1.set(q.subarray(nr, nr + na))
      total += site(u, q, grad)
      reverseAngular(grad, q1, moments, nr, na)
      for (const [j, x, y, z, r, repulsiveSlope, weights] of neighbors) {
        project(r, rr, basis, deriv, weights, 0, nr, kr, g, slope)
        let dr = repulsiveSlope,
          gx = 0,
          gy = 0,
          gz = 0
        for (let n = 0; n < nr; n++) dr += grad[n] * slope[n]
        if (r < ra) {
          project(r, ra, basis, deriv, weights, nr * kr, na, ka, g, slope)
          harmonics(x, y, z, s)
          adj.fill(0)
          for (let n = 0; n < na; n++) {
            let scale = 0
            const row = moments[n]
            for (let k = 0; k < 24; k++) {
              scale += row[k] * s[k]
              adj[k] += row[k] * g[n]
            }
            dr += scale * slope[n]
          }
          ;[gx, gy, gz] = reverseHarmonics(x, y, z, s, adj)
          dr -= (gx * x + gy * y + gz * z) / r
        }
        const fx = x * dr + gx / r,
          fy = y * dr + gy / r,
          fz = z * dr + gz / r
        forces[i][0] += fx
        forces[i][1] += fy
        forces[i][2] += fz
        forces[j][0] -= fx
        forces[j][1] -= fy
        forces[j][2] -= fz
      }
    }
    if (!Number.isFinite(total) || !forces.every(vector)) throw Error('nonfinite')
    return { energy: total, forces }
  }
  return { evaluate }
}
