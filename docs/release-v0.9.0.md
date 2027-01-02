## PerovPilot v0.9.0

Run a study without an account, then add your lab’s own data, model and compute resources when needed.

- **Browser team** runs supported plans locally with no model key. Try the four-agent study, inspect the numbered evidence and export a reproducible report.
- **Model team** uses a Python-configured model. Tasks can depend on earlier results, failed prerequisites block dependent work and reviewers can request follow-up calculations.
- **Local compute** adds opt-in VASP, NEP and MACE profiles on a private Linux or WSL2 machine. Review and confirm each calculation. The public site can export input files and visualize imported results. Models, VASP and potentials are supplied by the lab.
- **Temporary mode** hides saved history, disables model calls and Python, and discards temporary studies on reload or exit.

Choose **PerovPilot-v0.9.0.html** for browser-only use or **PerovPilot-v0.9.0.zip** for the prebuilt interface and Python service. The automatically generated source archives need a frontend build.

[English setup](https://github.com/TMM-Group/PerovPilot/blob/v0.9.0/docs/deploy.md) · [中文部署与验收](https://github.com/TMM-Group/PerovPilot/blob/v0.9.0/docs/deploy.zh-CN.md) · [Si NEP example](https://github.com/TMM-Group/PerovPilot/blob/v0.9.0/docs/compute.md#silicon-nep-check)

## 中文说明

可直接打开单文件 HTML，选择「体验四智能体协同」或「浏览器协同」。需要模型规划和本机算力时，下载带版本号的 ZIP，按中英文教程安装。晶体计算新增经用户确认的本地提交和结果回读。临时模式适合课堂与共用电脑。

**Validation scope** The silicon NEP4 CPU example was checked against finite differences. VASP and MACE integration tests use stand-ins. Verify each executable, model, accelerator, input and convergence criterion locally. This runner supports one foreground job per service. Keep port 8765 private.
