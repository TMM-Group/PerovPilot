# Local jobs in Atom

[中文操作](#中文操作) · [Install the platform](deploy.md) · [Verify a calculation with Si](#silicon-nep-check) · [ML potential citations](ml-potentials.md)

Atom can run one foreground job on a **private Linux or WSL2 machine**. A research group can distribute the same PerovPilot source to its members. Each researcher should run a separate service in a trusted environment. The public site can prepare input files, plot imported results and run [NEP89](ml-potentials.md#browser-nep89) single points, fixed-cell relaxations and short NVE trajectories directly in the browser. Only the local Python app at [127.0.0.1:8765](http://127.0.0.1:8765/) can submit jobs. You do not need a model API key.

| Local profile | Uses | Results |
| --- | --- | --- |
| VASP CPU or GPU | Your executable and licensed PBE potentials, generated input files | Selected VASP outputs for the existing structure and spectrum viewers |
| NEP CPU | ASE + Calorine CPUNEP and your compatible potential | Single-point total energy and raw Cartesian forces |
| MACE CPU or GPU | ASE + MACE and a compatible trusted local checkpoint | Single-point total energy and raw Cartesian forces |

Compute is off by default. A job starts when you select a local profile, review the inputs and **confirm**. No chat message can provide a command, submit a job or attach a file path. There is no Slurm queue, detached submission, training or molecular dynamics in this runner.

For the local profiles below, cite [ASE](https://doi.org/10.1088/1361-648X/aa680e) plus [Calorine](https://doi.org/10.21105/joss.06264) and [Fan et al.](https://doi.org/10.1063/5.0106617) for CPUNEP, or [MACE](https://proceedings.neurips.cc/paper_files/paper/2022/hash/4a36c3c51af11ed9f34615b81edb5bbc-Abstract-Conference.html) and its [equivariant design](https://doi.org/10.1038/s42256-024-00956-x) for MACECalculator. Report the exact checkpoint and its training data. The [citation guide](ml-potentials.md#nep-and-local-calculators) distinguishes the method from the model weights.

## Silicon NEP check

This example tests the path from POSCAR to a calculated force. The force on a displaced Si atom is also checked by differentiating the total energy numerically. All commands below run in Bash, from an installed PerovPilot project root with its service environment active. Use a fresh directory for this first example. If you already have a configuration, add a new profile to it and retain the other entries.

1. Create a private job directory outside the project and a separate calculator environment using Python 3.11 or 3.12. Install a C++17 compiler and your Python development headers if Calorine builds from source. The example was tested with Python 3.12, ASE 3.30.0 and Calorine 4.1.

```bash
umask 077
export LAB="$HOME/.perovpilot-si"
mkdir -p "$LAB/runs"
chmod 700 "$LAB" "$LAB/runs"
python -m venv "$LAB/nep-env"
"$LAB/nep-env/bin/python" -m pip install "ase==3.30.0" "calorine==4.1"
```

2. Obtain the [GPUMD v5.9.1 silicon NEP4 example](https://github.com/brucefan1983/GPUMD/blob/11ba6fbdb4d71b2cdb351b39972fa057521585b3/potentials/nep/Si_2022_NEP4_4body.txt) from the original project. Check its terms and use this revision. The current development branch may use a different model-file format. PerovPilot does not distribute the weights.

```bash
export PEROVPILOT_TEST_PYTHON="$LAB/nep-env/bin/python"
export PEROVPILOT_TEST_SI_NEP="$LAB/Si_2022_NEP4_4body.txt"
curl -fL https://raw.githubusercontent.com/brucefan1983/GPUMD/11ba6fbdb4d71b2cdb351b39972fa057521585b3/potentials/nep/Si_2022_NEP4_4body.txt -o "$PEROVPILOT_TEST_SI_NEP"
python -m unittest discover -s tests -p test_jobs_nep.py -v
```

The test verifies the published file's SHA-256 before running three CPU single points in a temporary directory. It uses [POSCAR-Si-NEP](../examples/POSCAR-Si-NEP), a two-atom diamond Si cell with the first atom displaced by 0.01086 Å along Cartesian x. It compares the raw x force with `[E(x−h) − E(x+h)] / (2h)` for `h = 0.0001 Å`. The reference total energy is **−9.2505313183 eV** and the first force is **−0.1325460251 eV/Å**. The numerical derivative gives −0.1325460254 eV/Å. This checks the calculation and units on one structure. The runner checks the NEP element list before launch. It cannot verify the training domain. Use a model trained and validated for your own compositions and configurations before drawing scientific conclusions. **This Si model cannot be used for a perovskite.**

3. After the test passes, write the profile once. Opening the file with mode `x` protects an existing configuration from replacement.

```bash
export PEROVPILOT_COMPUTE="$LAB/compute.json"
python - <<'PY'
import json, os
from pathlib import Path
profile = {
    "id": "nep-si", "label": "Si NEP4", "engine": "nep", "device": "cpu",
    "threads": 1, "timeout_s": 120, "python": os.environ["PEROVPILOT_TEST_PYTHON"],
    "model": os.environ["PEROVPILOT_TEST_SI_NEP"]
}
with open(os.environ["PEROVPILOT_COMPUTE"], "x") as stream:
    json.dump({"directory": str(Path(os.environ["LAB"]) / "runs"), "profiles": [profile]},
              stream, indent=2)
PY
chmod 600 "$PEROVPILOT_COMPUTE"
python -m perovpilot.server
```

4. Open the local app. In **Atom → Crystal structure** load `examples/POSCAR-Si-NEP`. Choose **VASP & ML potentials → ML potentials → NEP / MACE · Local Python → Si NEP4 → Review & submit**. Confirm once. When finished, open `nep.json` with **Visualize**. Verify the energy, forces and model digest. To start again later, activate your PerovPilot environment, export `PEROVPILOT_COMPUTE="$HOME/.perovpilot-si/compute.json"` and run the last server command.

## Configure a lab machine

The service reads one JSON file at startup. Set `PEROVPILOT_COMPUTE` to its absolute path. The top-level keys are `directory` (absolute path of an existing private directory owned by you, mode 700) and `profiles` (an array of one or more objects). Set mode 600 on the file and keep its parent directory private. On WSL use your Linux home directory. Configure only software and files you trust. A profile runs with your operating system permissions. Keep executables, models, potentials and this configuration outside public web content and version control.

Add individual objects from the examples below **inside** the `profiles` array. Use exact absolute paths. Give each profile a unique ID and a safe display label. Leave out unavailable profiles. If any profile fails validation, all local submissions are disabled. Restart the service and reload the page after changes. Open [health](http://127.0.0.1:8765/api/health) and check `compute.profiles` and `compute.error`. A visible profile confirms configuration, not that a solver, license, checkpoint or driver has been tested.

### VASP

Use the same installation that already runs from a terminal. For the bundled CsPbI₃ example, replace every path below with one you have verified. The launcher reads your chosen files in [POSCAR species order](https://vasp.at/wiki/POTCAR). Use one unchanged single-element POTCAR per symbol. The service checks for a single matching VRHFIN header and a final newline. Check the PAW variants, exchange-correlation functional, ENMAX and convergence yourself.

```json
{
  "id": "vasp-cpu", "label": "PBE · 4 ranks", "engine": "vasp", "device": "cpu",
  "threads": 1, "timeout_s": 7200,
  "command": ["/usr/bin/mpirun", "-np", "4", "/opt/vasp/bin/vasp_std"],
  "potcars": {
    "Cs": "/srv/vasp/potpaw_PBE/Cs_sv/POTCAR",
    "Pb": "/srv/vasp/potpaw_PBE/Pb_d/POTCAR",
    "I": "/srv/vasp/potpaw_PBE/I/POTCAR"
  }
}
```

Select **VASP → Generate VASP inputs**. Inspect the generated inputs before **Review & submit**. Line-mode bands require a matching CHGCAR from an earlier calculation, so use the manual ZIP workflow for bands. For SOC, make a separate profile with `"soc": true` and a matching `vasp_ncl` executable. For GPU execution, set `"device": "gpu"` and provide your tested GPU-enabled binary and fixed foreground launcher. The label alone cannot enable acceleration. Each command entry is a literal argument. Shell interpolation, redirections, job scripts from the browser and interactive prompts are unsupported.

The browser can retrieve OUTCAR, vasprun.xml, CONTCAR, DOSCAR, EIGENVAL and OSZICAR when present. Check electronic and ionic convergence, especially after reaching an iteration limit. A successful exit code does not establish convergence.

### MACE

Use a dedicated Python 3.11+ environment with a compatible PyTorch build. For the [ASE calculator interface](https://mace-docs.readthedocs.io/en/latest/guide/ase.html) used here, install `ase` and `mace-torch>=0.3.13,<1` in that environment. Use only a trusted checkpoint compatible with the installed MACE release. Loading a model can execute code. To use CPU, set `"device": "cpu"`. For CUDA, choose a working Torch CUDA build and select visible devices in your terminal before launching the server.

```json
{
  "id": "mace-gpu", "label": "Lab bulk model", "engine": "mace", "device": "gpu",
  "threads": 4, "timeout_s": 600,
  "python": "/home/researcher/mace-env/bin/python",
  "model": "/home/researcher/models/bulk.model"
}
```

Both [Calorine CPUNEP](https://calorine.materialsmodeling.org/dev/reference/calculators.html) and MACE use ASE for a periodic single point at the input geometry. The output records the total energy in eV, **unconstrained** forces in eV/Å in POSCAR atom order, maximum force magnitude, formula, atom count and model SHA-256. Selective dynamics flags do not zero force components. Compare energies using compatible models and reference conventions.

## Operations and limits

- The host runs one foreground job per service process. `threads` sets the OpenMP, OpenBLAS and MKL thread variables. MPI ranks come from the configured launcher. CPU profiles hide CUDA devices. GPU profiles inherit the server's CUDA visibility. Memory and disk quotas must be enforced by the host. Use one server process, on a trusted host, without exposing its port to other users. Loopback access does not authenticate local users.
- The job API requires the same origin on port 8765. An ordinary browser request from GitHub Pages cannot invoke it. POST /api/jobs accepts an enabled profile, an explicit confirmation and up to 1 MiB of generated inputs. GET /api/jobs/{id} reads its status. POST /api/jobs/{id}/cancel stops the process group. GET /api/jobs/{id}/files/{name} downloads an approved result up to 128 MiB. Job IDs are private. There is no job-list endpoint.
- Local inputs support up to 4,096 sites in Direct coordinates. Use the generated VASP settings with a Γ mesh or KSPACING. Mesh limits are 100 along one axis and 100,000 total points. ENCUT is limited to 1–2,000 eV, KSPACING to 0.01–10 Å⁻¹ and NBANDS to 10,000. A profile timeout is 1–604,800 seconds, default 3,600.
- **Stop job**, timeout or normal service shutdown terminates the active process group. Leaving a browser tab does not stop the process. Detached launchers and queueing commands cannot be supervised here. On a system crash, check for remaining processes before restarting.
- The tab tracks its latest submission. Temporary mode disables the connection to the job service. The server tracks up to 32 recent jobs until restart. Each run stays in `directory/<job-id>/` until you remove it yourself. Run logs, POTCAR copies and large outputs stay on disk even after clearing chat data. Inspect `run.log` privately if a job fails. Keep any licensed files in your authorized environment.

## 中文操作

仅体验小体系优化时，可在“机器学习势”内直接用 [NEP89](ml-potentials.md#中文使用与引用)，无需搭建 Python 环境。以下步骤适用于自备程序和权重的本机任务。发表结果时请引用实际使用的计算器、方法、权重版本和训练数据。

[本地部署教程](deploy.zh-CN.md) · [硅单点计算示例与完整命令](#silicon-nep-check)

**本地计算默认关闭。** 在受信任的 Linux 或 WSL2 环境下，每人运行一套本地 Python 服务。网页版可以准备输入、查看结果。提交任务请打开 [本机服务](http://127.0.0.1:8765/)。无需填写大模型密钥。请勿将该端口开放给局域网或公网，同一主机上的其他用户也可能访问本机端口。

1. **验证计算环境。** 在项目根目录激活 PerovPilot 环境，按上文 Silicon NEP check 的前两段命令安装独立的 ASE / Calorine 环境，并从 GPUMD 原始仓库下载指定版本的硅 NEP4 模型。测试先校验模型文件，再实际运行三次 CPU 单点计算。两原子 Si 晶胞总能应约为 −9.2505313183 eV。第一个原子 x 方向受力为 −0.1325460251 eV/Å，与能量中心差分得到的 −0.1325460254 eV/Å 一致。该势仅适用于硅。程序在运行前核对 NEP 模型元素清单，钙钛矿需另选覆盖相应元素及构型的模型。
2. **启用本地任务。** 执行同一节第三段命令，生成配置并启动服务。已有配置请直接在 `profiles` 数组添加条目。配置文件设为 600，任务目录设为 700，均使用绝对路径。若 `compute.error` 为 true，请逐项检查文件权限、路径、可执行权限和唯一 ID。配置生效后重新启动服务并刷新页面。
3. **计算单点能与力。** 进入“晶体计算 → 晶体结构”，导入 `examples/POSCAR-Si-NEP`，再进入“VASP 与机器学习势 → 机器学习势 → NEP / MACE · 本机 Python”，选择 Si NEP4，核对并提交。结束后点击 `nep.json` 旁的“可视化”。切换到本组模型时，NEP 使用 CPU，MACE 可用 CPU 或 CUDA GPU。每个模型都需要兼容的 Python 环境，安装和配置见上方 MACE 示例。仅加载可信模型。输出为整个晶胞的总能和按 POSCAR 顺序排列的原始原子力，未将固定方向上的力清零。
4. **运行 VASP。** 复制上方 VASP 配置对象到 `profiles` 数组。将命令、并行参数和各元素的赝势路径改为课题组已有授权的本机设置。先确认能在终端运行。每个元素指定一个未经拼接的单元素 POTCAR 文件。程序按 POSCAR 的元素顺序读取本地赝势。请核对赝势版本、ENMAX、截断能、k 点和收敛性。选择“VASP → 生成 VASP 输入文件”，检查后点击“核对并提交”。SOC 需单独配置 `vasp_ncl` 及 `"soc": true`。GPU 需指定支持 GPU 的可执行程序。能带路径依赖前一步的 CHGCAR，请下载输入后手动衔接。
5. **检查与清理。** 每个本地服务一次运行一个前台任务，暂不接管集群排队。关闭网页不会停止任务。可在页面停止，或等待超时。进程正常结束后仍需检查收敛性。浏览器可下载的单个结果文件上限为 128 MiB。任务目录内的输入、POTCAR 副本、日志和结果由研究者自行保管和清理。清除聊天记录不会删除这些文件。服务重启后请到任务目录查看旧结果。
