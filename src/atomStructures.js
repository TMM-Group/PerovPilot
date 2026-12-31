import { analyzePOSCAR, atomElements, atomNumber, directPOSCAR } from './atom.js'

export const database = 'https://alexandria.icams.rub.de/pbe/v1/structures'
export const referenceLicense = 'https://creativecommons.org/licenses/by/4.0/'

const subscripts = '₀₁₂₃₄₅₆₇₈₉'
export const displayFormula = (formula) => formula.replace(/\d/g, (digit) => subscripts[+digit])

// OPTIMADE requires a reduced formula with lexicographic element order.
export function reducedFormula(formula) {
  const s = formula
    .trim()
    .replace(/\s/g, '')
    .replace(/[₀-₉]/g, (digit) => subscripts.indexOf(digit))
  if (s.length > 100 || !/^(?:[A-Z][a-z]?\d*)+$/.test(s))
    throw Error('Use element symbols and integer counts, e.g. CsPbI3 or CH6PbI3N.')
  const counts = new Map()
  for (const [, e, n] of s.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    if (!atomElements.has(e) || (n && (!/^[1-9]/.test(n) || +n > 50000)))
      throw Error('Check the element symbols and atom counts.')
    counts.set(e, (counts.get(e) || 0) + +(n || 1))
  }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const factor = [...counts.values()].reduce(gcd)
  return [...counts.keys()]
    .sort()
    .map((e) => e + (counts.get(e) === factor ? '' : counts.get(e) / factor))
    .join('')
}

export function queryURL(formula) {
  const params = new URLSearchParams({
    filter: 'chemical_formula_reduced="' + reducedFormula(formula) + '"',
    page_limit: '12',
    response_fields:
      'chemical_formula_reduced,lattice_vectors,cartesian_site_positions,species,species_at_sites,dimension_types,nsites,structure_features,_alexandria_space_group',
  })
  return database + '?' + params
}

function byElement(sites) {
  const groups = new Map()
  for (const site of sites) {
    if (!groups.has(site.element)) groups.set(site.element, [])
    groups.get(site.element).push(site)
  }
  return {
    species: [...groups.keys()],
    counts: [...groups.values()].map((g) => g.length),
    sites: [...groups.values()].flat(),
  }
}

export function fromOptimade({ id, attributes: a }) {
  const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  if (
    !/^agm\d+$/.test(id) ||
    !vector(a.dimension_types) ||
    !a.dimension_types.every((x) => x === 1) ||
    !Array.isArray(a.lattice_vectors) ||
    a.lattice_vectors.length !== 3 ||
    !a.lattice_vectors.every(vector) ||
    !Number.isInteger(a.nsites) ||
    a.nsites < 1 ||
    a.nsites > 50000 ||
    a.cartesian_site_positions.length !== a.nsites ||
    a.species_at_sites.length !== a.nsites ||
    a.structure_features?.length
  )
    throw Error('Expected an ordered, periodic bulk crystal.')
  const elements = new Map()
  for (const species of a.species) {
    const syms = species.chemical_symbols
    if (
      syms.length !== 1 ||
      !atomElements.has(syms[0]) ||
      species.concentration?.length !== 1 ||
      species.concentration[0] !== 1 ||
      elements.has(species.name)
    )
      throw Error('Disordered or partially occupied species.')
    elements.set(species.name, syms[0])
  }
  const grouped = byElement(
    a.cartesian_site_positions.map((cart, i) => {
      const element = elements.get(a.species_at_sites[i])
      if (!vector(cart) || !element) throw Error('Unknown or incomplete site.')
      return { element, cart }
    }),
  )
  const text = [
    'Alexandria PBE ' + id,
    '1',
    ...a.lattice_vectors.map((v) => v.join(' ')),
    grouped.species.join(' '),
    grouped.counts.join(' '),
    'Cartesian',
    ...grouped.sites.map((s) => s.cart.join(' ')),
    '',
  ].join('\n')
  const x = analyzePOSCAR(text)
  if (reducedFormula(x.formula) !== a.chemical_formula_reduced) throw Error('Inconsistent formula.')
  return {
    id,
    formula: x.formula,
    group: a._alexandria_space_group,
    nsites: x.sites.length,
    text: directPOSCAR(x),
  }
}

export async function findStructures(formula, request = fetch) {
  const url = queryURL(formula)
  const response = await request(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(18000),
  })
  if (!response.ok) throw Error('Alexandria HTTP ' + response.status)
  const data = (await response.json()).data
  if (!Array.isArray(data)) throw Error('Missing OPTIMADE data.')
  const results = []
  for (const item of data.slice(0, 12)) {
    try {
      const row = fromOptimade(item)
      if (reducedFormula(row.formula) === reducedFormula(formula)) results.push(row)
    } catch {
      /* Skip partial occupancy, disordered and malformed structures. */
    }
  }
  return results
}

export function cubicABX3(A, B, X, lattice) {
  if (![A, B, X].every((e) => atomElements.has(e)) || new Set([A, B, X]).size !== 3)
    throw Error('Enter three distinct element symbols such as Cs, Pb and I.')
  const a = atomNumber(lattice)
  if (a <= 0) throw Error('Set a positive lattice constant in Å.')
  return directPOSCAR(
    analyzePOSCAR(
      [
        `${A}${B}${X}3 ideal cubic, unrelaxed`,
        a,
        '1 0 0',
        '0 1 0',
        '0 0 1',
        [A, B, X].join(' '),
        '1 1 3',
        'Direct',
        '0 0 0',
        '0.5 0.5 0.5',
        '0.5 0.5 0',
        '0.5 0 0.5',
        '0 0.5 0.5',
        '',
      ].join('\n'),
    ),
  )
}

// Compose one site edit, an isotropic strain and diagonal replication. Preserve T/F flags.
export function transformStructure(
  text,
  { repeat = [1, 1, 1], strain = 0, site = null, replace = null } = {},
) {
  const x = analyzePOSCAR(text)
  const factor = 1 + atomNumber(strain) / 100
  const n = repeat.map(atomNumber)
  if (
    factor <= 0 ||
    n.length !== 3 ||
    n.some((k) => k < 1 || !Number.isSafeInteger(k)) ||
    n[0] * n[1] * n[2] * x.sites.length > 50000
  )
    throw Error('Check strain and positive integer repeats. Maximum 50,000 sites.')
  if (
    site !== null &&
    (!Number.isInteger(site) ||
      site < 0 ||
      site >= x.sites.length ||
      (!atomElements.has(replace) && replace !== 'vacancy'))
  )
    throw Error('Check the site number and new element.')
  const lattice = x.lattice.map((v, j) => v.map((a) => a * n[j] * factor))
  const sites = []
  x.sites.forEach(({ element, frac, flags }, index) => {
    if (site === index && replace === 'vacancy') return
    for (let i = 0; i < n[0]; i++)
      for (let j = 0; j < n[1]; j++)
        for (let k = 0; k < n[2]; k++)
          sites.push({
            element: site === index ? replace : element,
            flags,
            frac: [i, j, k].map((offset, l) => (frac[l] + offset) / n[l]),
          })
  })
  if (!sites.length) throw Error('Cannot remove the only site.')
  const result = directPOSCAR({ ...x, ...byElement(sites), title: 'Edited ' + x.title, lattice })
  analyzePOSCAR(result)
  return result
}
