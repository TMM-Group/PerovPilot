# PerovPilot

A local-first, bilingual workspace for perovskite photovoltaic research. This is the first development build for TMM-Group/PerovPilot. It includes working scientific tools and an optional model-assisted planner.

[中文快速入门](docs/quickstart.zh-CN.md) · [Device equations](docs/drift.md) · [Atom formats](docs/atom.md) · [Local service and API](docs/server.md)

## Try a study

Open the packaged `dist/index.html` in a modern browser, or build from source below. Select **中文** for the Chinese interface.

1. In **Pilot**, enter `Compare 300, 500 and 700 nm. Target PCE 24%.` and select **Run study**. The local planner extracts the thicknesses, runs the 1D solver, compares results against the target and proposes a control experiment. **Export report** saves the selected study as Markdown.
2. In **Device**, change the midgap SRH lifetime or mobility and rerun. Check the short-circuit bands, potential, carrier profiles and current variation. The single-diode demo on the home page uses a separate equivalent circuit.
3. In **Analyst**, load `examples/synthetic-JV.csv` or a single sweep from [Perovskite Atlas](https://tmm-group.github.io/Perovskite-Atlas/#curves/jv). Confirm the illumination. Select **Machine learning** for grouped ridge regression and held-out predictions.
4. In **Atom**, review the ideal unrelaxed cubic CsPbI₃ example. Rotate the cell and generate draft PBE inputs. A supported insulating EIGENVAL can transfer a sampled gap to Device. No external compute jobs are submitted.
5. In **Scholar**, import `examples/example.ris` or an RIS export from [ShanHai Library](https://github.com/TMM-Group/ShanHai-Library). Inspect each candidate value and context before use. A Crossref search sends only your explicit search query to Crossref.

The example J–V data, training table, illustrative structure and RIS record are synthetic. Four real bibliographic references with DOI links provide starting points for the local library. No third-party experimental datasets, full texts, user credentials or licensed potentials are included.

## Build and test

Use Node.js 22.12+ or 24 with npm. The browser build contains all required scripts and styles. It has no CDN dependency.

```sh
npm ci
npm test
npm run build
```

Open `dist/index.html` directly. For development, use `npm run dev`. The optional backend runs under Python 3.11+.

```sh
python -m venv .venv
# On Windows use .venv\Scripts\activate.bat in cmd.exe
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m perovpilot.server
```

Visit [127.0.0.1:8765](http://127.0.0.1:8765/) to use text-layer PDFs, the Python reference solver and the optional planner. Windows users with a built package and Python 3.11+ can run `start-local.cmd` to set up the environment. For details see [Local service](docs/server.md).

## Scope and reproducibility

- **Pilot** uses deterministic rules until a compatible model is configured and selected. Local natural-language parsing handles thicknesses in nm and a PCE screening threshold. Enter other device parameters in the Device form. General questions yield a planning checklist. Model outputs can only select predefined actions. No arbitrary generated code runs.
- **Scholar** handles local records, text and metadata extraction, DOI deduplication and opt-in Crossref lookup. Candidate matches can refer to different devices in a paper. Page 0 means abstract-only metadata. There is no automatic full-text synchronization, figure digitization or OCR.
- **Analyst** accepts a single monotonic J–V scan crossing V = 0 and J = 0. Use voltage in V and current density in mA/cm² for unlabelled files. Linear interpolation gives the crossings. Maximizing piecewise quadratic VJ can yield a slightly different MPP from a sampled maximum. Training uses 2–10 validation folds, training-fold standardization, optional grouping, ridge regression and a final fit on all rows. Predicted points in the validation plot are out of fold. Do not use measured outputs as predictors of derived quantities. SHAP and ageing forecasts are future work.
- **Atom** prepares inputs. Review performance, convergence, magnetic order and relativistic effects before starting a real simulation. Do not equate a bulk Kohn–Sham gap with a calibrated device gap.
- **Device** uses a built-in, steady-state, single-absorber Poisson and drift–diffusion solver with ideal selective contacts. The stack diagram is illustrative. The two implementations check numerical agreement, not experimental validity. No explicit transport layers, interfacial traps, mobile ions, hysteresis or degradation are modeled. SIMsalabim integration and held-out experimental calibration are future work.
- Results and literature entries are kept in the current browser when storage permits. Up to twelve recent studies are retained. Export important data before clearing site storage. Local files opened at different paths can have separate storage. Settings can clear this app’s local history. Never place credentials, private datasets or POTCAR in the repository.

## Project structure

| Location | Purpose |
| --- | --- |
| src/main.jsx and src/pilot.js | App shell, local routing and study reports |
| src/Scholar.jsx and src/scholar.js | Paper library and extraction |
| src/Analysis.jsx, src/Analyst.jsx and src/analyst.js | J–V analysis, equivalent circuit and regression |
| src/Atom.jsx and src/atom.js | Structural inspection and VASP drafts |
| src/Device.jsx and src/drift.js | Simulation, parameter sweeps and profiles |
| perovpilot/ | Python solver, local API and PDF worker |
| tests/ and examples/ | Numerical checks, parsing fixtures and examples |

This development package is intended for internal evaluation. No distribution licence has been selected for the project. Dependencies retain their own licences.
