# Device · one-dimensional steady-state drift–diffusion

Use Device to isolate the effect of transport and bulk recombination in an idealized photovoltaic absorber. The browser runs [solveDD](../src/drift.js) offline. The [Python reference](../perovpilot/drift.py) solves the same equations with NumPy and SciPy. Both use a self-consistent finite-volume model. No external simulator or API key is needed.

## Inputs and units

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

## Equations and boundary conditions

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

The solver neglects explicit transport layers, mobile ions, hysteresis, doping, interface resistance and recombination, optical interference, radiative and Auger recombination, and degradation. The calculated efficiency is an illustrative model result. It has no experimental calibration and should not be used for record-efficiency or lifetime claims.

## Numerical method and diagnostics

Scharfetter–Gummel fluxes connect adjacent nodes. A damped, coupled Newton iteration solves Poisson and both continuity equations with analytic derivatives. Continuation reuses the nearest converged state. The browser solves the block tridiagonal Newton system by banded elimination with partial pivoting. Python uses `scipy.linalg.solve_banded`. Both require a small equation residual, spatially constant total current, and agreement with the integrated net generation, allowing for floating-point cancellation near the contacts. Nonconvergence raises an explicit error.

The sweep brackets open circuit and refines the voltage and maximum power on the generating branch. The browser uses bisection and golden-section search. Python uses Brent root finding and bounded scalar minimization. The curve includes the maximum-power point and a zero-current point at the refined open-circuit voltage.

- `metrics` gives Voc and Vmp in V, Jsc and Jmp in mA/cm², and FF and PCE in percent.
- `curve` contains `v` and `j`. The short-circuit `profile` contains position `x` in nm, potential `phi` in V, band edges `ec` and `ev` in eV and carrier densities `n` and `p` in cm⁻³.
- `current_error` is the largest current span across the film over all solved biases, in mA/cm². `balance_error` is the largest difference between spatially averaged delivered current and the integral of net generation in the same units. Compare both with `j_generation` and refine the mesh when needed.

## Reproduction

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
