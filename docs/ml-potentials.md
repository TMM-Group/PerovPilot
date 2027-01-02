# Machine-learned interatomic potentials · 机器学习势

[中文使用与引用](#中文使用与引用) · [Atom](atom.md) · [Local compute](compute.md) · [Third-party notices](../THIRD_PARTY.md)

## Which results are you reporting?

Record the input cell, coordinates, atom order, code and calculator versions, and the exact checkpoint release and SHA-256. Cite the model and its training data separately from the software. If you fine-tuned a model, identify the base model, additional data and training protocol.

| Calculation | What to cite or record |
| --- | --- |
| Browser NEP89 single point | Liang et al., the exact NEP89 weights, NEP, NEP4, NEP–ZBL and the browser implementation below. Report energy in eV and Cartesian forces in eV/Å. |
| Browser fixed-cell relaxation | The same NEP89 sources plus L-BFGS. Include the force tolerance, final maximum force, steps taken and stopping reason. |
| Browser molecular dynamics | The same NEP89 sources plus velocity Verlet and the mass data. Record the initial temperature, initial velocities or seed, timestep, total duration and energy drift. |
| Local NEP single point | ASE, Calorine, the GPUMD method paper requested by Calorine, the NEP version used, and the selected model and training data. |
| Local MACE single point | ASE, MACE, its equivariant design, PyTorch and the actual checkpoint and training data. |

## Browser NEP89

Go to **Atom → VASP & ML potentials → ML potentials → NEP89**. Use a small periodic cell with up to 96 atoms. Load the weights on demand from GPUMD or select the same file locally. The browser checks the file digest and evaluates the structure locally. The ML potential predicts the cell energy and evaluates forces as negative coordinate derivatives. Verify elemental coverage, bonding environments, magnetic state and error against a reference calculation before interpreting a prediction.

- **Model.** T. Liang et al., [Nat. Comput. Sci. 6, 789–801 (2026)](https://doi.org/10.1038/s43588-026-01009-6). The authors' [Zenodo record](https://doi.org/10.5281/zenodo.19536370) for data and examples lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Exact file.** [GPUMD v4.9, nep89_20250409.txt](https://github.com/brucefan1983/GPUMD/blob/v4.9/potentials/nep/nep89_20250409/nep89_20250409.txt), SHA-256 `75168ece02e840e4a32644f982b78d43cba697f5b64b4c8134ab66c7a8c28be1`. PerovPilot reads the unmodified checkpoint separately. The authors' Zenodo examples include GPUMD 5.0. Use the file digest above for reproducibility.
- **Implementation.** PerovPilot adapts the [Phonon Studio NEP4 evaluator](https://github.com/TMM-Group/Phonon-Studio/blob/10f02f4a82be25a4eb0529d225d38f6160c5cf52/src/nep89.js) and adds analytical forces. Credit TMM Group and Phonon Studio contributors under [BSD-3-Clause](../THIRD_PARTY.md#phonon-studio). No GPUMD executable or Python calculator runs in this browser workflow.

### Relaxation and dynamics

**L-BFGS** uses a short history of displacement and gradient changes with a backtracking line search. The lattice is fixed and at most 200 steps are allowed. A step limit or line-search stop does not establish convergence. Check the residual force and confirm important candidates with converged DFT. See D. C. Liu and J. Nocedal, [Math. Program. 45, 503–528 (1989)](https://doi.org/10.1007/BF01589116).

**Velocity Verlet** advances a fixed-cell NVE trajectory by a half velocity update, a position update, a force evaluation and the second half velocity update. Use 2–96 atoms, 1–500 steps and a timestep between 0.1 and 2 fs. The initial velocities (seed 20250409) have their center-of-mass motion removed and are rescaled once. Temperature can fluctuate. Test the time step by checking total energy drift and repeating with a shorter step. Short trajectories cannot establish long-term stability, lifetimes or transport coefficients.

- W. C. Swope et al., [J. Chem. Phys. 76, 637–649 (1982)](https://doi.org/10.1063/1.442716).
- Atomic masses follow the [ASE data convention](https://docs.ase-lib.org/ase/data.html) based on J. Meija et al., [Pure Appl. Chem. 88, 265–291 (2016)](https://doi.org/10.1515/pac-2015-0305). Document any isotope assumptions.

## NEP and local calculators

[Local profiles](compute.md) perform single points on the input structure. The [ASE worker](../perovpilot/mlip_singlepoint.py) requests the raw Cartesian forces without applying constraints. A saved `nep.json` or `mace.json` may include the checkpoint digest. Keep the original input, calculator environment and model source with that file. Verify metadata for results imported from elsewhere.

- **ASE.** A. Hjorth Larsen et al., [J. Phys. Condens. Matter 29, 273002 (2017)](https://doi.org/10.1088/1361-648X/aa680e). [Software license](https://pypi.org/project/ase/) LGPL-2.1-or-later.
- **NEP.** Z. Fan et al., [Phys. Rev. B 104, 104309 (2021)](https://doi.org/10.1103/PhysRevB.104.104309). For NEP4, also cite K. Song et al., [Nat. Commun. 15, 10208 (2024)](https://doi.org/10.1038/s41467-024-54554-x). The NEP89 file also uses ZBL short-range repulsion, see [J. Liu et al., Phys. Rev. B 108, 054312 (2023)](https://doi.org/10.1103/PhysRevB.108.054312). These references describe methods. Cite the weights you actually used.
- **Calorine CPUNEP.** E. Lindgren et al., [JOSS 9, 6264 (2024)](https://doi.org/10.21105/joss.06264) and Z. Fan et al., [J. Chem. Phys. 157, 114801 (2022)](https://doi.org/10.1063/5.0106617), as requested in [Calorine credits](https://calorine.materialsmodeling.org/dev/credits.html). [Software license](https://pypi.org/project/calorine/) MPL-2.0.
- **GPUMD.** For work using GPUMD, cite K. Xu et al., [MGE Advances 3, e70028 (2025)](https://doi.org/10.1002/mgea.70028) and the [relevant methods](https://github.com/brucefan1983/GPUMD#citations). Check the license of your specific release.
- **Silicon test only.** [Si_2022_NEP4_4body.txt](https://github.com/brucefan1983/GPUMD/blob/11ba6fbdb4d71b2cdb351b39972fa057521585b3/potentials/nep/Si_2022_NEP4_4body.txt) is an elemental silicon example from GPUMD v5.9.1, SHA-256 `8f70ac445fe63cef30d1b235d6b0ba3918f05fc8a057aeb6c81fc37ebb19443e`. Use it for the [installation check](compute.md#silicon-nep-check) only. The [upstream table](https://github.com/brucefan1983/GPUMD/blob/11ba6fbdb4d71b2cdb351b39972fa057521585b3/potentials/nep/readme.md) lists separate NEP3 Si files. It does not establish the training data of this NEP4 file.
- **MACE.** I. Batatia et al., [NeurIPS 35 (2022)](https://proceedings.neurips.cc/paper_files/paper/2022/hash/4a36c3c51af11ed9f34615b81edb5bbc-Abstract-Conference.html) and [Nat. Mach. Intell. 7, 56–67 (2025)](https://doi.org/10.1038/s42256-024-00956-x). [MACE code](https://github.com/ACEsuit/mace#license) uses MIT. The [model catalog](https://github.com/ACEsuit/mace-foundations) lists checkpoint-specific terms.
- **PyTorch.** A. Paszke et al., [NeurIPS 32 (2019)](https://proceedings.neurips.cc/paper_files/paper/2019/hash/bdbca288fee7f92f2bfa9f7012727740-Abstract.html). Keep the package's [license notices](https://github.com/pytorch/pytorch/blob/main/LICENSE) when applicable.

## 中文使用与引用

在“晶体计算 → VASP 与机器学习势 → 机器学习势”中选择 NEP89。首次使用时按需下载权重，或选取同一份本地文件。程序核对 SHA-256，结构与力的计算在浏览器中完成。NEP89 的元素覆盖范围不能保证它对特定钙钛矿相、缺陷和磁态都准确。请先用代表性构型做 DFT 验证。

- **浏览器单点计算**。引用 [Liang 等的 NEP89 论文](https://doi.org/10.1038/s43588-026-01009-6)、[作者数据和算例](https://doi.org/10.5281/zenodo.19536370)、NEP、NEP4 和 NEP–ZBL 方法及 Phonon Studio 实现，注明实际使用的 GPUMD v4.9 权重版本 20250409。上文列出了精确文件与摘要值。
- **固定晶胞优化**。另引 [L-BFGS](https://doi.org/10.1007/BF01589116)，记录最大原子力、收敛阈值、步数和停止原因。晶胞形状和体积固定，达到步数上限不能视为结构已收敛。
- **短时分子动力学**。另引 [velocity Verlet](https://doi.org/10.1063/1.442716)、ASE 和 [IUPAC 原子质量数据](https://doi.org/10.1515/pac-2015-0305)。支持 2–96 个原子，1–500 步，时间步长 0.1–2 fs。初始随机种子为 20250409。去除质心运动后按初温缩放一次速度，随后采用 NVE 积分。记录初始速度或种子、时间步长和能量漂移。短轨迹不足以判断长期稳定性或提取输运系数。
- **本机任务**。NEP 单点能与力使用 ASE 和 Calorine CPUNEP。MACE 使用 ASE、MACE 和 PyTorch。请按上文引用相应软件和方法，同时标明实际权重、训练集、版本和许可。硅验收算例的专用势仅适用于硅。自选模型需单独核对来源与许可。

## Reproduce the checks · 复现检查

In **Atom → VASP & ML potentials → ML potentials**, choose **NEP89 · In browser**, then **Try distorted CsPbI₃**. The [test cell](../examples/POSCAR-CsPbI3-NEP89) uses a 6.30 Å cubic lattice. At a 0.01 eV/Å force threshold and 100-step limit, the reference run reached 0.00998 eV/Å in 19 steps. The energy changed from −14.775523 eV to −14.894287 eV per cell. This is a numerical check on one model and a fixed cell. A high-symmetry structure can have zero force at an unstable stationary point.

For NVE, the initial velocities use a seeded Gaussian draw (seed 20250409), center-of-mass removal and rescaling to the requested temperature with 3N − 3 degrees of freedom. Temperature then fluctuates. Inspect the maximum absolute total energy drift relative to step zero and repeat with a smaller timestep. The trajectory exports positions in Å and potential energy in eV. The CSV includes kinetic energy, total energy and temperature. CONTCAR contains the final geometry without restart velocities.

To compare the energy and analytic force implementation to an independent calculator, use Node.js 22.12+ and a dedicated Python environment with ASE 3.30.0 and Calorine 4.1. Run from the repository root with the original checkpoint saved locally.

```sh
python scripts/check_nep89.py /path/to/nep89_20250409.txt
```

在「晶体计算 → VASP 与机器学习势 → 机器学习势」选择「NEP89 · 浏览器计算」。载入 CsPbI₃ 位移示例，保留 0.01 eV/Å 阈值和 100 步上限。参考结果为 19 步，最大受力 0.00998 eV/Å，每胞能量从 −14.775523 eV 变为 −14.894287 eV。理想对称结构可能在不稳定的驻点处受力为零。分子动力学按固定种子 20250409 生成初速度，去除质心运动后按 3N − 3 个自由度缩放到初温。请检查总能漂移，必要时减小步长。轨迹包含位置与势能，CSV 另含动能、总能和温度，CONTCAR 不含重启速度。

上方脚本使用独立的 CPUNEP 实现复核 Si₂、CsPbI₃、非正交 BaTiO₃、C₂ 和 H₂ 的能量与力。通过这些测试仅说明数值实现一致。具体材料的预测准确性仍需用独立参考数据验证。
