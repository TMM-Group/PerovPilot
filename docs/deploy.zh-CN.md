# PerovPilot 课题组本地部署与验收

[English](deploy.md) · [返回首页](../README.md) · [发布包](https://github.com/TMM-Group/PerovPilot/releases/latest) · [计算配置](compute.md#中文操作)

课题组可以自行下载、部署和修改 PerovPilot。内置分析工具和基于本地规则的智能体协同免费使用，不需要 PerovPilot 账号、云服务或模型密钥。外部模型、商业软件和计算资源由各组自行选择和承担费用。

## 1. 选择运行方式

| 场景 | 打开什么 | 能做什么 |
| --- | --- | --- |
| 快速了解 | [在线版](https://tmm-group.github.io/PerovPilot-Web/) | 直接试用四智能体协同、图谱分析、仿真、计算输入与结果绘图。在线自动问答有共享额度。 |
| 课堂、断网环境或保密数据 | [单文件 HTML](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.html) | 下载后用新版桌面浏览器打开。无需安装 Python、Node.js 或大模型。示例研究可断网运行。 |
| 本机科研计算 | [本地部署包（ZIP）](https://github.com/TMM-Group/PerovPilot/releases/download/v0.11.0/PerovPilot-v0.11.0.zip) | 同一套页面，增加 Python 求解器、PDF 文本提取、服务端密钥管理和可选外部计算。 |
| 修改程序、固定版本复现实验 | [源码](https://github.com/TMM-Group/PerovPilot) | 自行构建、测试和打包。 |

建议给每位成员一份相同版本的 ZIP、示例数据和验收步骤。服务面向单人可信环境。每人使用独立电脑或隔离的虚拟机和独立浏览器配置。不要把免登录的 8765 端口暴露到公网、实验室局域网或多人共享的登录节点。回环地址不能区分同一系统中的其他进程或用户。

## 2. 验收浏览器版

1. 切换右上角到中文。点击「新对话 → 体验四智能体协同」。示例读取内置的 CsPbI₃ 结构、查找钙钛矿文献、模拟两个吸收层厚度，并按模拟效率排序。展开「智能体执行记录 → 工具证据」查看每一步的输入和依据。
2. 新开对话，在绿色图标上方选择「智能体协同 → 本地规则」。输入「查找“simulation”文献，比较 300、500、700 nm 吸收层的 PCE 并排序」。无需连接模型。首次验收请用默认器件参数。
3. 程序先检索本地文献并运行器件仿真，再由数据分析模块读取仿真的证据编号进行排序。默认示例约为 21.183%、24.525%、25.447%。700 nm 在所试三点中最高，恰为扫描端点。要找最优值，需要扩大扫描范围并验证物理参数。文献与晶胞信息没有自动替代器件输入。
4. 点击「导出报告」。保存输入、模型、证据和结论。可继续载入 `examples/synthetic-JV.csv`，输入「拟合我的 J–V 曲线，并与当前器件仿真的效率对比」。先检查极性、面积和入射功率。此文件是合成示例。
5. 外部论文搜索、数据库查询和 Atlas 首次同步仍需网络。无网络时优先使用内置示例或自行导入的结构、文献、曲线与训练表。

## 3. 安装本机服务

下载带版本号的 ZIP 并完整解压到个人可写目录，建议安装 Python 3.11 或 3.12。解压目录应含 `dist/index.html`、`requirements.txt`、`perovpilot/`、`examples/` 和启动脚本。GitHub 自动生成的 Source code 不含构建产物，使用源码时先看第 7 节。可下载同版 `SHA256SUMS.txt` 校验文件。

### Windows

在资源管理器中打开解压目录，双击 `start-local.cmd`。首次运行会创建独立虚拟环境并下载 Python 依赖。如需逐步排查，在该目录打开 PowerShell 执行以下命令。使用虚拟环境内的解释器即可，无需修改系统执行策略。

```powershell
py -3 --version
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m perovpilot.start
```

如果没有 `py`，可将前两行的 `py -3` 换成已安装的 `python`。Windows 原生环境可运行本机服务、内置计算和模型协同。提交 VASP 或机器学习势任务请在 Linux 或 WSL2 的 Linux 文件系统内重新安装并配置计算环境。

### Linux 和 macOS

在解压目录打开终端，运行 `sh start-local.sh`。如需指定 Python，可用 `PYTHON=python3.12 sh start-local.sh`。也可手动执行以下命令。

```bash
python3 --version
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m perovpilot.start
```

首次安装需要联网。离线机可先在同操作系统、处理器和 Python 版本的联网机上执行 `python -m pip wheel -r requirements.txt -w wheels`，将 wheel 目录复制到离线机，在虚拟环境执行 `python -m pip install --no-index --find-links wheels -r requirements.txt`，然后直接执行 `python -m perovpilot.server`。

### 确认连接和关闭

1. 启动器提示选择模型时按回车，先跳过密钥。已有环境变量仍有效。打开 [http://127.0.0.1:8765/](http://127.0.0.1:8765/)。请从该地址进入，浏览器直接打开的 HTML 不连接本机计算服务。
2. 查看 [健康检查](http://127.0.0.1:8765/api/health)。应有 `"ok": true` 和相应版本号。未配置模型或计算时，`providers` 和 `compute.profiles` 为空是正常的。
3. 在「设置」确认 Python 已连接，勾选「使用 Python / SciPy 完成一维仿真」。在「器件仿真」运行一维器件进行验证。本地规则始终使用浏览器求解器。
4. 等待计算结束或主动停止作业，再在终端按 Ctrl+C。之后可重新运行同一启动脚本。升级时解压到新目录，模型、势函数、授权和结果目录保存在项目之外。

## 4. 配置模型协同

**直接使用网页版。** 在绿色图标上方选择「智能体协同」，点击发送键旁的「本地规则 → 模型设置」，配置 DeepSeek、Kimi 或兼容接口。两种模式都会自动列出已配置的模型，分别保留当前选择。模型需要支持原生工具调用，服务端需允许浏览器跨域请求。个人密钥保留在标签页内存，刷新后清除。一次模型协同最多发起 11 次请求，按接口计费。已有可用接口时可跳过下方的 Python 模型配置。

**使用 Python 服务管理接口。**

无模型时可以继续使用「智能体协同 → 本地规则」。需要自然语言规划和追加计算时，选择一个支持 Chat Completions 工具调用的模型。以下方法任选一种。

- 启动器选择 1 启用 DeepSeek、2 启用 Kimi、3 同时配置。使用终端的隐藏输入框。启动器仅在当前进程中保存密钥，调用模型时密钥会发送给相应服务商。服务商可能收费。
- 已部署兼容接口的课题组可配置下列变量，替换地址和模型名。接口地址填到 `/v1`，程序会追加 `/chat/completions`。本机可用 HTTP，远端必须使用可信 HTTPS。服务要求鉴权时另设 `PEROVPILOT_API_KEY`。请使用私有环境配置，切勿把密钥写入源码和网页。

```bash
export PEROVPILOT_BASE_URL=http://127.0.0.1:8000/v1
export PEROVPILOT_MODEL=your-tool-capable-model
.venv/bin/python -m perovpilot.server
```

```powershell
$env:PEROVPILOT_BASE_URL = "http://127.0.0.1:8000/v1"
$env:PEROVPILOT_MODEL = "your-tool-capable-model"
.\.venv\Scripts\python.exe -m perovpilot.server
```

在「科研助手」选择「智能体协同」，点击发送键旁的菜单，选择标有 Python 的模型。例如输入「检索 simulation 文献，比较 300、500、700 nm 三种厚度。如果最大效率在边界，增加一个相邻厚度并复核」。检查工具记录，确认请求的补算实际发生。也可从同一菜单选择已配置的个人接口，直接由浏览器发起模型请求。

规划角色按任务依赖安排四个专业角色。每次工具调用产生带编号的结果，失败的前置任务会阻止依赖它的步骤。复核角色只能引用已有的成功结果。每次研究最多 7 次专业工具调用、3 轮复核，由一个配置的模型依次承担相应角色。浏览器规则协同与模型协同的差异详见[机制和限制](agents.md#中文使用说明)。

## 5. 配置 VASP、NEP 和 MACE

**可先在浏览器验收 NEP89。** 无需安装 Python。进入「晶体计算 → 2 · VASP 与机器学习势 → 机器学习势」，在「模型与运行环境」选择「NEP89 · 浏览器计算」。点击「载入 CsPbI₃ 位移示例」，保留结构优化默认值，点击「运行 NEP89」。第 19 步最大受力应降到约 0.00998 eV/Å。查看末态结构或下载 CONTCAR。离线教学时请预先保存[指定权重文件](ml-potentials.md#中文使用与引用)，点击「导入权重」选择原文件。浏览器支持 96 个原子以内的周期结构。

**需要本机外部程序时，使用以下流程。**

- 在线版与单文件版在「晶体计算 → 2 · VASP 与机器学习势」下载 VASP 输入或 POSCAR。按本组的作业系统运行，回到「3 · 结果可视化」导入文件。支持能带、态密度、声子谱、光学吸收等。SLME 有独立入口。
- Linux 或 WSL2 本机版默认关闭外部任务。先按[硅 NEP 验收算例](compute.md#silicon-nep-check)配置独立环境，再按[中文配置说明](compute.md#中文操作)将本组可信的计算配置文件路径设为 `PEROVPILOT_COMPUTE`。重启服务，检查 `compute.error` 和 `compute.profiles`。
- 导入 `examples/POSCAR-Si-NEP`，选择「机器学习势 → NEP / MACE · 本机 Python → Si NEP4 → 核对并提交」，完成后打开 `nep.json`。使用指定模型时，总能约 −9.250531 eV，最大原子受力约 0.13255 eV/Å。该势只适用于硅。研究钙钛矿时请选覆盖目标元素和构型的势，并用独立 DFT 数据验证。
- VASP 使用本组获授权的可执行程序及 POTCAR，需检查势文件、截断能、磁性、SOC、k 点和收敛性。可配置 VASP CPU/GPU、NEP CPU、MACE CPU/GPU。算力来自本机已安装的程序。当前一次运行一个前台作业，Python 的 NEP、MACE 接口计算单点能与力。Slurm 排队、长时间分子动力学和力场训练需在外部完成。
- 另可单独接入 [SIMsalabim](drift.md#local-simsalabim-537) 和[本地全文检索](data.md#local-shanhai-search)。不用这些功能时无需安装。

## 6. 对话、隐私与备份

普通对话保存在当前站点和浏览器配置的 IndexedDB 中，必要时回退至 localStorage。文献摘录、项目和近期结果也使用浏览器存储。不同访客之间不自动同步。共用同一浏览器配置的人可查看记录，同源页面也共享浏览器存储权限。项目文件夹只做整理。请勿把登录节点、共享浏览器或同域的其他应用视作隔离措施。

- 「临时会话」重新加载页面，隐藏普通历史，关闭 Pilot 模型和 Python 连接。本次对话、项目、文献和图表留在内存中，刷新或退出即清空。退出会恢复原有普通历史。在公用电脑上建议直接从独立访客配置进入[临时会话](https://tmm-group.github.io/PerovPilot-Web/?temporary=1)，用完关闭访客窗口。
- 自动问答可能发送问题、最多五轮允许共享的历史和六段依据给 DeepSeek。启用资料共享会扩大可发送的范围。个人 API 和 Python 模型协同都会把任务、器件参数与工具摘要发往所选模型端点。保密数据请使用离线 HTML、禁网环境或经课题组审核的本地模型。
- 普通模式每个对话最多保留最近 100 轮。建议导出报告和原始数据。清除浏览器存储可能导致永久丢失。清除操作不会删除服务器计算目录、用户下载文件或第三方已收到的内容。

## 7. 源码构建和排错

安装 Git、Node.js 22.12+ 或 24 和 npm。在项目根目录执行以下命令，之后按第 3 节安装 Python 环境。若需固定本版，在安装依赖前执行 `git checkout v0.11.0`。

```bash
git clone https://github.com/TMM-Group/PerovPilot.git
cd PerovPilot
npm ci
npm test
npm run build
```

`npm run pages` 生成静态站点 `web-dist/`，`npm run build` 生成本机服务和离线版使用的 `dist/index.html`。自建网站不会继承公共问答网关额度。

| 现象 | 处理 |
| --- | --- |
| 没有 dist/index.html | 改用本地部署包（ZIP），或先完成源码构建。 |
| 连接失败或 403 | 检查终端报错和端口占用，使用精确的本机入口。临时会话不连接 Python。 |
| 找不到 Python 模型 | 确认健康检查含所选模型，并在设置中选择 Python 模型。仅能聊天的接口可能不支持工具调用。 |
| 只能下载输入文件 | 确认是 Linux 本机服务，检查配置路径、个人权限、程序与模型，设置后重启。 |
| 没有原来的记录 | 确认浏览器配置、域名、端口及普通模式一致。localhost 和 127.0.0.1 的浏览器数据分开。 |
