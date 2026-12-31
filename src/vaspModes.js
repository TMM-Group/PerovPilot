// Keep export labels, the selection menu and recorded task names in sync.
export const vaspGroups = [
  [
    ['Geometry and energy', '结构与能量'],
    [
      [
        'static',
        'Static energy · SCF',
        '静态能量 · SCF',
        'Retain CHGCAR for a subsequent band calculation.',
        '保留 CHGCAR，可用于下一步能带计算。',
      ],
      [
        'relax',
        'Fixed-cell relaxation',
        '固定晶胞弛豫',
        'Optimize internal coordinates with a fixed lattice (ISIF = 2).',
        '固定晶格，仅优化原子坐标（ISIF = 2）。',
      ],
      [
        'cell',
        'Full relaxation',
        '晶格与原子全弛豫',
        'Converge stress and cutoff against the largest POTCAR ENMAX before relaxing the volume.',
        '同时优化晶胞与原子。先根据最大 ENMAX 测试截断能和应力收敛性。',
      ],
    ],
  ],
  [
    ['Electronic structure', '电子结构'],
    [
      [
        'bands',
        'Bands · line mode',
        '能带 · 高对称路径',
        'Copy CHGCAR from a matching static PBE run. Check the path for your cell and use its SCF Fermi level.',
        '先复制相同结构与赝势的静态 PBE 计算所得 CHGCAR。请核对当前晶胞的路径，以自洽费米能为准。',
      ],
      [
        'dos',
        'Total DOS',
        '总态密度',
        'Use a dense uniform mesh. Converge broadening and k-point sampling.',
        '请使用致密均匀网格并测试展宽与 k 点收敛性。',
      ],
      [
        'pdos',
        'Orbital projections · PDOS',
        '分波态密度 · PDOS',
        'Site and orbital projections (LORBIT = 11). Check the projection basis and mesh.',
        '输出原子及轨道投影（LORBIT = 11）。请核对投影基与网格。',
      ],
      [
        'soc',
        'Spin–orbit coupling · SOC',
        '自旋轨道耦合 · SOC',
        'Use vasp_ncl with PAW potentials. Zero initial moments assume a nonmagnetic system.',
        '使用 vasp_ncl 和 PAW 赝势。初始磁矩为零，适用于非磁体系。',
      ],
      [
        'hse',
        'Hybrid functional · HSE06',
        '杂化泛函 · HSE06',
        'Static screened hybrid calculation with 25% exact exchange. Check TIME and convergence.',
        '静态屏蔽杂化泛函计算，精确交换占比 25%。请检查 TIME 和自洽收敛。',
      ],
    ],
  ],
  [
    ['Optics and polarization', '光学与极化'],
    [
      [
        'optics',
        'Optical response · LOPTICS',
        '光学响应 · LOPTICS',
        'Start with 2–3× the static OUTCAR default NBANDS. Converge empty bands and mesh.',
        '可从静态 OUTCAR 默认 NBANDS 的 2–3 倍起步，测试空带数和网格收敛性。',
      ],
      [
        'dielectric',
        'Dielectric tensor & Born charges',
        '介电张量与 Born 有效电荷',
        'DFPT for insulators. Includes the clamped-ion piezoelectric tensor. No ionic relaxation.',
        '绝缘体 DFPT，含固定离子压电张量，不含离子弛豫贡献。',
      ],
      [
        'polar',
        'Berry-phase polarization',
        'Berry 相位极化',
        'Insulators only. Follow a continuous insulating path to resolve the polarization branch.',
        '仅用于绝缘体。计算自发极化需沿连续绝缘路径追踪极化分支。',
      ],
    ],
  ],
  [
    ['Phonons and mechanical response', '声子与力学响应'],
    [
      [
        'phonon',
        'Γ phonons · DFPT',
        'Γ 点声子 · DFPT',
        'Use a relaxed cell. Γ modes alone do not give a full dispersion.',
        '请使用已弛豫的晶胞。仅计算 Γ 点振动模式，完整色散需额外计算。',
      ],
      [
        'forces',
        'Displaced cell · Phonopy',
        '位移超胞力 · Phonopy',
        'Run once per displaced supercell prepared by Phonopy, then assemble force constants externally.',
        '对 Phonopy 生成的每个位移超胞分别计算力，再在本地汇总力常数。',
      ],
      [
        'elastic',
        'Elastic tensor · finite differences',
        '弹性张量 · 有限差分',
        'Relax stress first. Check cutoff and displacement convergence.',
        '先弛豫至低残余应力，再核对截断能及位移步长收敛性。',
      ],
      [
        'piezo',
        'Ionic dielectric & piezoelectric response',
        '离子介电与压电响应',
        'Use a relaxed insulator. Combines finite differences for internal strain with DFPT electric response.',
        '使用充分弛豫的绝缘体。有限差分计算内应变，DFPT 计算电场响应。',
      ],
    ],
  ],
]
export const vaspModes = Object.fromEntries(
  vaspGroups.flatMap(([, modes]) => modes.map(([key, ...value]) => [key, value])),
)

export const cubicPath = `0 0 0 G
0 0.5 0 X
0.5 0.5 0 M
0 0 0 G
0.5 0.5 0.5 R
0 0.5 0 X

0.5 0.5 0 M
0.5 0.5 0.5 R`

export function lineKpoints(path, count) {
  const points = Number(count ?? 40)
  if (!Number.isSafeInteger(points) || points < 2 || points > 500 || !path?.trim() || path.length > 8000)
    throw Error('Provide a reciprocal path and 2–500 points per segment.')
  const lines = ['Reciprocal path · verify for this cell', String(points), 'Line-mode', 'Reciprocal']
  for (const section of path.trim().split(/\n\s*\n/)) {
    const vertices = section.split(/\n/).map((line) => {
      const parts = line.trim().split(/\s+/)
      if (
        parts.length < 3 ||
        parts.length > 4 ||
        parts.slice(0, 3).some((x) => !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(x) || Math.abs(+x) > 100) ||
        (parts[3] && !/^[A-Za-z0-9_Γ′'-]{1,12}$/.test(parts[3]))
      )
        throw Error('Check path coordinates and labels.')
      return parts.slice(0, 3).map(Number).join(' ') + (parts[3] ? ' ! ' + parts[3].replace('Γ', 'G') : '')
    })
    if (vertices.length < 2) throw Error('Provide at least two vertices for each continuous path.')
    for (let i = 1; i < vertices.length; i++) {
      if (vertices[i - 1].split(' !')[0] === vertices[i].split(' !')[0])
        throw Error('Repeated adjacent path vertex.')
      lines.push(vertices[i - 1], vertices[i], '')
    }
  }
  return lines.join('\n')
}

const relax = ['IBRION = 2', 'NSW = 100', 'EDIFFG = -0.02']
const strain = ['IBRION = 6', 'NSW = 1', 'ISIF = 3', 'NFREE = 2', 'POTIM = 0.015']
const electric = ['LEPSILON = .TRUE.', 'LRPA = .FALSE.']
export function presetLines(mode, nbands, nsites) {
  const tags = {
    relax: [...relax, 'ISIF = 2'],
    cell: [...relax, 'ISIF = 3'],
    elastic: strain,
    piezo: [...strain, ...electric],
    phonon: ['IBRION = 8', 'NSW = 1', 'ISIF = 2'],
  }
  const electronic = {
    static: ['LMAXMIX = 6'],
    bands: ['# Requires matching SCF CHGCAR', 'ICHARG = 11', 'LMAXMIX = 6', 'ISYM = 0'],
    dos: ['NEDOS = 2001'],
    pdos: ['NEDOS = 2001', 'LORBIT = 11'],
    optics: ['NEDOS = 2001', 'LOPTICS = .TRUE.', 'NBANDS = ' + nbands, 'CSHIFT = 0.1'],
    dielectric: electric,
    polar: ['LCALCPOL = .TRUE.'],
    soc: [
      '# Run with vasp_ncl',
      'LSORBIT = .TRUE.',
      'ISYM = -1',
      'MAGMOM = ' + 3 * nsites + '*0.0',
      'GGA_COMPAT = .FALSE.',
    ],
    hse: ['LHFCALC = .TRUE.', 'HFSCREEN = 0.2', 'AEXX = 0.25', 'ALGO = Damped', 'TIME = 0.4', 'NELM = 160'],
    forces: ['ISYM = 0', 'ADDGRID = .TRUE.'],
  }
  return [...(electronic[mode] || []), ...(tags[mode] || ['IBRION = -1', 'NSW = 0'])]
}
