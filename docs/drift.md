# Device models in v0.3.0

**Multilayer heterojunction** is the default when entering Device without imported J–V data. Choose p-i-n or n-i-p from the illuminated face, insert films, and run a steady-state simulation. **Ion migration & hysteresis** scans the same geometry forward and backward. **2T tandem** and **4T tandem** connect two steady-state junctions under one filtered spectrum. All four run directly in the browser, including the GitHub Pages build. Device also supports experimental J–V fitting, local SimSS and ZimT, the original single absorber, thickness sweeps and a single diode.

## Device geometry and illumination

[stack.js](../src/stack.js) resolves a generic hole transport layer (HTL), a perovskite absorber (PVK), an electron transport layer (ETL) and up to six extra films. Calibrate material parameters independently. The colored strip gives **order and thickness in nm**. It is schematic. The profile plot and exported coordinates use the physical widths.

- **p-i-n** places the HTL toward the light. **n-i-p** places the ETL toward the light. Displayed x is measured from the illuminated face. The potential reference stays at the hole electrode, so n-i-p has the opposite potential slope. The voltage and power convention stays output positive.
- Insert **p layer**, **Spacer** or **n layer** as an editable starting point. Move a film to the other side of the absorber or reorder it within its side. Each film contributes its own displacement field, carrier transport, bulk SRH loss and fixed charge. All extra films are optically transparent and ion blocking. The absorber is the only photogenerating and ion-conducting film. Its two interface trap sheets remain at the PVK boundaries.
- In a single junction the specified generation is the **volume mean**. The UI uses α = 5 × 10⁴ cm⁻¹ initially. The solver assigns the exact fractional generation in an absorber bin from depth a to b, with lengths in cm, as $(e^{-αa}-e^{-αb})/(1-e^{-αL})$. Varying α redistributes the same total generation. For uniform generation, set α to zero. That is also the default for direct calls omitting `alpha_cm`, preserving v0.2 numerical controls. A uniform source and unchanged electrical inputs give identical J–V for mirrored geometries. An asymmetric stack under directional illumination can collect different currents.
- The active area A defaults to 0.1 cm². J is in mA/cm², I = AJ is in mA and P = VI in mW. Area scales current and power while leaving current density, FF and efficiency unchanged. Use **CSV** in the current or tandem panel to download all circuits, including both scan directions when present. The profile export contains the physical grid and local generation and doping. The two zero-width nodes are contact boundary values.
- To see the illumination effect clearly, set the absorber mobility to 0.5 cm²/Vs, α to 10⁵ cm⁻¹ and the p-side trap density to 10¹² cm⁻². The other defaults give simulated Jsc ≈ 22.42 mA/cm² for p-i-n and 23.87 mA/cm² for n-i-p. These are illustrative calculations.

Programmatic inputs use `architecture: 'pin' | 'nip'`, `area_cm2`, `alpha_cm`, and `interlayers`. The interlayer list is ordered from hole to electron contact within each `side`, independent of illumination. A signed `doping_cm3` is ionized donors minus acceptors. Positive `ec_shift` and `ev_shift` raise the corresponding band edge relative to the absorber, before electrostatic shifts. A nonpositive layer thickness, invalid side, out-of-range parameter or extra film gap below 0.7 eV fails validation.

```js
import { layerPresets, solveStack, scanStack } from './src/stack.js'
const geometry = {
  architecture: 'nip',
  alpha_cm: 5e4,
  area_cm2: 0.1,
  interlayers: [
    { ...layerPresets.hole, thickness_nm: 12, doping_cm3: -5e16 },
    { ...layerPresets.spacer, side: 'n', ec_shift: 0.02 },
  ],
}
const steady = solveStack(geometry)
const scan = scanStack({ ...geometry, scan_rate: 0.01, ion_cm3: 5e16 })
```

## Two-junction tandems

[tandem.js](../src/tandem.js) evaluates both junctions using the same multilayer drift–diffusion model. The top absorber must have a larger gap. The two areas are equal. The default cells are 400 nm / 1.75 eV and 800 nm / 1.20 eV with α = 5 × 10⁴ cm⁻¹, interlayer transmission 0.95 and 2T interconnect resistance 0.5 Ω cm².

**Optical coupling.** The [bundled ASTM G173 AM1.5G spectrum](../src/am15g.js) covers 280–4000 nm and is normalized once to 100 mW/cm². See [data provenance](../THIRD_PARTY.md). Piecewise-linear irradiance is integrated analytically with breakpoints at both absorption edges. Each absorber has a constant above-gap absorptance $A_i=1-e^{-α_i L_i}$ and zero subgap absorptance. For incident spectral irradiance S and interlayer transmission T, the top absorbs $S A_1$ and the bottom absorbs $S(1-A_1)T A_2$. One absorbed photon creates one pair. Photon flux divided by absorber thickness sets the mean G and supersedes manual generation values. The profile inside each absorber follows the bin integral above. Optical absorption, interlayer loss and transmitted power sum to the one incident budget. The bottom cell receives only residual light.

**2T.** The junctions have the same orientation and carry the same current density. Both static J–V solutions include a reverse-bias extension to the opposite cell's gap voltage, so the weaker junction may have a negative bias near stack short circuit. Each monotone curve is inverted by linear interpolation. The union of the current knots yields the piecewise-linear terminal curve $V(J)=V_1(J)+V_2(J)-J R/1000$ for J in mA/cm². Terminal Jsc is obtained at zero total voltage. Voc is the sum of subcell open-circuit voltages. Pmax uses the quadratic maximum within each linear segment. CSV includes subcell bias at each series point, and the extended individual branches. A nonmonotone branch or missing zero crossing stops the calculation.

**Match Jsc by varying top thickness** bisects 100–1200 nm. Every trial recomputes the filtered spectrum and both collected short-circuit currents. A full 2T solve verifies an absolute mismatch below 0.001 mA/cm² and updates the top thickness. Matching may fail if the endpoints do not bracket a root. This search targets Jsc agreement. Maximum tandem PCE may occur at a different thickness.

**4T.** Each cell has independent terminals, orientation and maximum-power point. The shared-area efficiency is $100(P_{max,1}+P_{max,2})/P_{in}$ using power densities. The result contains two separate curves. There is no aggregate Voc, Jsc or FF. When viewing subcell PCE, both contributions use the original common-aperture power denominator. Subcell profiles are at their individual short circuits in both connection modes.

```js
import { solveTandem, matchTandem } from './src/tandem.js'
const series = solveTandem()
const independent = solveTandem({ connection: '4T', bottom: { architecture: 'nip' } })
const matched = matchTandem({ top: { bandgap_ev: 1.75 } })
```

**Numerical checks.** Default 2T gives 2.178 V, 18.20 mA/cm² and 34.27% simulated PCE. Default 4T gives 34.80% combined PCE. Matching the default 2T inputs yields about 494.7 nm for the top thickness. Reproduce with `node --test tests/stack.test.mjs tests/device-structures.test.mjs`.

**Scope.** The optical approximation neglects reflection, interference, wavelength-dependent above-gap absorption, radiative coupling and photon recycling. The series connection uses a lumped ohmic interconnect and omits tunnelling physics and reverse breakdown. These simulations use SRH-only recombination and ideal selective contacts. They are illustrative, uncalibrated calculations. The 2T/4T distinction and filtered bottom illumination follow the modeling context of [D. Jayan K, Advanced Theory and Simulations (2022)](https://doi.org/10.1002/adts.202100611). The calculation uses generic layers and independently chosen parameters.

## Multilayer and ion physics

The absorber uses the same units, incident energy budget and bulk SRH model as the single-layer solver below. The browser stack solver permits an extended generation range of 10¹⁶–5 × 10²² cm⁻³s⁻¹ for spectrally filtered or thin films. The manual UI and the local adapter use 10¹⁹–10²² cm⁻³s⁻¹. All inputs remain subject to the energy bound.

| Parameter | Default | Meaning |
|---|---:|---|
| htl_nm, etl_nm | 25, 30 | Transport layer thicknesses (nm) |
| htl_mu, etl_mu | 0.5, 1 | Equal electron and hole mobilities within each transport material (cm²/Vs) |
| htl_offset, etl_offset | 0.05, 0.05 | HTL valence edge rise and ETL conduction edge drop from PVK (eV) |
| trap_left, trap_right | 10¹⁰ each | Neutral midgap traps at PVK on the p and n sides, respectively (cm⁻²) |
| htl_acceptors, etl_donors | 10¹⁷ each | HTL acceptors and ETL donors (cm⁻³) |
| doping_cm3 | 0 | Absorber net ionized donor density (cm⁻³) |
| ion_cm3 | 5 × 10¹⁵ | Mobile monovalent cation density with fixed negative background (cm⁻³) |
| ion_diffusion | 10⁻¹² | Cation diffusion coefficient (cm²/s) |
| scan_rate | 0.1 | Voltage ramp magnitude in both directions (V/s) |

The outer transport layers have relative permittivity 10, minority-carrier blocking offsets of 0.5 eV, bulk lifetime 1 µs and default ionized acceptor (HTL) or donor (ETL) concentration 10¹⁷ cm⁻³. Majority contact densities and DOS follow the homogeneous model. The built-in voltage is reduced by the sum of the two signed offsets. The neutral interface recombination flux is the midgap SRH expression evaluated in the adjacent absorber cell with inverse lifetime replaced by surface velocity $S = C N_{it}$, where $C=10^{-8}$ cm³/s. This approximation neglects trap charging and explicit carrier transfer kinetics.

At every voltage a damped Newton solve couples electron and hole continuity to Poisson's equation with dielectric discontinuities and local net charge. Harmonic conductances join cell centers. Scharfetter–Gummel fluxes use the actual conduction and valence edge differences, including the material offsets. In scan mode the same Newton step includes a backward Euler drift–diffusion equation for the cations with flux $-D(∂_x c+c ∂_x φ/V_T)$, confined to the absorber by blocking boundaries. The fixed background subtracts the initial concentration from the Poisson charge. Static mode excludes mobile ions.

The scan starts at short circuit with uniform ions, advances at the requested rate up to the first nonpositive delivered current, then retraces the same biases without resetting the ions. Reported current is quasistatic electronic current. Dynamic electronic accumulation, displacement current, electrochemical reactions and degradation are excluded. Inspect both curves and the ion profiles at start, turnaround and end. The signed hysteresis index is $100(1-η_\mathrm{forward}/η_\mathrm{reverse})$ in percent. Its sign can change with conditioning, scan rate and material parameters. Download both directions from the hysteresis panel and spatial data from the profile panel.

**Reproducible control.** Set α = 0 for the uniform-generation control. Set cation density to 5e16 cm⁻³ and scan rate to 0.01 V/s. With the other defaults, simulated forward and reverse PCE are approximately 21.96% and 23.04%, giving HI ≈ 4.71%. With the browser default α = 5 × 10⁴ cm⁻¹, HI ≈ 5.10% for the same slow scan. Set density to zero and repeat. The two traces coincide to numerical accuracy. The default mesh uses 80 PVK cells and 10 cells in each transport layer, with voltage increment Eg/96. Halving that increment gives HI ≈ 4.68% for the same ionic case. Doubling mesh resolution instead gives ≈ 4.65%. Script users can change `cells` and `steps` with `scanStack` or `solveStack`. Recheck convergence for your inputs. The solver rejects nonconvergence, current or generation discrepancy of 10⁻⁴ mA/cm² or above, and relative ion conservation error of 10⁻⁶ or above.

## Experimental J–V fitting

Use a loaded Analyst sweep, import a CSV/TSV file directly, or choose **Load synthetic example**. Include 15–2500 points in a single monotonic scan spanning both axes. Confirm temperature and illumination. [fit.js](../src/fit.js) estimates Jph, J₀, ideality n, Rₛ and Rₛₕ by bounded nonlinear least squares with three initial idealities, a damped normal-equation solve and implicit current derivatives. The following equation uses A/cm² and Ω cm² internally.

$$
J=J_{ph}-J_0[\exp((V+JR_s)/(nV_T))-1]-(V+JR_s)/R_{sh}.
$$

Each fifth sample starting at index 2 is withheld during validation, preserving endpoints. Final parameters and R², MAE and RMSE use all points. The separate holdout RMSE tests interpolation within the same scan. It does not measure performance on an independent device. Current errors use mA/cm². Inspect residuals, bound warnings and the measured/fitted overlay. The five circuit parameters alone cannot determine unique ion, interface-trap or bulk-lifetime values.

## Local SIMsalabim 5.37

The native modes use only the fixed three-layer HTL / PVK / ETL geometry with uniform generation. They do not accept browser architecture, interlayers, area, dopant or spectral controls. The optional [adapter](../perovpilot/simsalabim.py) supports the upstream [5.37 input format](https://github.com/kostergroup/SIMsalabim/tree/cb60f4de75ac3945d47f48a10339b19840ada8c3). Install [the upstream binaries or compile the source](https://github.com/kostergroup/SIMsalabim#quickstart-guide) separately. Place the executables in `SimSS/simss` and `ZimT/zimt` under the same root, with .exe on Windows. Use trusted binaries matching that version. In the same shell, set the absolute installation path and start the local backend from the PerovPilot root after installing dependencies and building the app.

Linux or macOS:

```sh
export PEROVPILOT_SIMSALABIM=/absolute/path/to/SIMsalabim
python -m unittest discover -s tests -p test_simsalabim.py -v
python -m perovpilot.server
```

Windows PowerShell:

```powershell
$env:PEROVPILOT_SIMSALABIM = 'C:\Research\SIMsalabim'
python -m unittest discover -s tests -p test_simsalabim.py -v
python -m perovpilot.server
```

Open the loopback app and choose **SIMsalabim · SimSS** for steady state or **SIMsalabim · ZimT** for a transient triangular voltage scan. Set maximum bias above Voc. The availability flags in Settings only check for executable files. Test both programs with the commands above. The public site has no access to local executables.

The API accepts `POST /api/simsalabim` with a JSON body such as `{"engine":"zimt","scan_rate":0.1,"vmax":1.3}`. The server converts typed parameters to SI units and writes ordered 5.37 setup and layer files in a temporary directory. Each run uses a fixed executable, fixed filenames, a reduced environment and a 36 s process timeout. The response contains the sampled forward curve and, for ZimT, the reverse curve with timestamps. The client computes the same metrics used by Analyst. Incomplete grids, invalid results or execution errors fail explicitly.

The external stack is mirrored to place the cathode at x = 0 and use SimSS's increasing-bias convention. Jext is multiplied by −0.1 to convert A/m² to output-positive mA/cm². The absorber conduction edge is 4 eV below vacuum. Neutral midgap traps use equal capture coefficients of 10⁻¹⁴ m³/s. Interface transfer velocities are 10³ m/s. SimSS omits mobile ions and stops just beyond Voc. ZimT uses the upstream steady initial state at 0 V, then scans to the requested bias and back in 80 steps per leg with constant illumination. Its full terminal current and initialization differ from the quasistatic browser scan. Direct numerical equality between these models is not expected. Consult the [upstream manual](https://simsalabim-online.com/manual/) before fitting a real device.

## Original single-absorber model

Use Device to isolate the effect of transport and bulk recombination in an idealized photovoltaic absorber. The browser runs [solveDD](../src/drift.js) offline. The [Python reference](../perovpilot/drift.py) solves the same equations with NumPy and SciPy. Both use a self-consistent finite-volume model. No external simulator or API key is needed.

### Inputs and units

| Argument | Default | Allowed range | Meaning |
| --- | ---: | ---: | --- |
| `thickness_nm` | 500 | 100–1200 | Absorber thickness in nm |
| `mobility` | 10 | 0.1–100 | Equal electron and hole mobilities in cm² V⁻¹ s⁻¹ |
| `lifetime_ns` | 100 | 1–2000 | Equal SRH lifetimes in ns |
| `generation` | 3 × 10²¹ | 10¹⁹–10²² | Uniform free-pair generation in cm⁻³ s⁻¹ |
| `epsilon_r` | 25 | 5–80 | Relative permittivity |
| `bandgap_ev` | 1.55 | 1.0–2.3 | Bandgap in eV |
| `temperature_k` | 300 | 250–350 | Absolute temperature in K |
| `cells` | 100 | 40–400 | Number of uniform intervals, integer |

The incident reference power is fixed at 100 mW/cm². A check rejects generation requiring more than this power even at the minimum pair creation energy, using $q E_g G L$ with the numerical gap in eV and thickness in cm. This necessary energy bound alone does not ensure compatibility with the solar spectrum. A user-supplied generation rate needs an independent optical calculation or measurement. The [web thickness sweep](../src/pilot.js) assumes a single effective absorption coefficient $α=5 × 10^4$ cm⁻¹. It rescales the volume-average generation from the reference thickness $L_0$ as follows.

$$
G(L)=G(L_0) \frac{L_0}{L} \frac{1-\exp(-αL)}{1-\exp(-αL_0)}.
$$

An individual `solveDD` or `simulate` call uses the input generation directly. To hold the generated sheet current fixed in a custom sweep, keep $G L$ constant.

### Equations and boundary conditions

The intrinsic layer extends from the hole contact at $x=0$ to the electron contact at $x=L$. All lengths in the solver are in cm. With $V_T=k_BT/q$ and $E=-d\phi/dx$, the equations are

$$
\varepsilon\phi''=q(n-p),\quad
J_n=q\mu(nE+V_T n'),\quad
J_p=q\mu(pE-V_T p').
$$

$$
J_n'=q(R-G),\qquad J_p'=q(G-R),\qquad
R=\frac{np-n_i^2}{\tau(n+p+2n_i)}.
$$

The last expression is midgap Shockley–Read–Hall recombination with equal lifetimes. The fixed densities of states are $N_C=N_V=10^{18}\,\mathrm{cm}^{-3}$. The Boltzmann approximation gives $n_i=N_C\exp[-E_g/(2V_T)]$.

Ideal selective contacts impose $p(0)=n(L)=N_0=10^{17}\,\mathrm{cm}^{-3}$, $J_n(0)=J_p(L)=0$, $\phi(0)=0$, and $\phi(L)=2V_T\ln(N_0/n_i)-V$. Delivered current is $-J_n-J_p$. The short-circuit band diagram references the hole contact Fermi level.

The single-absorber solver neglects explicit transport layers, mobile ions, hysteresis, doping, interface resistance and recombination, optical interference, radiative and Auger recombination, and degradation. The calculated efficiency is an illustrative model result. It has no experimental calibration and should not be used for record-efficiency or lifetime claims.

### Numerical method and diagnostics

Scharfetter–Gummel fluxes connect adjacent nodes. A damped, coupled Newton iteration solves Poisson and both continuity equations with analytic derivatives. Continuation reuses the nearest converged state. The browser solves the block tridiagonal Newton system by banded elimination with partial pivoting. Python uses `scipy.linalg.solve_banded`. Both require a small equation residual, spatially constant total current, and agreement with the integrated net generation, allowing for floating-point cancellation near the contacts. Nonconvergence raises an explicit error.

The sweep brackets open circuit and refines the voltage and maximum power on the generating branch. The browser uses bisection and golden-section search. Python uses Brent root finding and bounded scalar minimization. The curve includes the maximum-power point and a zero-current point at the refined open-circuit voltage.

- `metrics` gives Voc and Vmp in V, Jsc and Jmp in mA/cm², and FF and PCE in percent.
- `curve` contains `v` and `j`. The short-circuit `profile` contains position `x` in nm, potential `phi` in V, band edges `ec` and `ev` in eV and carrier densities `n` and `p` in cm⁻³.
- `current_error` is the largest current span across the film over all solved biases, in mA/cm². `balance_error` is the largest difference between spatially averaged delivered current and the integral of net generation in the same units. Compare both with `j_generation` and refine the mesh when needed.

### Reproduction

Run from the repository root after installing the corresponding dependencies.

```sh
node --test tests/drift.test.mjs
python -m unittest discover -s tests -p test_drift.py
python -c "from perovpilot.drift import simulate; print(simulate()['metrics'])"
```

| Cells | Voc (V) | Jsc (mA/cm²) | FF (%) | PCE (%) |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 1.197073 | 24.024714 | 85.2775 | 24.5252 |
| 200 | 1.197058 | 24.024724 | 85.2773 | 24.5249 |

These are numerical regression targets with the default inputs. Tests cover dark equilibrium, mirror symmetry, discrete Poisson residual, grid refinement, current balance, invalid inputs, and agreement between the browser and Python on two illuminated cases. Independent comparison with a calibrated device remains necessary for quantitative use.
