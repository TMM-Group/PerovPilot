# Atom · structures, DFT, ML potentials, molecular dynamics and SLME

## 中文操作路径

1. **晶体结构**支持本地拖放，也可在结构库切换 Alexandria、Materials Project、WMD 杂化卤化物、三类钙钛矿候选和 JARVIS 二维材料。可选默认、VESTA、Jmol、Alloy、CPK / RasMol、MOLCAS GV 和 Okabe–Ito 配色。检索 MAPbI₃ 可填 CH3NH3PbI3，检索 FAPbI₃ 可填 CH5N2PbI3。检查化学式、晶格与空间群。选择球棍、球体、线框或配位八面体视图，可沿晶轴观察、调整颜色、测距和测角。重复晶胞仅改变显示。导出图片可选 SVG、PNG、JPEG 或 WebP，位图最长边可达 4800 像素。
2. **VASP 与机器学习势**提供 VASP 文件生成与原子模拟。VASP 提供 15 种起始设置。选择计算类型后生成文件，按文件名切换预览，可复制、单独下载或下载 ZIP。普通网格可选择 KPOINTS 或 KSPACING。能带使用独立的线模式路径，需先从相同体系的静态自洽计算取得 CHGCAR，并核对晶胞的高对称点。请按界面显示的顺序自行提供授权 POTCAR，检查收敛性后在本地运行。机器学习势可用 [NEP89](ml-potentials.md#中文使用与引用) 直接做单点计算、固定晶胞优化或短时 NVE 分子动力学。也可配置[本机任务](compute.md#中文操作)并确认提交 VASP 作业或 NEP、MACE 单点计算。
3. **结果可视化**从左侧导入，右侧显示对应图谱。初始示意图没有测量意义。可导入 NEP 和 MACE 能量与力的 JSON 结果，以及 VASP、Quantum ESPRESSO 和 Phonopy 的常用输出，或按界面提示提供数据列。可逐次追加同一体系的文件，切换文件和图谱，导出 SVG、PNG 和 CSV。含完整最终结构的 vasprun.xml 可直接打开晶体视图。对电子能带和声子谱，请核对波矢路径与单位。
4. **SLME 预测**左侧可先填 Eg、Eda、厚度和温度，底部可查公式和假设。可沿用已导入的吸收谱，或直接提供含 LOPTICS 介电函数的 vasprun.xml、OUTCAR 或两列吸收谱。检查基本带隙、最低允许直接跃迁能、温度和厚度，并确认光谱与带隙来自同一材料。估算后可下载 J–V 曲线、25–2000 nm 的厚度扫描表和参数。SLME 是理论筛选上限，单一带隙不足以推断实测效率。

请在离开晶体计算前保存所需结果。单个结构文件上限为 10 MB。普通 XYZ 未提供周期晶格时仅用于显示与测量。CIF 需为有序结构，含分数坐标。存在非标准晶轴、原点选择或特殊位点时，请提供显式对称操作，核对展开后的位点数。界面不再提供建模与 POSCAR 文本编辑。

## 键长与边界

“化学键”按元素对设置距离上下限，单位为 Å，包含端点。选“仅此”可以单独显示该元素对。键长范围只决定画出的连线，不能证明形成了化学键。清空某个数值会恢复该项的自动判据。

编辑键长时视图实时更新，当前元素对的连线会高亮，修改球体模型的键长会切换为球棍模型。点击元素对下方的最近距离可设置最近邻上限。面板底部会根据画面中的原子间距提示可改变键数的上限。高亮仅供编辑时定位，导出图片保留原配色。

以 LaMoN₃（agm003104749，Pnma）单胞为例，保持补全边界原子开启、仅在范围内连键，Mo–N 最长键长为 2.02 Å 时有 16 条连线，2.04 Å 时有 24 条，继续增加至 3.20 Å 仍有 24 条。下一个距离约为 4.22938 Å。将上限设为 4.230 Å 会增加 8 条连线，仅用于说明距离筛选。

“补全边界原子”包含指定分数坐标范围的终点。例如单胞范围从 0 到 1 时，顶角 (0,0,0) 的位点还会显示在其他七个顶角。相同位点沿用同一编号。原始结构中的位点数、空间群分析和导出的 POSCAR 不变。

“边界设置”可以沿 x、y、z 设定分数坐标范围，允许负值和大于 1 的值。默认仅在范围内连键。“跨晶胞补全配位”以范围内的 A1 为中心，向相邻晶胞搜索满足键长条件的 A2。只补一层，补出的原子不继续向外搜索。该元素对的键长与“化学键”面板同步。示例 LaMoN₃（agm003104742，R3c）选择 Mo → N、0 至 2.40 Å，可显示两个完整的 MoN₆ 八面体。2.10 Å 的上限只保留每个 Mo 的三个近邻。

## Structure sources and geometry

The [structure guide](structure-sources.md) lists the available phases, upstream projects, data licenses, and display palettes. Use the library menu to search halide, oxide or nitride candidates or the JARVIS 2D snapshot locally. An entry is a candidate, not evidence that the phase is stable under experimental conditions. The Jmol and VESTA options are viewer presets. They do not run those programs.

Materials Project accepts a temporary API key and a formula or MP ID. The browser submits the key only for the explicit lookup and clears the field. If the browser blocks the request, use the local query script and import its JSON, or open PerovPilot on localhost port 8765 and opt into the local MP relay. Consult [Materials Project](https://docs.materialsproject.org/downloading-data/using-the-api/querying-data) for access and [terms](https://materialsproject.org/about/terms).


[moyo](https://github.com/spglib/moyo) evaluates symmetry locally on the current cell, up to 512 sites at a position tolerance of 0.0001 Å. The viewer distinguishes a database assignment from symmetry identified for the displayed coordinates.

Alexandria search uses the [Alexandria PBE OPTIMADE API](https://alexandria.icams.rub.de/pbe/v1/structures). Only the reduced chemical formula and fixed query options are sent on search. The request omits credentials. Use element symbols and positive integer counts. Repeated symbols are summed and the formula is reduced in lexicographic order. The app screens the first 12 records for ordered 3D cells, checks the stoichiometry and converts Cartesian sites to a grouped Direct POSCAR. Disordered structures and incomplete records are skipped. A matching composition alone does not establish a perovskite phase or stability.

Eight [reference structures](../src/atomReferences.js) are available offline under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Their Alexandria IDs are retained in the POSCAR title. See [third-party notices](../THIRD_PARTY.md) and [Schmidt et al.](https://doi.org/10.1016/j.mtphys.2024.101560). The initial [CsPbI₃ example](../examples/POSCAR) is an ideal, unrelaxed cubic five-site cell at a chosen 6.30 Å. Select **Load structure** to replace it with a specific database entry.

The [geometry reader](../src/atom.js) accepts VASP 5+ element symbols, positive integer species counts and right-handed cells. It handles single scales, negative target volumes, three Cartesian scales, Direct and Cartesian positions and selective dynamics. Import of a file named CONTCAR strips a complete separate three-component velocity block. Remove other MD restart data before use. Limit inputs to 10 MB and 50,000 sites. The preview draws up to the first 1,200 sites. The POSCAR download retains all sites of a periodic structure.

| Local input | Supported geometry |
| --- | --- |
| CIF | Single data block, fractional sites, full occupancy, cell lengths and angles. Explicit symmetry operations take priority. If only a space group is supplied, the reader uses the indicated or standard setting in moyo. Check the origin, multiplicities and expanded geometry. |
| XYZ and extXYZ | Single frame in Å. A periodic extXYZ needs a Lattice and species or atomic numbers plus positions. A molecule without a 3D periodic lattice is view-only, with no inferred space group or VASP inputs. |
| XSF | Single 3D PRIMVEC and Cartesian PRIMCOORD block with atomic numbers or symbols. |
| Quantum ESPRESSO | pw.x input with ibrav = 0, nat, CELL_PARAMETERS and unconstrained ATOMIC_POSITIONS. Units may be angstrom, bohr or alat with A or celldm(1). Positions also accept crystal. |
| pymatgen JSON | Ordered Structure with lattice.matrix, sites, species and abc coordinates. Use POSCAR to preserve constraints. |

Drag to rotate, scroll or pinch to zoom, and double-click to reset. Click a legend color to change it. Set a view along a, b or c and measure distances or angles between the visible images of atoms. These distances do not apply a minimum-image convention. Display repetitions and boundary copies leave the exported cell unchanged. Choose the current framing or fit to a square when exporting a true vector SVG or a raster image. PNG and WebP can preserve transparency.

## Bond criteria and periodic images

The default nearest-neighbor rule uses 1.16 times the shorter of the endpoints’ nearest distances, capped at 4 Å. A manual maximum replaces this cap. Uniform limits and per-pair limits include both endpoints. The covalent option follows [Phonon Studio](https://github.com/TMM-Group/Phonon-Studio/blob/95a9667b0d9c0c275f404f45784c75c63c87db1e/src/bonds.js) with a default factor of 1.15 times the sum of [Cordero radii](https://doi.org/10.1039/B801115J), using 1.35 Å where a radius is unavailable. The chosen coordination pair also uses the 1.15 factor when the general rule is nearest and no maximum is specified.

The display controls draw on [VESTA §10.1](https://jp-minerals.org/vesta/en/doc/VESTAch10.html) and [§8.1](https://www.jp-minerals.org/vesta/en/doc/VESTAch8.html). The implementation supports rectangular ranges in fractional coordinates and the first two search modes. Cutoff planes and recursive searches for complete molecules are outside its scope. With upper faces enabled, the box includes both endpoints. Without them it includes the lower endpoint only. Positions are identified by original site and integer translation.

For a center A1 in the box and a maximum distance R, each allowed fractional displacement along axis i is bounded by R divided by the spacing of lattice planes normal to the corresponding reciprocal vector. The search enumerates integer translations within those bounds and tests the full Cartesian distance to each A2. This also handles very oblique cells. The vacuum direction of recognized layers stays fixed. Additional A2 sites connect only to in-range A1 centers. They never seed more searches. The search stops with a warning if it exceeds the preview budget.

Octahedra require a suitable six-neighbor shell. They follow the same filtered contacts as the sticks. Coordination mode restricts them to the selected pair. Clicking a nearest distance sets the upper bound rounded up to 0.001 Å and clears an incompatible minimum. Temporary highlights stay off exported figures. Contacts and sphere sizes are illustrative. Use a dedicated analysis to assign chemical bonds. The viewer interactions draw inspiration from [MatterViz](https://matterviz.org/).

## ML potentials and molecular dynamics

In **VASP & ML potentials → ML potentials**, choose [NEP89](ml-potentials.md#browser-nep89) for energy and analytical forces, a fixed-cell L-BFGS relaxation or a short NVE trajectory. This optional browser calculation uses weights from [Liang et al. (2026)](https://doi.org/10.1038/s43588-026-01009-6). Check the step count, final force or energy drift as appropriate. For local NEP and MACE single points with your own model, [configure the Python service](compute.md). Refer to the [citation guide](ml-potentials.md) for model provenance and methods.

## Preparing the local run

The right panel first previews the normalized POSCAR. After **Generate VASP inputs**, select INCAR, POSCAR or the optional Γ-centered KPOINTS to preview, copy or download that file. Previews show the first 400 lines. Copy, download and ZIP preserve the complete text. Formula subscripts are for display and search. VASP files use plain digits. Use a fresh directory for each ZIP. For the mesh, divide the length of each reciprocal lattice vector including 2π by the requested spacing in Å⁻¹ and round up. For the illustrative CsPbI₃ cell, 0.20 produces 5×5×5 and 0.18 produces 6×6×6. Select KSPACING to write KSPACING and KGAMMA in INCAR and omit KPOINTS. An existing KPOINTS in the run directory takes priority.

Supply licensed POTCAR data in the displayed species order. Confirm ENCUT against ENMAX and test convergence, spin, dispersion, symmetry and sampling. Only the SOC preset enables spin–orbit coupling. Assess SOC separately for Pb and other heavy elements. No VASP process runs in the browser.

| Presets | Intended use |
| --- | --- |
| Static SCF, fixed-cell and full relaxation | Retain CHGCAR for subsequent non-self-consistent bands. Use ISIF = 2 for internal coordinates or ISIF = 3 to relax cell shape and volume as well. |
| Bands | ICHARG = 11 with a matching SCF CHGCAR and line-mode KPOINTS. Enter one reciprocal vertex per line, optionally with a label. Use a blank line between disconnected paths. The simple cubic example applies only to that lattice. |
| Total and projected DOS | NEDOS = 2001. The projected preset adds LORBIT = 11. Converge k sampling and smearing. The built-in DOS plot reads the total block. |
| SOC and HSE06 | Separate static drafts. Use vasp_ncl with PAW data and check initial moments for SOC. HSE06 uses a 0.2 Å⁻¹ range-separation parameter and a 25% exact-exchange fraction. |
| Optics | Independent-particle LOPTICS. Check empty bands, broadening, mesh and spectral range. |
| Dielectric tensor and Born charges, Berry-phase polarization | Use an insulator for LEPSILON or LCALCPOL. Track the polarization branch along a continuous insulating path. |
| Γ phonons and displaced-cell forces | IBRION = 8 gives Γ modes. To obtain a dispersion, generate displaced supercells in Phonopy, calculate the forces for each and process them locally. |
| Elastic and piezoelectric response | Use relaxed cells and check convergence with respect to stress and displacement. The piezoelectric preset adds LEPSILON to IBRION = 6 and ISIF = 3. |

[VASP structure optimization and response](https://vasp.at/wiki/IBRION) · [Dielectric response](https://vasp.at/wiki/LEPSILON) · [Bands](https://vasp.at/wiki/ICHARG) · [Hybrid functionals](https://vasp.at/wiki/LHFCALC) · [SOC](https://vasp.at/wiki/LSORBIT)

[VASP geometry](https://vasp.at/wiki/POSCAR) · [KSPACING](https://vasp.at/wiki/KSPACING) · [LOPTICS](https://vasp.at/wiki/LOPTICS) · [DOSCAR](https://vasp.at/wiki/DOSCAR) · [EIGENVAL](https://vasp.at/wiki/EIGENVAL)

## Reading outputs

The [local text readers](../src/atomResults.js) handle uncompressed files. Drop related files together into **Visualization**, or click the drop area to choose them. Limits are 10 files and 160 MB in total, 80 MB per file and 40 MB per EIGENVAL. The reader checks the contents first, then recognizes standard filenames and spectrum extensions. Select a filename and a plot. Imports accumulate until removed or until you leave Atom. Keep related files together and verify that the selected optical and gap data refer to the same material. Files and arrays stay in memory while Atom is open. History stores file names and numerical summaries.

| Input | Analysis and limits |
| --- | --- |
| `nep.json` or `mace.json` | PerovPilot single-point data or final-frame forces and energy. The CSV keeps Cartesian forces in POSCAR order. Verify the checkpoint digest and cite the [model and calculator](ml-potentials.md). |
| EIGENVAL | Electronic bands in file order, including collinear spin channels. The x axis counts k points. Automatic gap analysis is restricted to consistent, spin-degenerate insulating occupations. A uniform mesh is unsuitable for interpreting a dispersion. |
| Quantum ESPRESSO | bands.x .gnu blocks with a common path, dos.x .dos with energy, DOS and integrated DOS. Check energy references before comparison. |
| Phonopy | Uncompressed band.yaml with distances and frequencies in THz. Negative values denote imaginary frequencies. |
| CSV, TSV, TXT, DAT | Select k distance and bands in eV, q distance and frequencies in THz, energy in eV and total DOS, or energy in eV and absorption coefficient in cm⁻¹. Use ascending grids for DOS and absorption. |
| DOSCAR | Total DOS per cell relative to the header Fermi energy. Three-column unpolarized and five-column spin-resolved total blocks are supported. Projected DOS is skipped. |
| OUTCAR | Ionic TOTEN from free-energy blocks, last Fermi energy, NBANDS and first density or unlabelled optical tensor pair. Missing final timing triggers a warning. |
| OSZICAR | Ionic F values from relaxation or static steps. Curves show the change relative to the last value. CSV gives absolute values. |
| vasprun.xml | Standard complete VASP text XML. A finalpos block with atom names opens the final geometry in the structure viewer. Reads ionic free energies and the last calculation's total DOS, eigenvalues and first unlabelled or density-density dielectric array. Checks spin settings and limits XML eigenvalue conversion to one million band entries. Unsupported band or DOS channels produce warnings. |

The sampled fundamental gap is CBM minus VBM. The smallest vertical gap uses a common k point. They are classed as direct when they agree within 10⁻⁶ eV. A sparse mesh can miss extrema. A direct transition can be symmetry forbidden. Validate any transfer of a Kohn–Sham gap to Device experimentally.

## SLME screening

Open **SLME prediction** and select or import a file containing an absorption spectrum. Check the gap assumptions, select **Estimate SLME**, then switch between the ideal J–V plot and thickness dependence. Edit parameters to rerun the estimate. Results and active tabs are retained while switching files in this batch.

The thickness comparison keeps the supplied spectrum, temperature and gap assumptions fixed while sampling 15 thicknesses from 25 to 2,000 nm. Its CSV includes SLME, Jsc, Voc and fill factor. The main estimate always uses the specified thickness.

The implementation follows [Yu and Zunger, Physical Review Letters 108, 068701 (2012)](https://doi.org/10.1103/PhysRevLett.108.068701). Supply a physically consistent absorption spectrum, fundamental gap Eg, lowest direct allowed transition Eda ≥ Eg, thickness in nm and temperature in K. The explicit shortcut assumes that the smallest sampled direct gap is allowed. Verify selection rules, quasiparticle corrections and the alignment of the absorption onset. Changing the gaps does not shift the spectral data.

For VASP optical data the scalar dielectric response is the trace divided by three. The extinction coefficient is the imaginary part of the complex square root of this scalar. The conversion to α uses 4πκ/λ with λ in cm. This isotropic approximation omits anisotropy, excitons and local-field effects in the independent-particle calculation.

The model assumes a perfect rear reflector, no front reflection and complete carrier collection. With L in cm, the absorptance is 1 − exp(−2αL). It is zero below Eda to suppress artificial subgap tails, and zero outside the uploaded range. The spectrum must span Eda. An upper cutoff below 4.43 eV triggers a warning. The code interpolates α linearly in photon energy.

The incident power is the integral of the full 2,002-point [ASTM G173-03 AM1.5G spectrum](../src/am15g.js), approximately 1000.371 W/m². Jsc integrates absorbed photon flux on the original wavelength grid with clipped endpoints. J₀,rad integrates hemispherical blackbody photon emission times absorptance and elementary charge. The radiative fraction is exp[−(Eda − Eg)/(kBT)]. J₀ = J₀,rad / fr. The code maximizes V[Jsc − J₀(exp(qV/kBT) − 1)] by solving its derivative with bisection. Divide maximum power by total incident power to obtain efficiency.

This limit omits contact and transport losses, parasitic absorption, imperfect collection and explicit defect physics. It supports screening under the stated assumptions. For a unit step absorber at 1.34 eV and 300 K, the [regression test](../tests/atomWorkflow.test.mjs) obtains about 33.68%. No material-specific efficiency is embedded in the application.
