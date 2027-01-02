# PerovPilot

**PerovPilot is an open-source multi-agent platform for perovskite solar cell research.** Try a complete study in your browser, then run the same interface on a lab computer with your own data, models and compute resources. No PerovPilot account, subscription or model key is required for the built-in workflows.

[Open PerovPilot](https://tmm-group.github.io/PerovPilot-Web/) · [Download the offline HTML or local deployment package (ZIP)](https://github.com/TMM-Group/PerovPilot/releases/latest) · [English deployment guide](docs/deploy.md) · [中文部署教程](docs/deploy.zh-CN.md) · [MIT license](LICENSE)

**轻量体验，按需部署。** 直接打开网页或下载单文件 HTML，点击「体验四智能体协同」即可开始。课题组可用自己的数据、模型与计算资源在本机复现实验。[免安装 HTML](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.html) · [本地部署包（ZIP）](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.zip) · [中文快速入门](docs/quickstart.zh-CN.md) · [本地运行步骤](#中文部署速览) · [硅 NEP 验证算例](docs/compute.md#silicon-nep-check)

## How the agents collaborate

[![Pilot coordinates Scholar, Analyst, Atom and Device. Analyst fits curves and trains ML models. Atom supports crystal structures, DFT, MD and ML potentials. A reviewer checks the evidence.](docs/images/perovpilot-agents.svg)](docs/images/perovpilot-agents.svg)

**Try it now.** In a new chat, click **Try the four-agent study**. Atom checks the example CsPbI₃ cell, Scholar searches the local bibliography, Device simulates two thicknesses and Analyst ranks the calculated efficiencies. Expand **Tool evidence** to follow the numbered inputs and results. The crystal and paper records provide context. The device model uses its own electrical parameters.

In a new chat, use the two buttons above the green logo to choose **Research Q&A** or **Agent team**. Choose the knowledge source or model beside Send. The top right of the page has **Temporary chat** and a link to this repository.

| Mode and selection | How work is delegated |
| --- | --- |
| **Research Q&A** | On the website, **Auto** starts locally and can send difficult questions to DeepSeek. Choose **Local library** for built-in tools only, or select your own configured model. |
| **Agent team → Local rules** | Built-in rules split supported studies into ordered tasks. Specialists use local tools. Failed prerequisites block dependent tasks. This works in the standalone HTML without a network connection. |
| **Agent team → Personal model** | In **Model settings**, add a DeepSeek, Kimi or OpenAI-compatible endpoint with native function calling. Select the model under **Local rules**. The browser requests a plan, runs checked tools, then asks the model to review the results. No Python service required. |
| **Agent team → Python model** | The local service keeps credentials on your computer and relays requests to a configured model with the same six roles. A planner selects specialists and dependencies. A reviewer can request additional work, cite successful results or flag missing evidence. A study allows up to seven specialist calls and three review rounds. |

**Using your own API.** Once configured, the model appears below **Local library** in Q&A and below **Local rules** in Agent team. The two selections are independent. A model-led study can make up to 11 requests, billed to the selected account. Browser endpoints must allow cross-origin requests. Temporary chats use local tools only.

**在网页上使用模型协同。** 点击绿色图标上方的「智能体协同」，打开输入框右侧的「本地规则 → 模型设置」，配置支持工具调用的模型。试着输入「对比 300、500、700 nm 吸收层效率并排序」，展开智能体执行记录，查看器件计算结果如何交给数据分析智能体。模型配置在两个菜单里都可见，选择互相独立。刷新后需重新填写个人密钥。

[How orchestration works](docs/agents.md) covers the allowed tools, evidence and limits. Model calls never start external jobs. The researcher confirms each local VASP or machine-learning potential calculation in **Atom**.

## Agents and scientific tools

| Agent | Scientific tools and examples |
| --- | --- |
| [Pilot](docs/agents.md) | Ask follow-up questions, inspect sources, compare Atlas records and export reports. Pin conversations or organize them in project folders. |
| [Scholar](docs/scholar.md) | Search papers and device records. Inspect a device stack, check the source page and [extract J–V, I–V or lifetime curves](docs/curve-digitization.md) from a PDF. |
| [Analyst](docs/data.md) | Analyze J–V, EQE and stability measurements. Train and compare ML regression models with validation grouped by DOI and inspect SHAP contributions. |
| [Atom](docs/atom.md) | Import a structure or [search a database](docs/structure-sources.md). Adjust bonds and coordination, export figures, prepare VASP inputs, plot results and estimate SLME. Use [NEP89](docs/ml-potentials.md) in your browser for relaxation, forces and short molecular dynamics (MD) runs. With [local compute profiles](docs/compute.md), submit VASP density functional theory (DFT) jobs or evaluate NEP and MACE single points. |
| [Device](docs/drift.md) | Simulate single junctions and tandems, inspect ion migration and hysteresis, vary absorber thickness or fit a measured J–V curve. |

You can use these tools directly. The [agent tool list](docs/agents.md#what-the-team-does) specifies which operations Pilot can delegate. For example, Atom can inspect the geometry of an imported POSCAR. To obtain a band structure, run your electronic structure calculation separately and import the results.

## Try a research workflow

### Relax a distorted CsPbI₃ cell in the browser

1. Open **Atom → VASP & ML potentials → ML potentials**. Choose **NEP89 · In browser** and click **Try distorted CsPbI₃**. The [five-site structure](examples/POSCAR-CsPbI3-NEP89) is a deliberately displaced test cell.
2. Select **Structure relaxation** and click **Run NEP89**. The first run requests the [15.6 MB checkpoint](https://raw.githubusercontent.com/brucefan1983/GPUMD/v4.9/potentials/nep/nep89_20250409/nep89_20250409.txt). For offline use, save it first and use **Load weights**. The browser verifies the file and computes locally without uploading the structure.
3. At 0.01 eV/Å the reference run reaches the force criterion in 19 steps, from 0.88794 to 0.00998 eV/Å. Inspect the energy and maximum force, export CONTCAR, or load the final geometry for further work. The lattice stays fixed. Check promising structures with DFT.
4. For a short trajectory, choose **Molecular dynamics · NVE**. Check the total energy drift and export extended XYZ. A short run cannot establish thermal stability. See [scope, validation and citations](docs/ml-potentials.md).

### Trace a result from a paper to a device model

1. In **Scholar**, import a paper, choose a J–V curve and verify the axes, sample and incident power against the source page.
2. Transfer the curve to **Analyst**. Inspect the extracted performance metrics and send the scan to **Device** for a diode fit.
3. Compare the measured curve and the fit. Inspect the residuals. Holding out points from one scan tests interpolation. Use independent devices or conditions to assess generalization.

### Compare device architectures in Atlas

Ask Pilot **“Compare the median PCE of p-i-n and n-i-p in Atlas”**, then **“Only 2020”**. Pilot carries the filters into the next question. Check sample counts, measurement conditions and DOI links before interpreting the difference. In **Analyst**, you can train three models on the selected records and compare their out-of-fold scores.

### Explore a crystal and its optical limit

Load LaMoN₃ (`agm003104742`) in **Atom**. In **Boundary**, select Mo as the center and N as the neighbor. Set the maximum distance to 2.40 Å to display two complete MoN₆ octahedra. Changing the bond range updates the drawing and leaves the POSCAR unchanged.

For a material with optical data, import the absorption spectrum in **Visualization** and open **SLME prediction**. Check the fundamental and direct allowed gaps before comparing thicknesses. If preparing a VASP calculation, supply your own licensed POTCAR files and check convergence.

### Test the effect of ion motion

In **Device → Ion migration & hysteresis**, set the cation density to 5 × 10¹⁶ cm⁻³ and scan rate to 0.01 V/s. Compare the two J–V branches and the ion profile at the turning point. Repeat at zero cation density with the other settings fixed.

## Models and data sharing

- **Browser only** runs local calculations, plots and retrieval. Select **Local library** beside Send to disable automatic online Q&A. Dataset synchronization and external literature searches still need a connection.
- **Hosted Pilot** uses a separate DeepSeek service for harder questions. The shared allowance is 10 model requests per browser per day within a site budget of 100. Open **Sources** to inspect the evidence and **Online sources** for web references.
- **Personal keys** let the browser contact DeepSeek, Kimi or a compatible Chat Completions endpoint directly. Keys remain in tab memory until removal or reload. These calls use your own balance. Never paste keys into a chat.
- **Python model routing** uses the provider configured in the Python service. The selected model can receive the question, task context and evidence. Review [sharing controls and request limits](docs/agents.md#inputs-and-data-boundaries) before using unpublished material.

## Run locally

[Step-by-step installation in English](docs/deploy.md) · [中文逐步部署与验收](docs/deploy.zh-CN.md) · [Configure local jobs](docs/compute.md)

| Start with | Install | What you can do |
| --- | --- | --- |
| [Standalone HTML](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.html) | A current desktop browser | Run the rule-based team, import files, analyze curves, train built-in models, visualize structures, prepare inputs and export reports. |
| [Local deployment package (ZIP)](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.zip) | Python 3.11+ for the optional service | Add the SciPy solver, PDF text extraction, a configurable model team and optional lab tools. |
| [Source](docs/deploy.md#build-from-source) | Node.js 22.12+ or 24 and npm | Build the same frontend and customize the tools for your lab. |

1. Extract **PerovPilot-v0.11.0.zip**. The named ZIP contains the built interface. GitHub's automatic source archive needs a frontend build.
2. Run `start-local.cmd` on Windows or `sh start-local.sh` on macOS and Linux. The launcher creates a virtual environment. The first run downloads dependencies. Press Enter to skip API keys.
3. Open [the local app](http://127.0.0.1:8765/). Check [service health](http://127.0.0.1:8765/api/health) and select **Agent team → Local rules**. Enter `Find papers on “simulation” and rank PCE at 300, 500 and 700 nm.` With the initial example inputs the highest of the three is about 25.447% at 700 nm. This checks one model on a finite grid. Experimental validation and a wider sweep are separate steps.
4. For model planning, [configure a provider](docs/deploy.md#configure-model-planning) and select it from the model menu in **Agent team**. For direct local jobs on a private Linux or WSL2 machine, [verify the silicon NEP example](docs/compute.md#silicon-nep-check) before adapting profiles to your materials. Stop the local service with Ctrl+C after jobs finish.

### 中文部署速览

1. 仅体验或离线分析可直接打开 HTML。需要扩展功能时，从[发布页](https://github.com/TMM-Group/PerovPilot/releases/latest)下载并解压带版本号的 PerovPilot ZIP。
2. 安装 Python 3.11 或更高版本。Windows 双击 `start-local.cmd`，macOS 和 Linux 在解压目录运行 `sh start-local.sh`。首次联网安装依赖。直接回车可跳过密钥配置。
3. 打开 [127.0.0.1:8765](http://127.0.0.1:8765/)，选择「智能体协同 → 本地规则」，输入「查找“simulation”文献，比较 300、500、700 nm 吸收层的 PCE 并排序」。查看仿真依据及排序并导出报告。
4. 需要模型规划时可直接在网页配置个人接口，或选择本机 Python 服务提供的模型。需要本机算力时按[计算配置](docs/compute.md#中文操作)设置，在「晶体计算 → VASP 与机器学习势」核对后提交。每位研究者使用独立可信环境，本机接口没有多用户身份认证。

### Chat privacy

There is no public conversation feed or account sync. Stored history belongs to the browser profile and site origin. People using that profile can reopen it. **Temporary chat** hides saved history and discards new chats and results on reload or exit. It disables Pilot model calls and the Python connection. Explicit dataset access may still use the network. [Data boundaries and shared computers](docs/deploy.md#privacy-and-shared-computers).

## Build and verify

Use Node.js 22.12+ or 24 with npm. For the backend and browser checks, activate a Python 3.11+ virtual environment and install the requirements.

```sh
npm ci
npm test
npm run build
npm run pages
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m pip install playwright
python -m playwright install chromium
python scripts/check_browser.py
```

The browser check runs the production bundle and local API with simulated provider replies, including a second round of tool calls. Native SimSS and ZimT tests run when `PEROVPILOT_SIMSALABIM` points to a build. CI compiles a pinned upstream revision for these checks. Run `python scripts/package_release.py` from a clean, built Git checkout to package the app. [Local API details](docs/server.md) cover ports, payloads and limits.

## Research scope and data

- The built-in multilayer simulation uses generic material parameters, quasistatic electronic transport and one mobile ionic species. Its hysteresis index depends on the chosen protocol. Fit parameters can be non-unique. A simulated PCE is conditional on the model and inputs.
- Atlas updates compare the manifest with a verified local snapshot. A changed snapshot requires downloading the complete Parquet file. Only changed, added or deleted rows are applied to the browser database. A DOI identifies a publication and can refer to multiple samples.
- Validation holds out groups where specified. SHAP explains a refitted model relative to an empirical background. It does not establish the physical mechanism. The synthetic examples in `examples/` are provided for testing.
- The browser keeps up to 100 turns per conversation, plots for up to twelve ordinary studies plus pinned and filed studies, imported references and an Atlas cache when space allows. Export important data before clearing storage. Use a trusted local installation for confidential research. Never commit credentials, unpublished files or POTCARs.

## Platform acknowledgement and contact

If PerovPilot contributed to your research, the following wording can be adapted to your publication.

> We acknowledge the use of PerovPilot (v0.11.0), an open-source multi-agent platform for perovskite solar cell research developed by TMM Group (https://tmm-group.github.io/PerovPilot-Web/).

[Contact the team](mailto:gtang@bit.edu.cn) · [TMM Group homepage](https://tmm-group.github.io/)

## Acknowledgements and license

For ML potentials, cite the actual weights, the architecture and the calculator used. We thank the [NEP89 authors](https://doi.org/10.1038/s43588-026-01009-6), [GPUMD](https://github.com/brucefan1983/GPUMD), [Phonon Studio](https://github.com/TMM-Group/Phonon-Studio), [ASE](https://doi.org/10.1088/1361-648X/aa680e), [Calorine](https://doi.org/10.21105/joss.06264), [MACE](https://doi.org/10.1038/s42256-024-00956-x) and PyTorch contributors. Use the [task-specific citation guide](docs/ml-potentials.md) for NEP, MACE, relaxation and molecular dynamics. External model weights have their own terms.

Thanks to the teams behind [Perovskite Atlas](https://github.com/TMM-Group/Perovskite-Atlas), the [Perovskite Database Project](https://doi.org/10.1038/s41560-021-00941-3), NOMAD, PERLA, the [Cambridge experimental curves](https://doi.org/10.17863/CAM.120938), [ShanHai Library](https://github.com/TMM-Group/ShanHai-Library), [moyo](https://github.com/spglib/moyo) and [SIMsalabim](https://github.com/kostergroup/SIMsalabim). See [data provenance](docs/data.md#acknowledgements) for source-specific terms.

PerovPilot code is distributed under the [MIT license](LICENSE). The license covers this project's code. External datasets, papers, executables and dependencies retain their own terms. Cambridge curves are retrieved on demand under CC BY-NC 4.0. No experimental datasets, PDF files, external simulator binaries or model credentials are bundled. [Front-end dependency notices](THIRD_PARTY.md).
