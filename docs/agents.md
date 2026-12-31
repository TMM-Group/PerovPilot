# Pilot with DeepSeek or Kimi

[中文使用说明](#中文使用说明)

The browser starts in **Local rules** mode on every load. The downloadable package and the local Python service add model orchestration. GitHub Pages has no secret store or Python runtime. Use the local workspace for model calls.

## Connect a provider

1. Extract the release ZIP. For a source checkout, build with `npm ci` and `npm run build`. Install the Python dependencies as described in the [server guide](server.md).
2. Run `start-local.cmd` on Windows or `python -m perovpilot.start` inside the prepared Python environment. Choose DeepSeek, Kimi or both. Enter your own API key at the hidden terminal prompt. You can also use environment variables and `python -m perovpilot.server`.
3. Open [the local workspace](http://127.0.0.1:8765/) and select a provider in **Settings**. The provider list reports configuration only. It does not check API credits or connectivity. Restart after environment changes.
4. In **Pilot**, try `Compare 300, 500 and 700 nm. Check if a 24% target is reached. Search the local papers for simulation.` Expand the evidence for each call. Export the Markdown report.

| Choice | Server environment | Default model | Override | Chat Completions base |
| --- | --- | --- | --- | --- |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash` | `DEEPSEEK_MODEL` | `https://api.deepseek.com` |
| Kimi | `MOONSHOT_API_KEY` or `KIMI_API_KEY` | `kimi-k3.2-flash` | `KIMI_MODEL` | `https://api.moonshot.cn/v1` |
| Custom | `PEROVPILOT_BASE_URL`, `PEROVPILOT_MODEL`, optional `PEROVPILOT_API_KEY` | none | required | Trusted HTTPS server or a loopback HTTP server |

Use a Kimi key for the Chinese endpoint. Overrides must support native function calling, required tool selection and the chosen vendor's request parameters. The custom provider uses the OpenAI-compatible Chat Completions format. The legacy `/api/plan` endpoint remains available for custom single-plan clients. The new interface calls `/api/agent`.

See the official [DeepSeek model list](https://api-docs.deepseek.com/quick_start/pricing/), [DeepSeek tool selection](https://api-docs.deepseek.com/api/create-chat-completion/) and [Kimi K3.2 Flash guide](https://platform.kimi.com/docs/guide/kimi-k3-2-flash-quickstart). The DeepSeek request disables thinking for required function calls. The Kimi preset uses low reasoning effort. Each role starts a fresh request. The proxy reads only a single validated function call from the reply.

## What the team does

A study uses **one selected model across distinct roles**. Each role has a separate instruction, visible evidence and a restricted list of tools. The planner chooses tasks and order. A new specialist call selects tool arguments after seeing completed operations. The browser executes fixed functions. A reviewer sees the resulting evidence and can request concrete follow-up tasks.

| Role | Allowed operation | Data and scope |
| --- | --- | --- |
| Planner | `plan_study` | Up to four ordered tasks |
| Scholar | `search_papers`, `search_atlas` | Indexed papers and optionally the first ShanHai results page, or a synchronized Atlas dataset |
| Device | `simulate`, `sweep`, `stack` | 1D absorber, thickness series or a multilayer device including optional directional scans |
| Analyst | `analyze_jv`, `train_csv`, `train_atlas` | Imported single scan and optional diode fit, or regression comparison and SHAP |
| Atom | `inspect_structure` | Imported POSCAR formula, lengths, angles and volume |
| Reviewer | `review_study` | Accept, request up to three further tasks or identify insufficient evidence |

Each study allows one planner call, at most seven specialist calls and at most three reviewer calls. This is **up to 11 billable requests**. Upstream requests time out after 60 seconds. Cancellation stops further assignments. Work already received by a provider can still incur a charge. Identical calls are blocked within the study. Model transport failures trigger no automatic retry or change of provider.

For a numerical result, check the **evidence number** beside the displayed method. Earlier comparisons remain in the activity log and exported report. An accepted review must cite successful observations. The runner checks photovoltaic power identities, numerical balance and unresolved tool errors independently. Training checks finite validation scores and SHAP additivity. **Agent reviewed** records those checks and the model's judgement. It cannot certify a paper's conclusions, establish a causal effect, identify a global optimum or replace experimental validation. The role instructions and model outputs may change between runs.

### Inputs and data boundaries

- The selected provider sees the research question, current single-absorber values, data availability, up to 32 training column names, the delegated task and prior tool summaries. Only use a provider approved for these inputs. The browser retains study history locally when possible. Review exports before sharing.
- Tool summaries can include simulated or measured metrics, fit parameters, structure descriptors, validation scores, feature rankings, device examples and publication metadata. The runner excludes raw uploads, PDF pages, paper abstracts, J–V point arrays, individual training rows, SHAP samples and API keys from model requests. Inputs pasted directly into the prompt are sent as written.
- Scholar searches records already imported into PerovPilot. Access to the connected ShanHai index additionally requires the session checkbox in Settings. At most five matched titles, years and DOIs per query enter model context. The model gets no arbitrary MCP access. Atlas search and training use the synchronized cache. Run the Atlas sync in Analyst first.
- The model cannot choose endpoints, run commands, write files, submit DFT jobs or invoke external binaries. Use Device for explicit SimSS or ZimT runs. Imported J–V scans default to 100 mW/cm² unless adjusted in Analyst. Fits use the current Device temperature. Stack simulations use stack defaults for extra layer settings unless the tool specifies overrides. Check the recorded parameters.
- A missing file, empty search, unsuccessful solve or rejected review can leave a partial study. Resolve the reported issue and start a new run. Keep API credentials in the runtime environment. Never bundle them with the static site, source or a report.

## 中文使用说明

1. 下载并解压发布包。Windows 用户运行 `start-local.cmd`，选择 1 开启 DeepSeek、2 开启 Kimi、3 配置两者。按照终端提示输入对应 API 密钥。已配置 Python 环境时也可以运行 `python -m perovpilot.start`。
2. 打开 [本地工作台](http://127.0.0.1:8765/)，在“设置”中选择本次使用的模型。Kimi 默认连接国内平台。网页刷新后恢复本地规则。GitHub Pages 可离线执行浏览器内置工具，模型调用需使用本地服务。
3. 试用任务可以输入“查找本地文献中包含 simulation 的论文，并比较 300、500、700 nm 吸收层的效率，判断是否达到 24%”。也可以上传单条 J–V 曲线并要求拟合，或先在 Analyst 同步 Atlas，再让 Pilot 比较回归模型并分析 SHAP。
4. 查看每项操作的输入、数值和证据编号。如果复核智能体发现证据不充分，可要求调整参数后重试。一次研究最多发起 11 次模型请求，可能产生 API 费用。导出的报告包含工具记录与复核状态。

同一次任务中的规划、专业工具选择和独立复核均由所选模型分角色完成。模型会收到问题、器件参数、训练表列名及工具结果摘要。启用山海索引需在设置中单独勾选，每次查询最多发送五条题名、年份及 DOI。请先确认这些信息可以发送给服务商。原始文件、全文、逐点曲线和逐行训练数据保留在本地。复核结论仍需研究者检查，尤其要核对模型假设、实验条件与数据来源。
