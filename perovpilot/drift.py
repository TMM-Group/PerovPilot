"""One-dimensional steady-state photovoltaic drift-diffusion reference model.

Homogeneous intrinsic absorber, ideal selective contacts, equal mobilities and
midgap SRH lifetimes, uniform generation. See docs/drift.md for the conventions.
"""

from dataclasses import dataclass
from numbers import Real

import numpy as np
from scipy.constants import Boltzmann, elementary_charge as Q, epsilon_0
from scipy.linalg import solve_banded
from scipy.optimize import brentq, minimize_scalar
from scipy.special import exprel

CONTACT = 1e17  # Majority carrier density at the collecting contact [cm^-3]
DOS = 1e18  # Effective band-edge densities of states [cm^-3]
PIN = 100.0  # Reference incident power density [mW/cm^2]


def _bernoulli(x):
    """B(x) = x / (exp(x)-1), with its derivative near the removable pole."""
    b = 1.0 / exprel(x)
    small = np.abs(x) < 1e-5
    d = b * ((1.0 - b) / np.where(small, 1.0, x) - 1.0)
    return b, np.where(small, -0.5 + x / 6.0, d)


@dataclass
class _Point:
    state: np.ndarray
    j: float
    current_error: float
    balance_error: float


class _Absorber:
    """Scaled unknowns are (phi / Vt, n / CONTACT, p / CONTACT), x / film thickness."""

    def __init__(self, thickness_nm, mobility, lifetime_ns, generation,
                 epsilon_r, bandgap_ev, temperature_k, cells):
        length = thickness_nm * 1e-7  # cm
        self.vt = Boltzmann * temperature_k / Q
        self.ni = DOS / CONTACT * np.exp(-bandgap_ev / (2 * self.vt))
        self.built = -2 * np.log(self.ni)
        rate = mobility * self.vt / length**2
        self.charge = Q * CONTACT * length**2 / (epsilon_r * epsilon_0 / 100 * self.vt)
        self.g = generation / CONTACT / rate
        self.k = 1.0 / (rate * lifetime_ns * 1e-9)
        self.scale = Q * CONTACT * rate * length * 1e3  # mA/cm^2
        self.x = np.linspace(0, 1, cells + 1)
        self.h = 1.0 / cells
        self.weights = np.full(cells + 1, self.h)
        self.weights[[0, -1]] *= 0.5
        # Matrix rows and columns for a tridiagonal sequence of 3x3 blocks.
        idx = np.arange((cells + 1) * 3)
        self.rows = idx.reshape(-1, 3, 1)
        self.cols = idx.reshape(-1, 1, 3)

    def _step(self, residual, djn, djp, f, b, rn, rp):
        """Analytic Newton step. Neighbor blocks are derivatives of edge fluxes."""
        h = self.h
        diag = np.zeros((len(self.x), 3, 3))
        hi = np.zeros((len(self.x) - 1, 3, 3))
        lo = np.zeros_like(hi)
        diag[:, 0, 0] = -2 / h
        diag[:, 0, 1] = -self.charge * h
        diag[:, 0, 2] = self.charge * h
        hi[:, 0, 0] = lo[:, 0, 0] = 1 / h
        diag[:, 1:, 1] = (-self.weights * rn)[:, None]
        diag[:, 1:, 2] = (-self.weights * rp)[:, None]
        hi[:, 1, 0] = lo[:, 1, 0] = djn
        hi[:, 2, 0] = lo[:, 2, 0] = -djp
        hi[:, 1, 1] = lo[:, 2, 2] = f / h
        hi[:, 2, 2] = lo[:, 1, 1] = b / h
        diag[:-1, 1:, :] -= lo[:, 1:, :]
        diag[1:, 1:, :] -= hi[:, 1:, :]
        # Prescribed potential at both contacts, p at the left, n at the right.
        diag[0, [0, 2]] = np.eye(3)[[0, 2]]
        hi[0, [0, 2]] = 0
        diag[-1, :2] = np.eye(3)[:2]
        lo[-1, :2] = 0
        i, j = self.rows, self.cols
        matrix = np.zeros((11, residual.size))
        matrix[i - j + 5, j] = diag
        matrix[i[:-1] - j[1:] + 5, j[1:]] = hi
        matrix[i[1:] - j[:-1] + 5, j[:-1]] = lo
        update = solve_banded((5, 5), matrix, -residual.ravel(), overwrite_ab=True)
        return update.reshape(residual.shape)

    def solve(self, voltage, previous=None):
        target = self.built - voltage / self.vt
        if previous is None:
            psi = self.x * self.built
            state = np.column_stack((psi, np.exp(psi - self.built), np.exp(-psi)))
        else:
            state = previous.state.copy()
        state[:, 0] += self.x * (target - state[-1, 0])
        h = self.h
        # A potential difference near the right contact loses up to O(eps*Vbi/Vt).
        # Account for that loss in the edge-current test at low light.
        roundoff = np.finfo(float).eps * max(1.0, self.built) / h
        tolerance = max(1e-6 * self.g, 3.0 * roundoff)
        for _ in range(50):
            psi, n, p = state.T
            d = np.diff(psi)
            f, df = _bernoulli(d)
            b, db = _bernoulli(-d)
            # Scharfetter-Gummel fluxes on edges, conventional current signs.
            jn = (n[1:] * f - n[:-1] * b) / h
            jp = (p[:-1] * f - p[1:] * b) / h
            denom = n + p + 2 * self.ni
            r = self.k * (n * p - self.ni**2) / denom
            net = (self.g - r) * self.weights
            residual = np.zeros_like(state)
            residual[1:-1, 0] = np.diff(d) / h - h * self.charge * (n - p)[1:-1]
            # Zero minority current at the contacts is the natural boundary term.
            residual[:, 1:] = net[:, None]
            residual[:-1, 1] += jn
            residual[1:, 1] -= jn
            residual[:-1, 2] -= jp
            residual[1:, 2] += jp
            residual[0, 0], residual[-1, 0] = psi[0], psi[-1] - target
            residual[-1, 1], residual[0, 2] = n[-1] - 1, p[0] - 1
            # Both the spatial spread and the global generation balance must pass.
            output = -(jn + jp)
            spread = np.ptp(output)
            mean = np.mean(output)
            balance = abs(mean - net.sum())
            if (np.max(np.abs(residual)) < 2e-11
                    and spread <= tolerance
                    and balance <= max(1e-6 * self.g, 5e-14)):
                return _Point(state, float(mean * self.scale),
                              float(spread * self.scale), float(balance * self.scale))

            djn = (n[1:] * df + n[:-1] * db) / h
            djp = (p[:-1] * df + p[1:] * db) / h
            rn = self.k * ((p + self.ni) / denom)**2
            rp = self.k * ((n + self.ni) / denom)**2
            step = self._step(residual, djn, djp, f, b, rn, rp)
            # Limit the potential update to three thermal voltages per iteration.
            state += step / max(1.0, np.max(np.abs(step[:, 0])) / 3)
            state[:, 1:] = np.maximum(state[:, 1:], 1e-65)
        raise RuntimeError(f"Drift-diffusion solver did not converge at {voltage:.5g} V")


def _bounded(name, value, minimum, maximum):
    if (isinstance(value, bool) or not isinstance(value, Real)
            or not minimum <= value <= maximum):
        raise ValueError(f"{name} must be a finite number in [{minimum:g}, {maximum:g}]")


def simulate(thickness_nm=500, mobility=10, lifetime_ns=100, generation=3e21,
             epsilon_r=25, bandgap_ev=1.55, temperature_k=300, *, cells=100):
    """Return illuminated positive-power J-V, metrics and short-circuit profile.

    mu in cm²/V/s; generation in cm⁻³/s. Voltage in V; current in mA/cm²;
    FF and PCE in percent, PCE referenced to 100 mW/cm². x in nm, densities
    in cm⁻³. Raises ValueError for invalid input and RuntimeError on failure.
    """
    _bounded("thickness_nm", thickness_nm, 100, 1200)
    _bounded("mobility", mobility, 0.1, 100)
    _bounded("lifetime_ns", lifetime_ns, 1, 2000)
    _bounded("generation", generation, 1e19, 1e22)
    _bounded("epsilon_r", epsilon_r, 5, 80)
    _bounded("bandgap_ev", bandgap_ev, 1.0, 2.3)
    _bounded("temperature_k", temperature_k, 250, 350)
    if type(cells) is not int or not 40 <= cells <= 400:
        raise ValueError("cells must be an integer in [40, 400]")
    if generation * thickness_nm * 1e-7 * Q * bandgap_ev > PIN * 1e-3:
        raise ValueError("Generation exceeds the 100 mW/cm² incident power budget. "
                         "Reduce generation or film thickness.")

    film = _Absorber(thickness_nm, mobility, lifetime_ns, generation, epsilon_r,
                     bandgap_ev, temperature_k, cells)
    points = {}

    def current(v):
        if v not in points:
            nearest = min(points, key=lambda x: abs(x - v)) if points else None
            points[v] = film.solve(v, points.get(nearest))
        return points[v].j

    jsc = current(0.0)
    if jsc <= 0:
        raise RuntimeError("No photovoltaic output at short circuit")
    grid = [0.0]
    for voltage in np.linspace(0.0, bandgap_ev, 81)[1:]:
        if current(voltage) <= 0:
            voc = brentq(current, grid[-1], voltage, xtol=1e-8)
            break
        grid.append(float(voltage))
    else:
        raise RuntimeError("No open-circuit crossing below the bandgap voltage")

    grid.append(voc)
    peak = int(np.argmax([v * current(v) for v in grid]))
    bounds = (grid[max(0, peak - 1)], grid[min(len(grid) - 1, peak + 1)])
    result = minimize_scalar(lambda v: -v * current(v), bounds=bounds,
                             method="bounded", options={"xatol": 1e-7})
    if not result.success:
        raise RuntimeError("Peak power search did not converge")
    vmp = float(result.x)
    jmp = current(vmp)
    peak_power = jmp * vmp
    profile = []
    for x, (psi, n, p) in zip(film.x, points[0.0].state):
        phi = float(psi * film.vt)
        ev = -film.vt * np.log(DOS / CONTACT) - phi
        profile.append({"x": float(x * thickness_nm), "phi": phi,
                        "n": float(n * CONTACT), "p": float(p * CONTACT),
                        "ec": float(ev + bandgap_ev), "ev": float(ev)})
    return {
        "model": "1D Poisson–drift–diffusion, ideal selective contacts, SRH",
        "curve": [{"v": float(v), "j": 0.0 if v == voc else current(v)}
                  for v in sorted(set(grid + [vmp]))],
        "metrics": {"voc": float(voc), "jsc": jsc, "vmp": vmp, "jmp": jmp,
                    "ff": 100 * peak_power / (voc * jsc), "pce": 100 * peak_power / PIN},
        "profile": profile,
        "profile_voltage": 0.0,
        "built_in_v": float(film.built * film.vt),
        "input_power_mw_cm2": PIN,
        "j_generation": float(film.g * film.scale),
        "current_error": max(pt.current_error for pt in points.values()),
        "balance_error": max(pt.balance_error for pt in points.values()),
    }
