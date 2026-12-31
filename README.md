# PerovPilot

**PerovPilot is an open-source multi-agent platform for perovskite solar cell research.** Ask a research question in English or Chinese. Pilot connects literature and experimental records with crystal structures, data analysis and device simulations.

[Open PerovPilot](https://tmm-group.github.io/PerovPilot-Web/) · [Download the latest release](https://github.com/TMM-Group/PerovPilot/releases/latest) · [中文快速入门](docs/quickstart.zh-CN.md) · [MIT license](LICENSE)

## How the agents collaborate

[![In local mode, the planner routes a question to Scholar, Analyst, Atom or Device. Browser tools record results for the reviewer, who can request more work before reporting findings and limitations.](docs/images/perovpilot-agents.svg)](docs/images/perovpilot-agents.svg)

In **local agent mode**, the planner turns a question into ordered tasks. Each specialist chooses a tool and its parameters. The browser runs the tool and records the result under an evidence ID. The reviewer checks the evidence, requests another task if needed, or explains what remains unresolved. An accepted report must cite successful tool results.

> **Try a study**
>
> Simulate 300, 500 and 700 nm absorbers under the same conditions. Which thickness gives the highest power conversion efficiency (PCE)?

Device runs a thickness sweep. The reviewer can flag a failed solve before comparing the results. The comparison applies to the three tested thicknesses and the chosen model.

The [public web app](https://tmm-group.github.io/PerovPilot-Web/) offers direct access to the scientific tools and Pilot Q&A without an account. The full planning and review loop uses the [local Python service](#run-locally). It assigns six roles to one configured model and allows up to seven specialist calls and three review rounds per study.

## Agents and scientific tools

| Agent | Scientific tools and examples |
| --- | --- |
| [Pilot](docs/agents.md) | Ask follow-up questions, inspect sources, compare Atlas records and export reports. Pin conversations or organize them in project folders. |
| [Scholar](docs/scholar.md) | Search papers and device records. Inspect a device stack, check the source page and [extract J–V, I–V or lifetime curves](docs/curve-digitization.md) from a PDF. |
| [Analyst](docs/data.md) | Analyze J–V, EQE and stability measurements. Compare regressors with validation grouped by DOI and inspect SHAP contributions. |
| [Atom](docs/atom.md) | Import a structure or [search a database](docs/structure-sources.md). Adjust bonds and coordination, export figures, prepare VASP inputs, plot results and estimate SLME. |
| [Device](docs/drift.md) | Simulate single junctions and tandems, inspect ion migration and hysteresis, vary absorber thickness or fit a measured J–V curve. |

You can use these tools directly. The [agent tool list](docs/agents.md#what-the-team-does) specifies which operations Pilot can delegate. For example, Atom can inspect the geometry of an imported POSCAR. To obtain a band structure, run your electronic structure calculation separately and import the results.

## Try a research workflow

### Trace a result from a paper to a device model

1. In **Scholar**, import a paper, choose a J–V curve and verify the axes, sample and incident power against the source page.
2. Transfer the curve to **Analyst**. Inspect the extracted performance metrics and send the scan to **Device** for a diode fit.
3. Compare the measured curve and the fit. Inspect the residuals. Holding out points from one scan tests interpolation. Use independent devices or conditions to assess generalization.

### Compare device architectures in Atlas

Ask Pilot **“Compare the median PCE of p-i-n and n-i-p in Atlas”**, then **“Only 2020”**. Pilot carries the filters into the next question. Check sample counts, measurement conditions and DOI links before interpreting the difference. In **Analyst**, you can train three models on the selected records and compare their out-of-fold scores.

### Explore a crystal and its optical limit

Load LaMoN₃ (`agm003104742`) in **Atom**. In **Boundary**, select Mo as the center and N as the neighbor. Set the maximum distance to 2.40 Å to display two complete MoN₆ octahedra. Changing the bond range updates the drawing and leaves the POSCAR unchanged.

For a material with optical data, import the absorption spectrum in **Visualization** and open **SLME prediction**. Check the fundamental and direct allowed gaps before comparing thicknesses. If preparing a VASP calculation, supply your own licensed POTCAR files and check convergence.

### Test the effect of ion motion

In **Device → Ion migration & hysteresis**, set the cation density to 5 × 10¹⁶ cm⁻³ and scan rate to 0.01 V/s. Compare the two J–V branches and the ion profile at the turning point. Repeat at zero cation density with the other settings fixed.

## Models and data sharing

- **Browser only** runs local calculations, plots and retrieval. Select **Settings → Local only** to disable automatic online Q&A. Dataset synchronization and external literature searches still need a connection.
- **Hosted Pilot** uses a separate DeepSeek service for harder questions. The shared allowance is 10 model requests per browser per day within a site budget of 100. Open **Sources** to inspect the evidence and **Online sources** for web references.
- **Personal keys** let the browser contact DeepSeek, Kimi or a compatible Chat Completions endpoint directly. Keys remain in tab memory until removal or reload. These calls use your own balance. Never paste keys into a chat.
- **Local agent mode** uses the provider configured in the Python service. The selected model can receive the question, task context and evidence. Review [sharing controls and request limits](docs/agents.md#inputs-and-data-boundaries) before using unpublished material.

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

> We acknowledge the use of PerovPilot (v0.8.1), an open-source multi-agent platform for perovskite solar cell research developed by TMM Group (https://tmm-group.github.io/PerovPilot-Web/).

[Contact the team](mailto:gtang@bit.edu.cn) · [TMM Group homepage](https://tmm-group.github.io/)

## Acknowledgements and license

Thanks to the teams behind [Perovskite Atlas](https://github.com/TMM-Group/Perovskite-Atlas), the [Perovskite Database Project](https://doi.org/10.1038/s41560-021-00941-3), NOMAD, PERLA, the [Cambridge experimental curves](https://doi.org/10.17863/CAM.120938), [ShanHai Library](https://github.com/TMM-Group/ShanHai-Library), [moyo](https://github.com/spglib/moyo) and [SIMsalabim](https://github.com/kostergroup/SIMsalabim). See [data provenance](docs/data.md#acknowledgements) for source-specific terms.

PerovPilot code is distributed under the [MIT license](LICENSE). The license covers this project's code. External datasets, papers, executables and dependencies retain their own terms. Cambridge curves are retrieved on demand under CC BY-NC 4.0. No experimental datasets, PDF files, external simulator binaries or model credentials are bundled. [Front-end dependency notices](THIRD_PARTY.md).
