# Pilot with DeepSeek or Kimi

[中文使用说明](#中文使用说明)

## Hosted Pilot

The public GitHub Pages build defaults to **Automatic** (local knowledge, then DeepSeek). There is no account requirement. The downloaded HTML and localhost start with no model selected. When storage is available, each chat retains its last 100 exchanges locally. The twelve most recent ordinary studies share a local history. Pins and project folders protect their study plots from this rolling limit, subject to browser capacity and the limit on conversation length. Existing chat turns are imported into one conversation. **New chat** starts a separate history. **Recent chats** shows the original agent next to a locally derived title. Use the ⋯ menu to pin, unpin or move a chat into a project. The folder button makes a local project. A pinned shortcut can point to a chat inside a folder. Deleting a folder keeps its chats and pins. Search, rename or delete chats here. Deleting a chat leaves imported papers in the library. Clearing all data in Settings also removes studies, the library and Atlas cache.

- The browser identifies structured Atlas questions and carries filters into follow-ups. PCE comparisons normally require AM 1.5, 100 mW/cm² and explicit single-cell status. Ask for indoor light or all illumination to change this. NOMAD and PERLA source requests can include unknown conditions, displayed in the answer. Check filters, missing values and DOI links before drawing conclusions. Counts refer to devices. Multiple devices can share a DOI. The app shows the snapshot date. Use Analyst to refresh it.
- Supported filters include publication year, p-i-n or n-i-p, common material labels, dataset, certified-only status and a numeric threshold. Supported metrics are PCE, Voc, Jsc, FF, reported T80 and optical gap. Unrecognized constraints can be omitted. The displayed filter text defines the actual sample. For arbitrary queries use the source dataset.
- Method notes are indexed at build time from the module guides. At query time, Pilot ranks text with English tokens, Chinese character pairs, inverse document frequency and a title boost. It retrieves relevant paper entries, method passages and study summaries. No weights are trained on the library. Answers use this evidence or local calculations first. The router selects the model automatically for harder questions. Each answer identifies its source.
- The question, up to five approved short exchanges and six short evidence items are sent only when needed. User-provided local evidence and turns marked private are excluded by default. With explicit sharing, excerpts can include paper titles, abstracts, extracted values, filenames and study results. Text pasted in a question can always be sent. Use browser-only mode for confidential work. The app renders text, basic emphasis and tables. Check references independently.
- [Gateway code](../gateway/index.js) runs separately from the static site. It accepts bounded chat requests, selects only DeepSeek Flash and limits generated output to 900 tokens. It keeps daily counters in a D1 table using a day-specific digest of a random browser identifier. No messages or files are written to that table. The upstream provider processes the selected content under its own policy. For fresh or insufficiently covered questions, the app can set the optional boolean `search`. The gateway then enables [DeepSeek’s native web search tool](https://api-docs.deepseek.com/guides/web_tools/) on the same request. The service accepts no user-supplied tools or endpoints. Search context can increase provider token usage.
- The public policy is 100 requests per day globally and 10 per browser with at least 1.5 seconds between calls. A reservation is charged before contacting the model, including failed attempts. The day changes at midnight in Beijing. Clearing browser storage or switching devices changes the visitor identifier. Origin checks and browser IDs cannot authenticate people. The database enforces the global ceiling. Local operations remain available.
- For a separate deployment, bind a database as `DB`, apply [the migration](../gateway/0000_limits.sql) and configure `DEEPSEEK_API_KEY`, `DAILY_CAP` and `VISITOR_CAP` in the server environment. Adjust the fixed allowed origin, frontend URL and hosted route in your fork. Do not put secrets in Vite variables or static files. A separate deployment has its own budget.

## Live research and source labels

- A request for the latest reports, for example **2026年目前为止最新的报道**, takes priority over the prior Atlas date filter. It retains the relevant device architectures and metric. The scientific scope of a follow-up may be added to the model prompt. Empty, missing and unavailable Atlas results are distinguished from a valid measured zero. Explicit Atlas queries remain database-specific. Empty global queries may trigger an online search. A small literature sample cannot establish population medians or a world record.
- **Web search** requires source URLs in provider metadata. Turning on a tool does not prove it ran. The model chooses whether to use it. PerovPilot displays associated links and available dates, stores them with the chat and includes them in the Markdown export. Verify specific claims in the primary paper. The displayed retrieval date is separate from the source date.
- DeepSeek Flash supports the native search route on the public gateway, with personal credentials or with Python. If native web citations are missing on a publication request, Pilot can retrieve a small sample of recent papers directly from Europe PMC. Kimi and models without native DeepSeek search can use these papers as input. **Europe PMC** identifies this narrower search. Only predefined public terms, architectures and a bounded year are sent to the index. Search excludes private turns and uploaded excerpts even if local summary sharing is enabled. Keep private text out of typed prompts.
- Choose **Local only** to disable model calls and this automatic research search. Remote Atlas sync and manually initiated online tools remain separate. When no online source can be verified for a current claim, the app reports the limitation.

## Personal keys for browser chat

In **Settings → Personal API keys**, enter a key and a supported chat model identifier. **Use key** selects it for questions that need a model. Local evidence and calculations still run first. The tab sends the authorization header directly to the selected provider. Your provider account pays for these requests. The public gateway does not receive these credentials. Personal keys are held in memory only. Remove a key with its trash button or reload to clear all connections. Reload also resets local excerpt sharing. Use only trusted pages and browser extensions.

The **Custom API** form uses the OpenAI-compatible Chat Completions format for chat only. Enter the exact model ID and a trusted HTTPS base or full endpoint. A bare host uses `/v1/chat/completions`. An explicit base path is extended with `/chat/completions`. HTTP works on loopback when allowed by the browser. A bearer key is optional for servers that do not require authentication. The form displays the final URL, blocks redirects, and holds the settings in memory. The server must allow browser requests from the application origin. Provider-specific web tools are disabled for this connection.

Local excerpts are disabled by default. Enable them in Settings for this session only if the selected provider may process the summaries. Switching providers during the session retains that choice. Check provider access and billing if a request fails. Some browser policies can block direct cross-origin requests. In that case, use the Python service.

## Local tool orchestration

The optional Python service supports multi-step model orchestration with a personally configured provider. Free-form dialogue uses the same bounded history as hosted chat. Computational requests can instead use the planner and tool loop below.

## Connect a provider

1. Extract the release ZIP. For a source checkout, build with `npm ci` and `npm run build`. Install the Python dependencies as described in the [server guide](server.md).
2. Run `start-local.cmd` on Windows or `python -m perovpilot.start` inside the prepared Python environment. Choose DeepSeek, Kimi or both. Enter your own API key at the hidden terminal prompt. You can also use environment variables and `python -m perovpilot.server`.
3. Open [PerovPilot locally](http://127.0.0.1:8765/) and select a provider in **Settings**. The provider list reports configuration only. It does not check API credits or connectivity. Restart after environment changes.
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
- Scholar searches records already imported into PerovPilot. Access to imported records requires enabling local excerpts for the current session in Settings. Access to the connected ShanHai index additionally requires the session checkbox in Settings. At most five matched titles, years and DOIs per query enter model context. The model gets no arbitrary MCP access. Atlas search and training use the synchronized cache. Run the Atlas sync in Analyst first.
- The model cannot choose endpoints, run commands, write files, submit DFT jobs or invoke external binaries. Use Device for explicit SimSS or ZimT runs. Imported J–V scans default to 100 mW/cm² unless adjusted in Analyst. Fits use the current Device temperature. Stack simulations use stack defaults for extra layer settings unless the tool specifies overrides. Check the recorded parameters.
- A missing file, empty search, unsuccessful solve or rejected review can leave a partial study. Resolve the reported issue and start a new run. Keep API credentials in the runtime environment. Never bundle them with the static site, source or a report.

## 中文使用说明

1. 下载并解压发布包。Windows 用户运行 `start-local.cmd`，选择 1 开启 DeepSeek、2 开启 Kimi、3 配置两者。按照终端提示输入对应 API 密钥。已配置 Python 环境时也可以运行 `python -m perovpilot.start`。
2. 打开 [本地版 PerovPilot](http://127.0.0.1:8765/)，在“设置”中选择本次使用的模型。Kimi 默认连接国内平台。本地页面刷新后恢复本地规则。网页版提供限额 DeepSeek 问答，也可在设置中填写个人 DeepSeek 或 Kimi 密钥。个人密钥只保存在当前页面内存中，刷新后清除。多步工具编排和自定义服务端点需启用本地 Python 服务。
3. 试用任务可以输入“查找本地文献中包含 simulation 的论文，并比较 300、500、700 nm 吸收层的效率，判断是否达到 24%”。也可以上传单条 J–V 曲线并要求拟合，或先在 Analyst 同步 Atlas，再让 Pilot 比较回归模型并分析 SHAP。
4. 查看每项操作的输入、数值和证据编号。如果复核智能体发现证据不充分，可要求调整参数后重试。一次研究最多发起 11 次模型请求，可能产生 API 费用。导出的报告包含工具记录与复核状态。

同一次任务中的规划、专业工具选择和独立复核均由所选模型分角色完成。模型会收到问题、器件参数、训练表列名及工具结果摘要。分析本地文件时需在设置中允许本次会话发送摘要，启用山海索引需在设置中单独勾选，每次查询最多发送五条题名、年份及 DOI。请先确认这些信息可以发送给服务商。原始文件、全文、逐点曲线和逐行训练数据保留在本地。复核结论仍需研究者检查，尤其要核对模型假设、实验条件与数据来源。
