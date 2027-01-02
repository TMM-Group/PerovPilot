import { modelSHA as nep89 } from './nepStudy.js'

// The configured calculator and the checkpoint are separate citations.
// Only look up known digests. Imported JSON never controls a link destination.
const doi = (id) => 'https://doi.org/' + id
const gpumd = 'https://github.com/brucefan1983/GPUMD/blob/'
const si = gpumd + '11ba6fbdb4d71b2cdb351b39972fa057521585b3/potentials/nep/Si_2022_NEP4_4body.txt'
const weights = gpumd + 'v4.9/potentials/nep/nep89_20250409/nep89_20250409.txt'
const phonon =
  'https://github.com/TMM-Group/Phonon-Studio/blob/10f02f4a82be25a4eb0529d225d38f6160c5cf52/src/nep89.js'
export const potentialGuide = 'https://github.com/TMM-Group/PerovPilot/blob/main/docs/ml-potentials.md'
export const isPotentialQuestion = (q) =>
  /\b(?:nep(?:[1-4]|89)?|mace|gpumd|calorine|mlips?|nve|aimd|(?<!\.)md)\b|力场|机器学习(?:原子间)?势|分子动力学|原子间势|(?:晶体|晶胞)结构(?:优化|弛豫)|(?:ml|machine[- ]learning|machine[- ]learned|interatomic) potentials?\b|force[- ]fields?|molecular dynamics|(?:crystal|atomic) (?:structure )?(?:relaxation|optimi[zs]ation)/i.test(
    q,
  )

const silicon = '8f70ac445fe63cef30d1b235d6b0ba3918f05fc8a057aeb6c81fc37ebb19443e'
const citations = {
  ase: ['ASE', doi('10.1088/1361-648X/aa680e'), 'Hjorth Larsen et al. · J. Phys. Condens. Matter (2017)'],
  calorine: ['Calorine · CPUNEP', doi('10.21105/joss.06264'), 'Lindgren et al. · JOSS (2024)'],
  nep: ['NEP', doi('10.1103/PhysRevB.104.104309'), 'Fan et al. · Phys. Rev. B (2021)'],
  gpumd: ['GPUMD', doi('10.1002/mgea.70028'), 'Xu et al. · MGE Advances (2025)'],
  nep3: ['GPUMD · NEP3', doi('10.1063/5.0106617'), 'Fan et al. · J. Chem. Phys. (2022)'],
  zbl: ['NEP–ZBL', doi('10.1103/PhysRevB.108.054312'), 'Liu et al. · Phys. Rev. B (2023)'],
  nep4: ['NEP4', doi('10.1038/s41467-024-54554-x'), 'Song et al. · Nat. Commun. (2024)'],
  nep89: ['NEP89', doi('10.1038/s43588-026-01009-6'), 'Liang et al. · Nat. Comput. Sci. (2026)'],
  archive: ['NEP89 · Zenodo', doi('10.5281/zenodo.19536370'), 'Liang et al. · CC BY 4.0'],
  weights: ['NEP89 · 20250409', weights, 'GPUMD v4.9'],
  silicon: ['Si · NEP4', si, 'GPUMD v5.9.1 · Si_2022_NEP4_4body.txt'],
  mace: [
    'MACE',
    'https://proceedings.neurips.cc/paper_files/paper/2022/hash/4a36c3c51af11ed9f34615b81edb5bbc-Abstract-Conference.html',
    'Batatia et al. · NeurIPS (2022)',
  ],
  design: ['MACE · E(3)', doi('10.1038/s42256-024-00956-x'), 'Batatia et al. · Nat. Mach. Intell. (2025)'],
  torch: [
    'PyTorch',
    'https://proceedings.neurips.cc/paper_files/paper/2019/hash/bdbca288fee7f92f2bfa9f7012727740-Abstract.html',
    'Paszke et al. · NeurIPS (2019)',
  ],
  lbfgs: ['L-BFGS', doi('10.1007/BF01589116'), 'Liu & Nocedal · Math. Program. (1989)'],
  verlet: ['Velocity Verlet', doi('10.1063/1.442716'), 'Swope et al. · J. Chem. Phys. (1982)'],
  mass: ['IUPAC', doi('10.1515/pac-2015-0305'), 'Meija et al. · Pure Appl. Chem. (2016)'],
  phonon: ['Phonon Studio', phonon, 'TMM Group · BSD-3-Clause'],
}
const items = (keys) => keys.map((k) => citations[k])

export function potentialCredits(t) {
  return [
    [
      t('ML potentials & calculators', '机器学习势与计算工具'),
      items(['nep', 'nep3', 'nep4', 'zbl', 'gpumd', 'calorine', 'ase', 'mace', 'design', 'torch']),
    ],
    [
      t('Models & atomistic simulations', '预训练模型与原子模拟'),
      [
        ...items(['nep89', 'weights', 'archive', 'phonon', 'lbfgs', 'verlet', 'mass', 'silicon']),
        [
          t('How to cite your calculation', '如何引用本次计算'),
          potentialGuide,
          t('Model weights, training data and software licenses', '模型权重、训练数据与软件许可'),
        ],
      ],
    ],
  ]
}

export function potentialSources(engine, hash = '', task) {
  if (engine === 'nep89') {
    const keys = ['nep89', 'weights', 'archive', 'nep', 'nep4', 'zbl', 'phonon']
    if (!task || task === 'relax') keys.push('lbfgs')
    if (!task || task === 'md') keys.push('verlet', 'ase', 'mass')
    return items(keys)
  }
  if (!engine) return items(['ase', 'calorine', 'nep', 'mace'])
  if (engine === 'mace') return items(['mace', 'design', 'ase', 'torch'])
  if (engine === 'nep') {
    const keys = ['nep', 'calorine', 'nep3', 'ase']
    if (String(hash).toLowerCase() === silicon) keys.push('nep4', 'silicon')
    if (String(hash).toLowerCase() === nep89) keys.push('nep4', 'zbl', 'nep89', 'weights', 'archive')
    return items(keys)
  }
  return []
}
