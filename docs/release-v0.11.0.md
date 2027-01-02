## PerovPilot v0.11.0

[Open PerovPilot](https://tmm-group.github.io/PerovPilot-Web/) · [Agent guide](https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/agents.md) · [Local setup](https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/deploy.md)

- Switch between **Research Q&A** and **Agent team** above the logo in a new chat. After the first message, the switch stays above the prompt.
- Add a DeepSeek, Kimi or OpenAI-compatible connection under **Model settings**. It appears in both menus. Choose a model separately in each mode. **Agent team** starts with **Local rules** and can still run without an API key.
- Choose a personal model to plan a study, direct specialist tools and review the evidence in your browser. This requires native tool calling and permission for browser requests. Each study can make up to 11 billable requests. Your key stays in page memory until removed or reloaded. The provider receives the task, device settings and tool summaries. Sharing imported data summaries requires opt-in.
- The machine-learning potential view gives the crystal more vertical space on desktop and mobile.

Open **PerovPilot-v0.11.0.html** directly or extract **PerovPilot-v0.11.0.zip** for the prebuilt app and optional Python service.

## 中文说明

[在线使用](https://tmm-group.github.io/PerovPilot-Web/) · [智能体协同说明](https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/agents.md#中文使用说明) · [本地部署教程](https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/deploy.zh-CN.md)

- 新对话的「科研问答 / 智能体协同」切换按钮移至绿色图标上方。开始对话后，仍可在输入框上方切换。中文界面的 Auto 改为「自动」。
- 在「模型设置」中配置一次个人 API，模型名就会出现在问答的「本地知识库」和协同的「本地规则」下方。两种模式独立选择模型，协同默认使用免费本地规则。
- 选择个人模型后，无需部署 Python 即可在浏览器中完成任务规划、专业工具调用和结果复核。接口需支持原生工具调用并允许浏览器跨域请求。每项研究最多发起 11 次请求，可能产生 API 费用。密钥只保存在当前页面内存，刷新或移除后清除。模型会收到任务、器件参数和工具摘要，发送导入资料摘要需另行勾选授权。
- 加高机器学习势页面的晶体预览区，适配桌面和手机屏幕。

直接打开 **PerovPilot-v0.11.0.html** 即可使用。需要本机 Python 服务时，请下载并解压 **PerovPilot-v0.11.0.zip**。
