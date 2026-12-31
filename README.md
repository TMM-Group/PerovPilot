# PerovPilot

[Open the web app](https://tmm-group.github.io/PerovPilot-Web/) · [Download v0.8.1](https://github.com/TMM-Group/PerovPilot/releases/tag/v0.8.1) · [中文快速入门](docs/quickstart.zh-CN.md) · [MIT license](LICENSE)

PerovPilot is a bilingual research workspace for perovskite solar cells. Compare device stacks, fit measured J–V curves, train models on experimental records and look up the papers behind them. Open the site without an account. Most data processing and plotting run on your device. The hosted Pilot uses a separate, rate-limited DeepSeek service for harder questions. The optional local Python service adds multi-agent review with DeepSeek or Kimi, SIMsalabim integration and ShanHai full-text search.

## New in v0.8.1

In [Atom](docs/atom.md), set bond length limits for each element pair, adjust the fractional display range and complete a coordination shell across cell boundaries. Try Mo–N up to 2.40 Å in LaMoN₃ (agm003104742). Edit a pair to highlight its bonds and see the current count. The suggested cutoffs change the number of connections. Sticks and octahedra update together. Select one of seven color schemes and export the figure. The original POSCAR remains unchanged.

Pin a conversation from its **⋯** menu. Use the folder button in **Recent chats** to organize related calculations, papers and chats. Project membership and pins are saved in this browser.

## Other workspace features

Use the sun or moon in the header to change the theme. In Scholar, inspect the exploded layer stack and extract [J–V, I–V and stability curves](docs/curve-digitization.md). Check the axis calibration, sample identity and trace before exporting. See the method panel next to each figure for equations, limitations and references.

In Atom, switch between [local and online structure libraries](docs/structure-sources.md), choose a rendering preset, and download a structure. Import calculations on the left and inspect the plots on the right. SLME accepts gap parameters in advance and requires an absorption spectrum for the estimate.

## Ask Pilot

Try **“Compare the median PCE of p-i-n and n-i-p in Atlas”**, then **“Only 2020”** and **“Why might they differ?”**. Inspect the sample counts, measurement conditions and DOI links before interpreting the comparison. Pilot reuses the filters, calculates statistics locally and asks DeepSeek for an interpretation when needed. The **Sources** panel shows retrieved evidence. Use **Settings → Local only** to turn model requests off.

**New chat** starts a separate conversation. Pilot groups chats by where they started and shows the latest online question underneath. Each answer still names the contributing agent and source. Search by question, answer, title, provider or agent, select a chat to continue it, or use the menu to rename or delete it. Answers show **Local knowledge**, **DeepSeek** or **Kimi**. Drag the desktop sidebar divider to resize it, or double-click to reset. Collapse it to keep just the icons.

In **Settings → Personal API keys**, enter your own DeepSeek or Kimi key and model ID to use your provider account for complex questions. These keys stay in tab memory until removal or reload. Requests go from the browser to the selected provider and use your own balance. Do not paste a key in chat.

**Custom API** accepts an OpenAI-compatible Chat Completions endpoint, model ID and optional bearer key. Check the destination before use. It must accept browser requests from your origin. See [connection details](docs/agents.md).

Ask **“What are the latest reports in 2026?”** after comparing p-i-n and n-i-p PCE in Atlas. Pilot carries the architecture and metric into an online query. DeepSeek Flash can search the web for new or unfamiliar topics. Open **Online sources** to check the publications and dates. For perovskite solar cell questions, Europe PMC can provide literature results when native citations are unavailable. Use **Local only** to disable automatic online Q&A. Explicit Atlas statistics stay scoped to the database.

The shared service allows 10 model requests per browser per day, within a site budget of 100. Local questions and simulations remain available when the budget runs out. Review [the data flow and limits](docs/agents.md) before using research material.

## Try a research question

**How much does ion motion change the apparent efficiency?** Open **Device → Ion migration & hysteresis**, set cation density to 5e16 cm⁻³ and scan rate to 0.01 V/s, and run. Inspect both J–V branches and the ion profile at the turning point. Repeat with zero cation density. The example gives a simulated hysteresis index near 5.10% in the first case and near zero in the control. Check scan conditions before comparing to experiment.

**Can composition and stack labels predict PCE across publications?** In **Analyst → Literature data → Devices**, sync devices, filter by material or stack and select **Use for PCE training → Train 3 models**. Compare out-of-fold scores grouped by DOI. Select a model to inspect residuals and SHAP contributions. Open a device's DOI in Scholar to look for the source paper.

**How well does a diode model describe a measured curve?** In **Analyst → Literature data → J–V analysis** choose **Get curves**, select a Cambridge scan and open **Fit this scan in Device**. Check the power density and temperature. Inspect the measured curve, fit, held-out error and residuals. Holding out points of the same scan tests interpolation. Use separate devices and illumination conditions to test generalization.

**What can be recovered from a paper?** Drop a text PDF into **Scholar**, verify extracted process conditions, stack and metrics by page, then transfer a table, calibrated figure trace or a lifetime series to **Analyst**. Review sample identity and incident power.

**How does the absorption spectrum affect the efficiency limit?** In **Atom**, open a structure from Alexandria or a local file and download the VASP input ZIP. Prepare licensed POTCARs and run locally. Open the optical data in **Visualization**, then select **SLME prediction** to check the two gaps and compare thicknesses. You can also supply a two-column absorption spectrum directly.

## Tools

| Workspace | In the browser | With the local service |
| --- | --- | --- |
| [Pilot](docs/agents.md) | Multi-turn Q&A, Atlas statistics, paper and method retrieval, hosted DeepSeek, optional personal DeepSeek, Kimi or compatible API settings and report export | DeepSeek, Kimi or a compatible endpoint. Planner, specialist calls, tool evidence and iterative review |
| [Device](docs/drift.md) | p-i-n and n-i-p stacks, additional layers, 2T and 4T tandems, drift–diffusion, interface traps, mobile ions, hysteresis, five-parameter diode fit, single absorber and thickness sweeps | SimSS, ZimT and a Python reference solver for the single absorber |
| [Analyst](docs/data.md) | J–V, EQE and stability file imports, Atlas sync, MPPT series, ridge, random forest, gradient boosting, grouped validation and interventional SHAP | The same browser computations are available to Pilot |
| [Scholar](docs/scholar.md) | PDF evidence, curve digitization, transfer to Analyst, RIS, ShanHai catalog, metadata merging, DOI matching, local search and opt-in Crossref lookup | Read-only ShanHai MCP search with article and SI page hits, text-layer PDFs |
| [Atom](docs/atom.md) | Alexandria, Materials Project, perovskites, JARVIS 2D and local structures, symmetry with moyo, distance and angle measurements, vector and high-resolution images, 15 VASP input presets, VASP, Quantum ESPRESSO and Phonopy plots, SLME prediction | Optional loopback MP connection and POSCAR inspection |

## Run locally

Download **PerovPilot-v0.8.1.zip** from [Releases](https://github.com/TMM-Group/PerovPilot/releases). Extract it before opening files. The portable package includes the built app. GitHub's automatic source archive requires the Node build below.

- **Browser only** — open `dist/index.html` or the standalone HTML release. Fetching Atlas snapshots or Crossref records requires internet access.
- **Windows** — install Python 3.11 or later and run `start-local.cmd`. It creates a virtual environment and installs dependencies. At the terminal prompt choose 1 for DeepSeek, 2 for Kimi, 3 for both, or Enter to skip.
- **macOS or Linux** — in the extracted package run the following commands.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m perovpilot.start
```

Open [127.0.0.1:8765](http://127.0.0.1:8765/) and choose a provider in **Settings**. Model calls are off by default on localhost. The terminal accepts hidden keys for this session. Environment variables `DEEPSEEK_API_KEY` and `MOONSHOT_API_KEY` also work. Read the [model setup and disclosure](docs/agents.md) before using confidential data. Install [SIMsalabim 5.37](docs/drift.md#local-simsalabim-537) and [ShanHai](docs/data.md#local-shanhai-search) separately if needed.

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

> We acknowledge the use of PerovPilot (v0.8.1), an open-source research platform for perovskite photovoltaics developed by TMM Group (https://tmm-group.github.io/PerovPilot-Web/).

[Contact the team](mailto:gtang@bit.edu.cn) · [TMM Group homepage](https://tmm-group.github.io/)

## Acknowledgements and license

Thanks to the teams behind [Perovskite Atlas](https://github.com/TMM-Group/Perovskite-Atlas), the [Perovskite Database Project](https://doi.org/10.1038/s41560-021-00941-3), NOMAD, PERLA, the [Cambridge experimental curves](https://doi.org/10.17863/CAM.120938), [ShanHai Library](https://github.com/TMM-Group/ShanHai-Library), [moyo](https://github.com/spglib/moyo) and [SIMsalabim](https://github.com/kostergroup/SIMsalabim). See [data provenance](docs/data.md#acknowledgements) for source-specific terms.

PerovPilot code is distributed under the [MIT license](LICENSE). The license covers this project's code. External datasets, papers, executables and dependencies retain their own terms. Cambridge curves are retrieved on demand under CC BY-NC 4.0. No experimental datasets, PDF files, external simulator binaries or model credentials are bundled. [Front-end dependency notices](THIRD_PARTY.md).
