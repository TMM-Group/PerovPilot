# Atom · VASP inputs and local analysis

## 中文操作路径

1. 在「晶体结构」中在线查询化学式，选定条目后点「载入结构」。也可选离线条目、导入 POSCAR 或 CONTCAR，或在「建模」里新建立方 ABX₃。检索 MAPbI₃ 用 CH3NH3PbI3，检索 FAPbI₃ 用 CH5N2PbI3。
2. 拖动晶胞可旋转，滚轮或双指可缩放，双击可复位。点选原子查看 POSCAR 序号和分数坐标，点「编辑位点」可将序号带入建模页。边界副本不增加原子数，近邻连线仅供参考。设置 a、b、c 的重复次数可扩胞。要在整个超胞中仅替换一个原子，请先扩胞，重复次数自动恢复为 1 后按新 POSCAR 的 1 起始序号编辑。空位和应变模型需要另行检查化学合理性、电荷及结构弛豫。
3. 在「VASP 输入」选择静态、固定晶胞弛豫、态密度或光学响应。生成后按文件名切换预览，可复制、单独下载或下载 ZIP，在本地按屏幕显示的顺序准备授权 POTCAR。选择 KSPACING 时请确认目录中没有旧 KPOINTS。完成弛豫后可重新导入 CONTCAR。
4. 在本地运行 VASP 并核对收敛。将同一体系的文件一起拖入「结果」左侧上传区。右侧自动展示能量、能带、态密度或光谱。按文件名和图表标签切换，导出 SVG 或完整 CSV。成功导入新批次后会替换原有结果。
5. 「结果」页可直接查看 SLME 要求并进入光学计算设置。估算需要含 LOPTICS 介电函数的 vasprun.xml 或 OUTCAR，以及基本带隙和最低允许直接跃迁能。请确认直接跃迁是否允许，再使用候选值。SLME 是理论筛选上限，无法由单一带隙推断实测效率。估算后可下载 J–V、25–2000 nm 的厚度扫描表及参数。请在离开本页前导出。

结构图上方显示空间群。晶体计算在本机使用 moyo 分析最多 512 个位点，默认位置容差为 0.0001 Å。结构库的原始标注可能与当前结构分析不同，可对照查看。

## Structure sources and geometry

[moyo](https://github.com/spglib/moyo) evaluates symmetry locally on the current cell, up to 512 sites at a position tolerance of 0.0001 Å. The viewer distinguishes a database assignment from symmetry identified for the displayed coordinates.

Search uses the [Alexandria PBE OPTIMADE API](https://alexandria.icams.rub.de/pbe/v1/structures). Only the reduced chemical formula and fixed query options are sent on search. The request omits credentials. Use element symbols and positive integer counts. Repeated symbols are summed and the formula is reduced in lexicographic order. The app screens the first 12 records for ordered 3D cells, checks the stoichiometry and converts Cartesian sites to a grouped Direct POSCAR. Disordered structures and incomplete records are skipped. A matching composition alone does not establish a perovskite phase or stability.

Eight [reference structures](../src/atomReferences.js) are available offline under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Their Alexandria IDs are retained in the POSCAR title. See [third-party notices](../THIRD_PARTY.md) and [Schmidt et al.](https://doi.org/10.1016/j.mtphys.2024.101560). The initial [CsPbI₃ example](../examples/POSCAR) is an ideal, unrelaxed cubic five-site cell at a chosen 6.30 Å. Select **Load structure** to replace it with a specific database entry.

The [geometry reader](../src/atom.js) accepts VASP 5+ element symbols, positive integer species counts and right-handed cells. It handles single scales, negative target volumes, three Cartesian scales, Direct and Cartesian positions and selective dynamics. Import of a file named CONTCAR strips a complete separate three-component velocity block. Remove other MD restart data before use. Limit inputs to 10 MB and 50,000 sites. The preview draws up to the first 1,200 sites. Downloads and the editor retain all sites.

Drag to rotate, scroll or pinch to zoom and double-click to reset. Keyboard controls on the focused viewer are the arrow keys, +, − and 0. Use the fullscreen button where supported. Select an atom to inspect its one-based POSCAR index and original fractional coordinates. **Edit site** transfers the index to the model editor. Boundary copies on opposite faces share the same site index. A copy adds no atoms to the exported file.

**Bonds** shows short contacts in the visible cell. A pair must lie within 4 Å and within 1.16 times the nearest visible neighbor distance of each endpoint. Hiding boundary copies changes which neighbors are visible. These display connections and sphere sizes are schematic. Use a dedicated structural analysis to determine chemical bonding or periodic coordination.

Row lattice vectors are in Å. Angles α, β and γ are in degrees and volume in Å³. The duplicate check rounds periodic fractional coordinates to eight decimal places. Inspect interatomic distances independently. Isotropic strain scales all three lattice vectors. The [model editor](../src/atomStructures.js) applies an optional one-based substitution or vacancy before diagonal replication, groups sites by element and retains selective-dynamics flags. Distinct potential groups carrying the same symbol will merge during modeling. Check the new POTCAR order after each edit.

## Preparing the local run

The right panel first previews the normalized POSCAR. After **Generate VASP inputs**, select INCAR, POSCAR or the optional Γ-centered KPOINTS to preview, copy or download that file. Previews show the first 400 lines. Copy, download and ZIP preserve the complete text. Formula subscripts are for display and search. VASP files use plain digits. Use a fresh directory for each ZIP. For the mesh, divide the length of each reciprocal lattice vector including 2π by the requested spacing in Å⁻¹ and round up. For the illustrative CsPbI₃ cell, 0.20 produces 5×5×5 and 0.18 produces 6×6×6. Select KSPACING to write KSPACING and KGAMMA in INCAR and omit KPOINTS. An existing KPOINTS in the run directory takes priority.

Supply licensed POTCAR data in the displayed species order. Confirm ENCUT against ENMAX and test convergence, spin, dispersion, symmetry and sampling. These bulk drafts use nonmagnetic PBE without spin–orbit coupling. Assess SOC separately for Pb and other heavy elements. No VASP process runs in the browser.

| Preset | Intended use |
| --- | --- |
| Static | Evaluate a fixed structure. Check the default NBANDS in OUTCAR. |
| Relaxation | Optimize internal coordinates with fixed lattice, ISIF = 2. Inspect forces and reimport CONTCAR. |
| DOS | Static run with NEDOS = 2001. Increase k sampling and test smearing. |
| Optics | Static independent-particle LOPTICS with NEDOS = 2001 and CSHIFT = 0.1 eV. Start near two or three times the static default NBANDS, then converge empty states, mesh, broadening and spectral range. |

[VASP geometry](https://vasp.at/wiki/POSCAR) · [KSPACING](https://vasp.at/wiki/KSPACING) · [LOPTICS](https://vasp.at/wiki/LOPTICS) · [DOSCAR](https://vasp.at/wiki/DOSCAR) · [EIGENVAL](https://vasp.at/wiki/EIGENVAL)

## Reading outputs

The [local text readers](../src/atomResults.js) handle uncompressed files. Drop related files together into **Upload results**, or click the drop area to choose them. Limits are 10 files and 160 MB per batch, 80 MB per file and 40 MB per EIGENVAL. The reader checks the contents first, then recognizes standard filenames and spectrum extensions. The first file with optical data opens automatically if available. Select a filename to switch results, then a tab to change plots. A successful new batch replaces the previous one. A failed file leaves the other successful imports available. The browser study history retains file names and numerical summaries. Files and detailed arrays stay in memory while the page is active. Check run identity and convergence independently.

| Input | Analysis and limits |
| --- | --- |
| EIGENVAL | Static spin-degenerate insulators only. The same valence count must be filled throughout with consistent 1/0 or 2/0 occupations within 0.001 and even NELECT. Avoid SOC, MD, spin-resolved or partially filled output. The plot shows up to two bands on either side of the gap in file order. The horizontal scale counts k points. |
| DOSCAR | Total DOS per cell relative to the header Fermi energy. Three-column unpolarized and five-column spin-resolved total blocks are supported. Projected DOS is skipped. |
| OUTCAR | Ionic TOTEN from free-energy blocks, last Fermi energy, NBANDS and first density or unlabelled optical tensor pair. Missing final timing triggers a warning. |
| OSZICAR | Ionic F values from relaxation or static steps. Curves show the change relative to the last value. CSV gives absolute values. |
| vasprun.xml | Standard complete VASP text XML. Reads ionic free energies and the last calculation's total DOS, eigenvalues and first unlabelled or density-density dielectric array. Checks spin settings and limits XML eigenvalue conversion to one million band entries. Unsupported band or DOS channels produce warnings. |

The sampled fundamental gap is CBM minus VBM. The smallest vertical gap uses a common k point. They are classed as direct when they agree within 10⁻⁶ eV. A sparse mesh can miss extrema. A direct transition can be symmetry forbidden. Validate any transfer of a Kohn–Sham gap to Device experimentally.

## SLME screening

Open the **SLME** tab of a file containing an absorption spectrum. Check the gap assumptions, select **Estimate SLME**, then switch between the ideal J–V plot and thickness dependence. Edit parameters to rerun the estimate. Results and active tabs are retained while switching files in this batch.

The thickness comparison keeps the supplied spectrum, temperature and gap assumptions fixed while sampling 15 thicknesses from 25 to 2,000 nm. Its CSV includes SLME, Jsc, Voc and fill factor. The main estimate always uses the specified thickness.

The implementation follows [Yu and Zunger, Physical Review Letters 108, 068701 (2012)](https://doi.org/10.1103/PhysRevLett.108.068701). Supply a physically consistent absorption spectrum, fundamental gap Eg, lowest direct allowed transition Eda ≥ Eg, thickness in nm and temperature in K. The explicit shortcut assumes that the smallest sampled direct gap is allowed. Verify selection rules, quasiparticle corrections and the alignment of the absorption onset. Changing the gaps does not shift the spectral data.

For VASP optical data the scalar dielectric response is the trace divided by three. The extinction coefficient is the imaginary part of the complex square root of this scalar. The conversion to α uses 4πκ/λ with λ in cm. This isotropic approximation omits anisotropy, excitons and local-field effects in the independent-particle calculation.

The model assumes a perfect rear reflector, no front reflection and complete carrier collection. With L in cm, the absorptance is 1 − exp(−2αL). It is zero below Eda to suppress artificial subgap tails, and zero outside the uploaded range. The spectrum must span Eda. An upper cutoff below 4.43 eV triggers a warning. The code interpolates α linearly in photon energy.

The incident power is the integral of the full 2,002-point [ASTM G173-03 AM1.5G spectrum](../src/am15g.js), approximately 1000.371 W/m². Jsc integrates absorbed photon flux on the original wavelength grid with clipped endpoints. J₀,rad integrates hemispherical blackbody photon emission times absorptance and elementary charge. The radiative fraction is exp[−(Eda − Eg)/(kBT)]. J₀ = J₀,rad / fr. The code maximizes V[Jsc − J₀(exp(qV/kBT) − 1)] by solving its derivative with bisection. Divide maximum power by total incident power to obtain efficiency.

This limit omits contact and transport losses, parasitic absorption, imperfect collection and explicit defect physics. It supports screening under the stated assumptions. For a unit step absorber at 1.34 eV and 300 K, the [regression test](../tests/atomWorkflow.test.mjs) obtains about 33.68%. No material-specific efficiency is embedded in the application.
