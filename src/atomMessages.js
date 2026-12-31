// Localize validation messages at the presentation boundary. Parsers keep
// stable error text for command-line consumers and regression checks.
const validation = [
  [/Use element symbols|Check the element symbols/, '请使用元素符号与正整数，例如 CsPbI3。'],
  [/Enter three distinct/, '请填写三个不同的元素符号，例如 Cs、Pb 和 I。'],
  [/positive lattice constant/, '晶格常数应为正值，单位为 Å。'],
  [/Check strain/, '请检查应变和重复次数。重复次数须为正整数，总位点数最多 50,000。'],
  [/Check the site number/, '请核对位点序号和替换元素。'],
  [/Cannot remove the only site/, '晶胞至少需要保留一个位点。'],
  [/expected a finite decimal/i, '请输入有限数值并检查单位。'],
  [/Missing data at POSCAR line (\d+)/, 'POSCAR 第 $1 行缺少数据。'],
  [/one nonzero scale/, '请填写一个非零缩放因子或三个正的缩放因子。'],
  [/three lattice components/, '每行晶格矢量应有三个分量。'],
  [/lattice\./, '请检查晶格是否满足右手定则且线性无关。'],
  [/VASP 5\+ element/, '第 6 行应为 VASP 5 及以上版本的元素符号，例如 Cs Pb I。'],
  [/positive integer count/, '每种元素的原子数须为正整数。'],
  [/50,000-site/, '该结构超过了 50,000 个位点。'],
  [/Select Direct/, '请指定 Direct 或 Cartesian 坐标类型。'],
  [/Incomplete position on line (\d+)/, '第 $1 行坐标不完整。'],
  [/three T\/F flags on line (\d+)/, '第 $1 行需填写三个 T 或 F 标志。'],
  [/Non-finite atomic/, '请检查坐标数值。'],
  [/Duplicate periodic site on line (\d+)/, '第 $1 行与已有原子处于同一周期性位点。'],
  [/Unexpected trailing data/, '检测到额外数据，请检查离子数或删除速度和续算信息。'],
  [/ENCUT and reciprocal/, 'ENCUT 和 k 点间距须为正值。'],
  [/positive integer NBANDS/, '光学响应计算需要填写正整数 NBANDS。'],
  [/Unreasonable k mesh/, 'k 点网格超出合理范围，请核对间距和晶胞单位。'],
  [/Use EIGENVAL, DOSCAR/, '仅支持 vasprun.xml、OUTCAR、EIGENVAL、DOSCAR 和 OSZICAR 文件。'],
  [/EIGENVAL under 40/, 'EIGENVAL 文件上限为 40 MB。'],
  [/Only spin-degenerate|ISPIN=1/, '仅支持无自旋轨道耦合的自旋简并体系（ISPIN = 1）。'],
  [/Incomplete EIGENVAL|Unexpected extra EIGENVAL/, 'EIGENVAL 行数与声明的能带数或 k 点数不符。'],
  [/even electron count/, '需要偶数电子以及占据带和空带。'],
  [
    /Partial or inconsistent occupations/,
    '检测到部分占据或占据数不一致，请使用无自旋轨道耦合的自旋简并绝缘体。',
  ],
  [/No positive sampled gap/, '未找到正带隙，请检查占据数和能带重叠。'],
  [/Missing, spin-resolved/, '本征值缺失、包含自旋分量或超出大小限制。'],
  [/Incomplete eigenvalues/, 'vasprun.xml 中的本征值不完整。'],
  [/Expected a complete vasprun|Missing final calculation/, 'vasprun.xml 不完整，请检查计算是否结束。'],
  [/No supported data in vasprun/, 'vasprun.xml 内未找到可分析数据。'],
  [/DOS/, '请检查态密度数据的自旋通道、列数、能量网格与行数。'],
  [/Negative mean imaginary/, '介电函数虚部均值为负，请检查光学计算。'],
  [/dielectric tensor|tensor components/, '请检查介电张量是否完整，实部与虚部应使用相同能量网格。'],
  [/No ionic total/, '未在 OUTCAR 中识别离子步能量、费米能或光学数据。'],
  [/Expected ionic steps/, 'OSZICAR 应包含有 F= 的离子步。'],
  [/ascending energy points/, '光谱能量须递增，吸收系数非负且不能全为零。'],
  [/Use 0 < Eg/, '请检查 0 < Eg ≤ Eda < 4.43 eV、温度 100–600 K，厚度为正且不超过 10 mm。'],
  [/Spectrum must cover/, '光谱能量范围应覆盖最低偶极允许直接跃迁能 Eda。'],
  [/No significant overlap/, '有效光谱重叠不足，请核对吸收边、光谱、温度和单位。'],
  [/Failed to fetch|aborted|timeout/i, '请检查网络连接。'],
]
export function atomMessage(message, t) {
  const entry = validation.find(([rule]) => rule.test(message))
  if (!entry) return message
  const [rule, translation] = entry
  return t(message, translation.replace('$1', message.match(rule)[1] || ''))
}
