## PerovPilot v0.10.0

**Try crystal relaxation in your browser.** Open [PerovPilot](https://tmm-group.github.io/PerovPilot-Web/?v=0.10.0), go to **Atom → VASP & ML potentials → ML potentials**, load the distorted CsPbI₃ example and select **Run NEP89**.

- Run single points, fixed-cell relaxation or short NVE molecular dynamics on periodic structures with up to 96 atoms. Export the final structure, energies, forces and trajectory. The browser fetches the 15.6 MB [NEP89 checkpoint](https://raw.githubusercontent.com/brucefan1983/GPUMD/v4.9/potentials/nep/nep89_20250409/nep89_20250409.txt) on demand or verifies a local copy. Your structure stays on the device. Check predictions against reference calculations before scientific use.
- Switch between **Research Q&A** and **Agent team** above the prompt. Choose **Auto**, **Local library** or your configured chat model beside Send. Auto on the website may use DeepSeek. The team uses local rules or a tool-capable model through the local Python service. Find **Temporary chat** and the GitHub link in the top right.
- The updated [agent diagram](https://github.com/TMM-Group/PerovPilot#how-the-agents-collaborate) distinguishes ML training in Analyst from DFT, MD and interatomic potentials in Atom. See [methods and references](https://github.com/TMM-Group/PerovPilot/blob/v0.10.0/docs/ml-potentials.md) for NEP89, NEP, MACE and numerical checks.

### Downloads

Open **PerovPilot-v0.10.0.html** directly, or extract **PerovPilot-v0.10.0.zip** for the prebuilt interface and optional local Python service. For offline NEP89 calculations, save the checkpoint separately. VASP requires your own local installation and license.

[English setup](https://github.com/TMM-Group/PerovPilot/blob/v0.10.0/docs/deploy.md) · [中文部署教程](https://github.com/TMM-Group/PerovPilot/blob/v0.10.0/docs/deploy.zh-CN.md)

## 中文说明

在「晶体计算 → VASP 与机器学习势 → 机器学习势」中，载入 CsPbI₃ 位移示例后点击「运行 NEP89」，即可体验固定晶胞结构优化。还可计算单点能量与受力、运行短程 NVE 分子动力学并导出轨迹。支持最多 96 个原子的周期结构。首次运行按需下载并校验 15.6 MB 权重，也可手动载入。结构保留在本机，重要结论请用参考计算复核。

「科研问答」和「智能体协同」可在输入框上方切换。网页版问答默认 Auto，复杂问题可能发送给 DeepSeek。可在发送键旁选择本地知识库或自己的模型。协同模式默认使用本地规则，也可通过本地 Python 服务调用具备工具调用能力的模型。右上角可打开临时会话和 GitHub 仓库。

下载单文件 HTML 即可免安装使用。课题组本地部署请选择带版本号的 **PerovPilot-v0.10.0.zip**。离线运行 NEP89 需另存权重。VASP 计算需要自行安装和授权。
