# Pilot research modes and agent coordination

[中文使用说明](#中文使用说明)

## Choose a research mode

Choose **Research Q&A** or **Agent team** above the green logo in a new chat. During a conversation the switch sits above the prompt. The menu beside Send changes with the mode. On the hosted site, the initial answer setting is **Auto**. Choose **Local library** or **Model settings** to switch to local retrieval or add a personal model. The offline file, localhost and temporary chats start locally. Q&A and Agent team keep separate selections. The public Auto service is only for Q&A.

| Mode | Who selects the tasks? | What you need |
| --- | --- | --- |
| **Research Q&A** | The chat router answers questions and can run supported calculations. With a Python provider selected, it can delegate computational requests to the model team. | A browser. The public site offers limited hosted Q&A. |
| **Agent team → Local rules** | Local rules turn supported requests into ordered tool calls and check the results. | A browser. No account, key, Python service or model calls. |
| **Agent team → Personal model** | The selected model plans and reviews the work. The browser validates the requested arguments, runs the tools and provides numbered results. | A browser-accessible Chat Completions endpoint with native function calling. |
| **Agent team → Python model** | A configured model plans the study, selects tools for each role and reviews the evidence. | The local Python service and a configured model with native tool calling. The model endpoint may be local or remote. |

## Agent team with local rules

1. Start a new chat. Click **Try the four-agent study**, or select **Agent team** and **Local rules** and enter `Inspect the example POSCAR, find “perovskite” papers and compare 400 and 600 nm devices.`
2. Inspect the plan and numbered results. **Atom** reads a built-in, unrelaxed CsPbI₃ example. **Scholar** searches bibliographic records already in the browser. **Device** solves the current single-absorber model at the requested thicknesses. **Analyst** ranks the PCE values returned by Device. The crystal exercise and paper search do not set electrical parameters. You can repeat the example offline using the downloaded HTML.
3. Under **Agent activity**, open **Tool evidence** for the Analyst step. Its `depends_on` IDs point back to the actual calculations. Compare the ranking to the simulated curves. Export the report for a permanent record.

For a measurement comparison, first load one illuminated J–V scan in Analyst and set the incident power. Ask `Fit my J–V curve and compare its PCE with the current device simulation.` Analyst extracts metrics and fits the imported scan. Device simulates the current settings independently. Analyst compares simulated PCE with the **measured** PCE, in percentage points, only at equal incident power. Check the spectrum and temperature yourself. The fit does not calibrate the simulation.

Use explicit thicknesses in nm, up to seven between 100 and 1200 nm. A thickness sweep without numbers uses 300, 500 and 700 nm. Set other device parameters in Device first. Enclose one paper or Atlas keyword in quotes. For `Inspect my POSCAR and find related papers`, Scholar uses the formula extracted by Atom. For `Train PCE models on Atlas “FAPbI3”`, Scholar filters the synchronized cache before Analyst trains on eligible records grouped by DOI. For `Train my CSV`, inspect the automatically selected target, features and group in the evidence. Use Analyst directly to customize them.

The browser planner recognizes a limited set of phrases and runs up to seven tools. It performs one rule check. If a prerequisite fails, the dependent task is skipped and independent tasks can still finish. Inspect failures and any partial results before rerunning. **Rule checks passed** means the planned operations succeeded. Check that the plan actually covers your question. No automatic escalation to a paid model or job submission occurs.

## History on shared computers

Anyone who can open the same browser profile can access its saved conversations. A project folder organizes history without restricting access. Use separate OS or browser profiles for different researchers. **Temporary chat** reloads the page, hides saved data and keeps new work in memory. It disables Pilot model calls and the Python connection. Refreshing or exiting discards the temporary results. Explicit downloads, searches and synchronization may still use the network. Temporary chat does not erase earlier history, exported files, jobs or information already sent to a service.

## Hosted Pilot

The public GitHub Pages build defaults to **Automatic** (local knowledge, then DeepSeek). There is no account requirement. The downloaded HTML and localhost start with no model selected. When storage is available, each chat retains its last 100 exchanges locally. The twelve most recent ordinary studies share a local history. Pins and project folders protect their study plots from this rolling limit, subject to browser capacity and the limit on conversation length. Existing chat turns are imported into one conversation. **New chat** starts a separate history. **Recent chats** shows the original agent next to a locally derived title. Use the ⋯ menu to pin, unpin or move a chat into a project. The folder button makes a local project. A pinned shortcut can point to a chat inside a folder. Deleting a folder keeps its chats and pins. Search, rename or delete chats here. Deleting a chat leaves imported papers in the library. Clearing all data in Settings also removes studies, the library and Atlas cache.

- The browser identifies structured Atlas questions and carries filters into follow-ups. PCE comparisons normally require AM 1.5, 100 mW/cm² and explicit single-cell status. Ask for indoor light or all illumination to change this. NOMAD and PERLA source requests can include unknown conditions, displayed in the answer. Check filters, missing values and DOI links before drawing conclusions. Counts refer to devices. Multiple devices can share a DOI. The app shows the snapshot date. Use Analyst to refresh it.
- Supported filters include publication year, p-i-n or n-i-p, common material labels, dataset, certified-only status and a numeric threshold. Supported metrics are PCE, Voc, Jsc, FF, reported T80 and optical gap. Unrecognized constraints can be omitted. The displayed filter text defines the actual sample. For arbitrary queries use the source dataset.
- Method notes are indexed at build time from the module guides. At query time, Pilot ranks text with English tokens, Chinese character pairs, inverse document frequency and a title boost. It retrieves relevant paper entries, method passages and study summaries. No weights are trained on the library. Answers use this evidence or local calculations first. The router selects the model automatically for harder questions. Each answer identifies its source.
- The question, up to five approved short exchanges and six short evidence items are sent only when needed. User-provided local evidence and turns marked private are excluded by default. With explicit sharing, excerpts can include paper titles, abstracts, extracted values, filenames and study results. Text pasted in a question can always be sent. Use Local library for confidential work. The app renders text, basic emphasis and tables. Check references independently.
- [Gateway code](../gateway/index.js) runs separately from the static site. It accepts bounded chat requests, selects only DeepSeek Flash and limits generated output to 900 tokens. It keeps daily counters in a D1 table using a day-specific digest of a random browser identifier. No messages or files are written to that table. The upstream provider processes the selected content under its own policy. For fresh or insufficiently covered questions, the app can set the optional boolean `search`. The gateway then enables [DeepSeek’s native web search tool](https://api-docs.deepseek.com/guides/web_tools/) on the same request. The service accepts no user-supplied tools or endpoints. Search context can increase provider token usage.
- The public policy is 100 requests per day globally and 10 per browser with at least 1.5 seconds between calls. A reservation is charged before contacting the model, including failed attempts. The day changes at midnight in Beijing. Clearing browser storage or switching devices changes the visitor identifier. Origin checks and browser IDs cannot authenticate people. The database enforces the global ceiling. Local operations remain available.
- For a separate deployment, bind a database as `DB`, apply [the migration](../gateway/0000_limits.sql) and configure `DEEPSEEK_API_KEY`, `DAILY_CAP` and `VISITOR_CAP` in the server environment. Adjust the fixed allowed origin, frontend URL and hosted route in your fork. Do not put secrets in Vite variables or static files. A separate deployment has its own budget.

## Live research and source labels

- A request for the latest reports, for example **2026年目前为止最新的报道**, takes priority over the prior Atlas date filter. It retains the relevant device architectures and metric. The scientific scope of a follow-up may be added to the model prompt. Empty, missing and unavailable Atlas results are distinguished from a valid measured zero. Explicit Atlas queries remain database-specific. Empty global queries may trigger an online search. A small literature sample cannot establish population medians or a world record.
- **Web search** requires source URLs in provider metadata. Turning on a tool does not prove it ran. The model chooses whether to use it. PerovPilot displays associated links and available dates, stores them with the chat and includes them in the Markdown export. Verify specific claims in the primary paper. The displayed retrieval date is separate from the source date.
- DeepSeek Flash supports the native search route on the public gateway, with personal credentials or with Python. If native web citations are missing on a publication request, Pilot can retrieve a small sample of recent papers directly from Europe PMC. Kimi and models without native DeepSeek search can use these papers as input. **Europe PMC** identifies this narrower search. Only predefined public terms, architectures and a bounded year are sent to the index. Search excludes private turns and uploaded excerpts even if local summary sharing is enabled. Keep private text out of typed prompts.
- Choose **Local library** to disable model calls and this automatic research search. Remote Atlas sync and manually initiated online tools remain separate. When no online source can be verified for a current claim, the app reports the limitation.

## Personal keys for browser chat and agent teams

In **Settings → Personal API keys**, enter a key and a supported chat model identifier. **Use key** selects it for the current mode. The regular Settings page selects a Q&A model. Local evidence and calculations still run first. The tab sends the authorization header directly to the selected provider. Your provider account pays for these requests. The public gateway does not receive these credentials. Personal keys are held in memory only. Remove a key with its trash button or reload to clear all connections. Reload also resets local excerpt sharing. Use only trusted pages and browser extensions.

The **Custom API** form uses the OpenAI-compatible Chat Completions format for chat and agent teams. Enter the exact model ID and a trusted HTTPS base or full endpoint. A bare host uses `/v1/chat/completions`. An explicit base path is extended with `/chat/completions`. HTTP works on loopback when allowed by the browser. A bearer key is optional for servers that do not require authentication. The form displays the final URL, blocks redirects, and holds the settings in memory. The server must allow browser requests from the application origin. Provider-specific web tools are disabled for this connection.

Local excerpts are disabled by default. Enable them in Settings for this session only if the selected provider may process the summaries. Switching providers during the session retains that choice. Check provider access and billing if a request fails. Some browser policies can block direct cross-origin requests. In that case, use the Python service.

### Run a study directly from the browser

1. In a new chat, select **Agent team**. Open the menu beside Send, then **Model settings**. Enter the model and credentials. Applying a configuration in this dialog selects it for the team. Connections configured earlier are already listed below **Local rules**.
2. Try **Rank PCE at 300, 500 and 700 nm**. When a model is selected, example buttons fill the prompt. Press Send to start. Inspect the planner, tool evidence and reviewer. A Device sweep supplies numerical inputs to Analyst.
3. One study makes at most 11 requests to the selected endpoint (one plan, seven specialist calls and three reviews). Pricing depends on your provider. The runner rejects plain text, unrecognized functions, invalid parameters and missing evidence. If a study fails, inspect its trace. No request is retried on a different provider.
4. Browser calls require cross-origin access and a model that returns one native function call per request. A chat-only endpoint can still be used for Q&A. Local rules work without any model or network access. The [data boundaries](#inputs-and-data-boundaries) apply to both model routes.

## Local tool orchestration

The optional Python service supports multi-step model orchestration with a personally configured provider. Free-form dialogue uses the same bounded history as hosted chat. Computational requests can instead use the planner and tool loop below.

## Connect a provider

1. Extract the release ZIP. For a source checkout, build with `npm ci` and `npm run build`. Install the Python dependencies as described in the [server guide](server.md).
2. Run `start-local.cmd` on Windows or `python -m perovpilot.start` inside the prepared Python environment. Choose DeepSeek, Kimi or both. Enter your own API key at the hidden terminal prompt. You can also use environment variables and `python -m perovpilot.server`.
3. Open [PerovPilot locally](http://127.0.0.1:8765/) and select a provider in **Settings**. The provider list reports configuration only. It does not check API credits or connectivity. Restart after environment changes.
4. In **Pilot**, choose **Agent team → Python model** and try `Compare 300, 500 and 700 nm. Check if a 24% target is reached. Search the local papers for simulation.` Expand the evidence for each call. Export the Markdown report.

| Choice | Server environment | Default model | Override | Chat Completions base |
| --- | --- | --- | --- | --- |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash` | `DEEPSEEK_MODEL` | `https://api.deepseek.com` |
| Kimi | `MOONSHOT_API_KEY` or `KIMI_API_KEY` | `kimi-k3.2-flash` | `KIMI_MODEL` | `https://api.moonshot.cn/v1` |
| Custom | `PEROVPILOT_BASE_URL`, `PEROVPILOT_MODEL`, optional `PEROVPILOT_API_KEY` | none | required | Trusted HTTPS server or a loopback HTTP server |

Use a Kimi key for the Chinese endpoint. Overrides must support native function calling, required tool selection and the chosen vendor's request parameters. The custom provider uses the OpenAI-compatible Chat Completions format. The legacy `/api/plan` endpoint remains available for custom single-plan clients. The new interface calls `/api/agent`.

See the official [DeepSeek model list](https://api-docs.deepseek.com/quick_start/pricing/), [DeepSeek tool selection](https://api-docs.deepseek.com/api/create-chat-completion/) and [Kimi K3.2 Flash guide](https://platform.kimi.com/docs/guide/kimi-k3-2-flash-quickstart). The DeepSeek request disables thinking for required function calls. The Kimi preset uses low reasoning effort. Each role starts a fresh request. The proxy reads only a single validated function call from the reply.

## What the team does

A model-guided study uses **one selected model across distinct roles**. Each role has a separate instruction, visible evidence and a restricted list of tools. The planner chooses the order and can specify dependencies using earlier specialist IDs. If a prerequisite fails, the runner skips that dependent model call and records the gap for review. A new specialist call selects tool arguments after seeing completed operations. The browser executes fixed functions. A reviewer sees the resulting evidence and can request concrete follow-up tasks.

| Role | Allowed operation | Data and scope |
| --- | --- | --- |
| Planner | `plan_study` | Up to four ordered tasks |
| Scholar | `search_papers`, `search_atlas` | Indexed papers and optionally the first ShanHai results page, or a synchronized Atlas dataset |
| Device | `simulate`, `sweep`, `stack` | 1D absorber, thickness series or a multilayer device including optional directional scans |
| Analyst | `analyze_jv`, `compare_pce`, `train_csv`, `train_atlas` | Analyze a scan, compare PCE by prior evidence IDs, or compare regression models with SHAP |
| Atom | `inspect_structure` | Imported or explicitly requested example POSCAR formula, lengths, angles and volume |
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

### 科研问答与智能体协同

新对话在绿色图标上方切换模式。对话开始后，切换按钮移到输入框上方。发送键旁的菜单中，「科研问答」可选「自动」「本地知识库」或自配模型。「智能体协同」可选「本地规则」、个人模型或本机 Python 服务提供的模型。两个选择互相独立。右上角可开启临时会话或前往 GitHub。

新建对话，点击「体验四智能体协同」，或选择「智能体协同 → 本地规则」，输入「检查示例 POSCAR，查找“perovskite”文献并比较 400、600 nm 器件效率」。内置规则拆分任务，所有计算均在浏览器执行。下载的独立 HTML 可以离线运行此示例，无需账号、密钥或 Python。

1. 晶体计算读取内置的理想立方 CsPbI₃ 示例并核算晶格参数。文献助手在本地记录中检索关键词。
2. 器件仿真使用当前单吸收层参数，分别求解 400 和 600 nm 两个厚度。示例结构和文献不直接决定器件参数。
3. 数据分析按器件仿真返回的效率排序。展开「智能体执行记录」中的「工具证据」，可以按编号追溯上一步的数值。某一步失败后，依赖该结果的任务会跳过，其他任务仍可继续。
4. 规则复核检查执行状态和数值一致性。请核对计划是否覆盖了全部问题、结果是否符合实验条件，并导出报告保存。

本地规则支持常见中英文短语，每次最多运行七项工具并复核一次。请列出具体厚度（100 至 1200 nm，最多七个），只要求扫描厚度时默认比较 300、500 和 700 nm。其他参数请先在「器件仿真」中设置。检索时可用双引号指定一个关键词。输入「检查我的 POSCAR 并检索相关文献」时，文献助手会采用晶体计算读出的化学式。训练 CSV 时请检查自动选择的目标列、特征列和分组。

先在「数据分析」载入实测 J–V 曲线，确认入射功率，再输入「拟合我的 J–V 曲线，并与当前器件仿真的效率对比」。数据分析会执行单二极管拟合。程序在入射功率相同时，以模拟效率减去原始实测效率，差值单位为百分点。请另行核对光谱和温度。拟合结果不会自动写回器件模型。

### 共用电脑上的记录

其他访客不会通过平台自动取得你的聊天记录。共用同一台电脑、同一浏览器配置的人可以打开已保存的历史。项目文件夹只用于分类。请使用独立的系统账号或浏览器配置，或在输入资料前选择「临时会话」。进入后页面重新加载，隐藏已保存的数据，关闭 Pilot 模型调用和本地 Python 连接。临时记录只保留在内存，刷新或退出即清空。手动搜索、下载与同步仍可能联网。此前保存的历史、导出文件、计算任务和已经发往服务商的信息不受影响。

### 用模型规划协同任务

**网页直连。** 在「智能体协同 → 本地规则 → 模型设置」中配置 DeepSeek、Kimi 或通用接口。已配置的模型会出现在问答的「本地知识库」和协同的「本地规则」下方。协同需要接口允许浏览器跨域访问，并支持原生工具调用。对话接口如果只能返回文字，可继续用于问答。

每项研究最多请求 11 次，包括 1 次规划、最多 7 次专业角色调用和 3 轮复核。费用按所选接口计算。模型会收到任务、器件参数、可用输入信息和工具摘要。上传资料默认不参与模型研究。启用摘要共享后，摘要可含训练表列名、文献元数据、结构参数和计算结果，原始文件不发送。模型输出的工具名、参数范围、依赖关系及证据编号都会经过检查。接口失败不会自动转给其他服务。临时会话不提供模型调用。

**使用本机 Python 服务。** 若接口不支持网页直连，或需要在本机管理密钥，可按下列步骤配置。

1. 下载并解压发布包。Windows 用户运行 `start-local.cmd`，选择 1 开启 DeepSeek、2 开启 Kimi、3 配置两者。按照终端提示输入对应 API 密钥。已配置 Python 环境时也可以运行 `python -m perovpilot.start`。
2. 打开 [本地版 PerovPilot](http://127.0.0.1:8765/)，在“设置”中选择本次使用的模型。Kimi 默认连接国内平台。本地页面刷新后恢复本地规则。网页版提供限额 DeepSeek 问答，也可在设置中填写个人 DeepSeek 或 Kimi 密钥。个人密钥只保存在当前页面内存中，刷新后清除。要使用本机服务管理的模型，请选择「智能体协同」，再从发送按钮旁的菜单选择标有 Python 的模型。
3. 规划智能体可以用编号指定前置任务。依赖缺失时，程序会跳过本次分派，并将缺口交给复核智能体。试用任务可以输入“查找本地文献中包含 simulation 的论文，并比较 300、500、700 nm 吸收层的效率，判断是否达到 24%”。也可以上传单条 J–V 曲线并要求拟合，或先在 Analyst 同步 Atlas，再让 Pilot 比较回归模型并分析 SHAP。
4. 查看每项操作的输入、数值和证据编号。如果复核智能体发现证据不充分，可要求调整参数后重试。一次研究最多发起 11 次模型请求，可能产生 API 费用。导出的报告包含工具记录与复核状态。

同一次任务中的规划、专业工具选择和独立复核均由所选模型分角色完成。模型会收到问题、器件参数、训练表列名及工具结果摘要。分析本地文件时需在设置中允许本次会话发送摘要，启用山海索引需在设置中单独勾选，每次查询最多发送五条题名、年份及 DOI。请先确认这些信息可以发送给服务商。原始文件、全文、逐点曲线和逐行训练数据保留在本地。复核结论仍需研究者检查，尤其要核对模型假设、实验条件与数据来源。
