# Optional local service

Python 3.11+ in a virtual environment is recommended. Install the dependencies in that environment because the isolated PDF worker skips user-site packages. The web build is a single file at `dist/index.html`.

```sh
python -m venv .venv
# Linux / macOS
source .venv/bin/activate
# Windows PowerShell users can activate with .venv\Scripts\Activate.ps1 instead
python -m pip install -r requirements.txt
npm ci
npm run build
python -m perovpilot.server
```

Visit [127.0.0.1:8765](http://127.0.0.1:8765/). Stop with Ctrl+C. The CLI binds to loopback only and supports one local researcher. Keep it off shared networks. Only localhost, 127.0.0.1 and [::1] hosts and HTTP origins on ports 8765 and 5173 are allowed. The Vite port is reserved for development. A file URL has an opaque origin and cannot call this server directly.

Use `python -m perovpilot.start` for optional session-only key entry. The [agent guide](agents.md) covers the DeepSeek and Kimi presets. The service can also call the [ShanHai index](data.md) and [SIMsalabim 5.37](drift.md) when their paths are configured. The public HTML never receives server credentials or invokes local processes. Personal keys entered in browser Settings are separate and used only for direct chat with the selected provider.

## Local compute

The [deployment guide](deploy.md) covers the prebuilt application. See [local profiles](compute.md) for Linux configuration, the silicon NEP reference and input limits. This service is intended for a trusted single-user machine. A loopback port does not distinguish users of the same host. Keep the job capability private. An accepted tool recommendation or model answer cannot submit a job.

## API

| Route | Request | Result |
| --- | --- | --- |
| GET /api/health | No body | `ok`, `version`, `providers`, `simsalabim`, `shanhai`, `compute`, and the legacy `planner` and `model` flags. This reports configuration only. |
| POST /api/jobs | Matching local origin on 8765, profile ID, confirmed flag and validated input files | Start one foreground job. External execution is disabled unless a private profile file is configured. |
| GET /api/jobs/{id} | Local job ID | Status, file availability and failure summary. |
| POST /api/jobs/{id}/cancel | Same origin, local job ID | Request termination of a running local job. |
| GET /api/jobs/{id}/files/{name} | Local job ID and allowlisted file name | Retrieve a bounded calculation output. POTCAR is excluded. |
| POST /api/agent | Role, provider ID, goal, device inputs, available file types and previous tool summaries, up to 96 KiB | One validated function call for the specified role. See [agents](agents.md). |
| POST /api/shanhai | Query and optional result offset | Up to 25 read-only metadata matches with main-text and SI page numbers. |
| POST /api/simsalabim | Typed device and scan parameters including engine, up to 8 KiB | SimSS or ZimT J–V points with explicit units and time for transients. |
| POST /api/solve | `application/json`, e.g. `{"thickness_nm":500,"lifetime_ns":100}` | See [drift model](drift.md) for input ranges, defaults, units and physical limitations. |
| POST /api/answer | Provider, question, language, bounded history and evidence, optional boolean `search` | Answer, model and truncation flag. With search enabled, also returns `searched` and `webSources` from verified response metadata. This local endpoint uses your chosen provider. |
| POST /api/pdf | Raw `application/pdf` bytes | `{"pages":["first page","second page"]}`, in document order with blank pages preserved. |
| POST /api/plan | `application/json`, e.g. `{"prompt":"Compare 300, 500 and 700 nm","lang":"en"}` | Constrained routing action, plain text summary, steps, and thickness list. Languages are `zh` and `en`. |

Job submission accepts up to 1 MiB of validated inputs. Unless specified above, JSON bodies are limited to 32 KiB and prompts to 4,000 characters. Invalid input returns HTTP 422 with a string `detail` field. A rejected model reply returns HTTP 502. An unconfigured planner returns HTTP 503. Host/origin violations return HTTP 403.

The local PDF worker uses pypdf text extraction on selectable text. OCR and encrypted files are unsupported. Each PDF is limited to 10 MiB, 100 pages, 500,000 extracted characters and 15 seconds. Decompression limits apply. On Linux, the child also has a 512 MiB address-space limit and 12 CPU seconds. Use trusted documents. Inspect equations, units and multi-column ordering against the original before using extracted values. The server does not store uploaded PDFs or forward them to a model.

## Legacy /api/plan routing

By default the service has no provider configured. To enable the planner, set environment variables **only in the terminal running the Python server**. The URL must include any path prefix (often `/v1`). Use an OpenAI-compatible endpoint you trust.

| Environment variable | Meaning |
| --- | --- |
| PEROVPILOT_BASE_URL | HTTPS endpoint base or HTTP on loopback. The service appends `/chat/completions`. |
| PEROVPILOT_MODEL | Exact model ID served by your endpoint. |
| PEROVPILOT_API_KEY | Optional bearer credential, required by most hosted endpoints. Keep it out of source control and browser settings. |

For a provider already running on the same machine, replace the model ID and port with its own values before starting the Python process.

```sh
export PEROVPILOT_BASE_URL=http://127.0.0.1:8000/v1
export PEROVPILOT_MODEL=your-local-model-id
python -m perovpilot.server
```

For PowerShell, set variables using `$env:PEROVPILOT_MODEL = "your-local-model-id"` and the corresponding base URL. Restart the local service after configuration changes. If credentials are needed, set the API key through your environment's secret management. Do not use a `VITE_` prefix.

An explicit request to this legacy route sends the supplied prompt, selected model name and fixed routing instructions to the configured endpoint. A configured key is sent in the Authorization header. Avoid sensitive details in the prompt. Network requests time out after at most 30 seconds and redirects are disabled. The provider must return a single JSON object as assistant text. Allowed actions are `sweep`, `device`, `scholar`, `atom`, `analyst` and `plan`. A sweep takes two to seven distinct thicknesses between 100 and 1,200 nm. Other actions return an empty thickness list. Unexpected keys are rejected. The backend executes no model-generated commands.

## Verification

```sh
python -m unittest discover -s tests -p test_server.py -v
```

Tests exercise the FastAPI routes, generated PDF fixtures, actual reference solver, host/origin policy and mocked provider responses. They never contact an external model.
