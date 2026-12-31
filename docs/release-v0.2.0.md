[Open PerovPilot](https://tmm-group.github.io/PerovPilot-Web/) · [中文快速入门](https://github.com/TMM-Group/PerovPilot/blob/v0.2.0/docs/quickstart.zh-CN.md)

## What's new

- **DeepSeek and Kimi** can plan a study, delegate to specialist agents, call validated tools and review the evidence. A reviewer can request another calculation. Each report retains the execution trace. Local rules are available without a key.
- **Device simulation** now covers three-layer heterojunctions, interface traps, ion migration, forward/reverse scans, five-parameter diode fitting and local SimSS and ZimT execution. The built-in transient solver uses quasistatic carriers and one mobile ion species.
- **Data and literature** now connect Atlas snapshots and Cambridge J–V scans with ShanHai metadata and full-text search. Train ridge, random forest and gradient boosting on identical folds. Inspect out-of-fold predictions, residuals and interventional SHAP.

## Choose a download

**PerovPilot-v0.2.0.zip** includes the built app and Python service. Extract first. On Windows, run `start-local.cmd` with Python 3.11+. Use the hidden terminal prompt for your own API keys. Configure ShanHai and SIMsalabim separately.

**PerovPilot-v0.2.0.html** is the standalone browser app. It runs without a backend. The public site and standalone HTML do not run local programs or hold model credentials. The automatic GitHub source archives require an npm build.

## Verification and scope

CI builds the upstream SIMsalabim 5.37 binaries and checks both programs. The model checks use simulated provider replies. The web app was tested with a 43,315-row Atlas snapshot and Cambridge J–V data. Same-scan holdouts do not demonstrate generalization to new devices. Code is MIT licensed. External data retain their own licenses, including CC BY-NC 4.0 for the Cambridge scans.

## 中文说明

本版新增 DeepSeek 和 Kimi 多智能体协作、三层异质结与离子迟滞仿真、实验 J–V 拟合和 SIMsalabim 接口。支持 Atlas 快照增量入库、山海正文与 SI 检索、三模型分组验证及 SHAP。网页可直接运行内置计算。完整功能请下载带版本号的 ZIP 包，按中文入门说明在本机启动。
