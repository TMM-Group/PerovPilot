"""Local SIMsalabim 5.37 adapter. Generate a fresh, typed input deck per run.

The client cannot supply paths, flags, executable names or input file text.
See docs/drift.md for conventions, differences from the web solver and units.
"""

import math
import os
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool

router = APIRouter()
_jobs = threading.BoundedSemaphore(2)
_VERSION = "5.37"
_ENGINES = {"simss": "SimSS", "zimt": "ZimT"}
_OUTPUT = {"simss": "JV.dat", "zimt": "tj.dat"}
_STEPS = 80


class Run(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)

    engine: Literal["simss", "zimt"]
    thickness_nm: float = Field(500, ge=100, le=1200)
    mobility: float = Field(10, ge=0.1, le=100)
    lifetime_ns: float = Field(100, ge=1, le=2000)
    generation: float = Field(3e21, ge=1e19, le=1e22)
    epsilon_r: float = Field(25, ge=5, le=80)
    bandgap_ev: float = Field(1.55, ge=1, le=2.3)
    temperature_k: float = Field(300, ge=250, le=350)
    htl_nm: float = Field(25, ge=5, le=200)
    etl_nm: float = Field(30, ge=5, le=200)
    htl_mu: float = Field(0.5, ge=0.001, le=100)
    etl_mu: float = Field(1, ge=0.001, le=100)
    htl_offset: float = Field(0.05, ge=-0.2, le=0.3)
    etl_offset: float = Field(0.05, ge=-0.2, le=0.3)
    trap_left: float = Field(1e10, ge=0, le=1e13)
    trap_right: float = Field(1e10, ge=0, le=1e13)
    ion_cm3: float = Field(5e15, ge=0, le=1e17)
    ion_diffusion: float = Field(1e-12, ge=1e-15, le=1e-8)
    scan_rate: float = Field(0.1, ge=0.001, le=10)
    vmax: float = Field(1.3, ge=0.2, le=2.5)


def executable(engine):
    root = os.environ.get("PEROVPILOT_SIMSALABIM")
    if not root:
        return None
    folder = Path(root).expanduser()
    if not folder.is_absolute():
        return None
    binary = folder / _ENGINES[engine] / (engine + (".exe" if os.name == "nt" else ""))
    return binary if binary.is_file() and os.access(binary, os.X_OK) else None


def available():
    return {engine: executable(engine) is not None for engine in _ENGINES}


def _file(title, values):
    # The parameter order is part of the 5.37 file format, as is the blank
    # separator after l3 (the upstream parser reads one record ahead).
    lines = [f"** {title}", f"** version: {_VERSION}"]
    for k, value in values.items():
        lines.append(f"{k} = {value} * PerovPilot")
        if k == "l3":
            lines.append("")
    return "\n".join(lines) + "\n"


def deck(p: Run):
    if p.generation * p.thickness_nm * 1e-7 * 1.602176634e-19 * p.bandgap_ev > 0.1:
        raise ValueError("Exceeds reference power")
    dynamic = p.engine == "zimt"
    vt = 8.617333262145e-5 * p.temperature_k
    # The reference device is mirrored to use SimSS's light JV convention
    # (cathode at x=0). Energy depths below vacuum are positive in SIMsalabim.
    ec = 4.0
    ev = ec + p.bandgap_ev
    etl_ec, htl_ev = ec + p.etl_offset, ev - p.htl_offset
    files = {}

    def layer(number, nm, cb, vb, mu, traps, donors=0, acceptors=0):
        pvk = number == 2
        ions = p.ion_cm3 * 1e6 if dynamic and pvk else 0
        tau = (p.lifetime_ns if pvk else 1000) * 1e-9
        capture = 1e-14  # m³/s
        values = dict(
            L=nm * 1e-9, eps_r=p.epsilon_r if pvk else 10,
            E_c=cb, E_v=vb, N_c=1e24, N_D=donors, N_A=acceptors,
            mu_n=mu * 1e-4, mu_p=mu * 1e-4, mobnDep=0, mobpDep=0, gamma_n=0, gamma_p=0,
            nu_int_n=1e3, nu_int_p=1e3, N_t_int=traps * 1e4, E_t_int=(ec + ev) / 2,
            intTrapFile="none", intTrapType=0, C_n_int=capture, C_p_int=capture,
            N_anion=ions, N_cation=ions, mu_anion=0,
            mu_cation=p.ion_diffusion * 1e-4 / vt if ions else 0, ionsMayEnter=int(bool(ions)),
            G_ehp=p.generation * 1e6 if pvk else 0, layerGen=int(pvk), nkLayer="none",
            fieldDepG=0, P0=0, a=1e-9, thermLengDist=2, k_f=1e6, k_direct=0,
            preLangevin=1, useLangevin=0, N_t_bulk=1 / (tau * capture),
            C_n_bulk=capture, C_p_bulk=capture, E_t_bulk=(cb + vb) / 2,
            bulkTrapFile="none", bulkTrapType=0,
        )
        files[f"L{number}.txt"] = _file(f"SIMsalabim layer {number}", values)

    layer(1, p.etl_nm, etl_ec, ev + 0.5, p.etl_mu, p.trap_right, donors=1e23)
    layer(2, p.thickness_nm, ec, ev, p.mobility, p.trap_left)
    layer(3, p.htl_nm, ec - 0.5, htl_ev, p.htl_mu, 0, acceptors=1e23)
    setup = dict(
        T=p.temperature_k, l1="L1.txt", l2="L2.txt", l3="L3.txt",
        leftElec=-1, W_L=etl_ec + vt * math.log(10), W_R=htl_ev - vt * math.log(10),
        S_n_L=-1, S_p_L=0, S_n_R=0, S_p_R=-1, R_shunt=-1, R_series=0,
    )
    if not dynamic:
        setup.update(G_frac=1)
    setup.update(
        genProfile="none", L_TCO=0, L_BE=1e-7, nkSubstrate="none", nkTCO="none",
        nkBE="none", spectrum="none", lambda_min=3e-7, lambda_max=9e-7,
        NP=200, tolPois=1e-6, maxDelV=10, maxItPois=2000, maxItSS=2000,
    )
    if dynamic:
        setup.update(maxItTrans=2000)
    setup.update(
        currDiffInt=2, tolCurr=1e-3, tolDens=1e-6, couplePC=4, minAcc=0.05,
        maxAcc=0.4, ignoreNegDens=1, convVar=1, failureMode=0, grad=2,
    )
    step = p.vmax / _STEPS
    if dynamic:
        setup.update(tolVint=1e-8)
        rows = ["t Vext G_frac Track"]
        for i in range(2 * _STEPS + 1):
            voltage = step * min(i, 2 * _STEPS - i)
            rows.append(f"{i * step / p.scan_rate:.12g} {voltage:.12g} 1 0")
        files["tVG.txt"] = "\n".join(rows) + "\n"
    else:
        setup.update(Vdist=1, preCond=0, Vpre=0, fixIons=0, Vscan=1, Vmin=0,
                     Vmax=p.vmax, Vstep=step, Vacc=-1, NJV=_STEPS + 1, untilVoc=1)
    setup.update(timeout=32, pauseAtEnd=0, autoTidy=0)
    if dynamic:
        setup.update(tVGFile="tVG.txt", tJFile=_OUTPUT[p.engine])
    else:
        setup.update(useExpData=0, expJV="none", fitMode="lin", fitThreshold=0.8,
                     JVFile=_OUTPUT[p.engine])
    setup.update(varFile="none", limitDigits=0, outputRatio=1)
    setup.update({"specialOutput": "none"} if dynamic else {"scParsFile": "scPars.txt"})
    setup.update(logFile="log.txt")
    files["simulation_setup.txt"] = _file(_ENGINES[p.engine], setup)
    return files


def parse_output(path, p):
    if path.stat().st_size > 2_000_000:
        raise ValueError("Output limit")
    with path.open(encoding="ascii") as stream:
        header = stream.readline().split()
        iv, ij = header.index("Vext"), header.index("Jext")
        it = header.index("t") if p.engine == "zimt" else None
        curve = []
        for line in stream:
            if not line.strip():
                continue
            row = line.split()
            v, j = float(row[iv]), -0.1 * float(row[ij])  # A/m² -> mA/cm², output positive
            i = len(curve)
            expected = min(i, 2 * _STEPS - i) * p.vmax / _STEPS
            if not math.isclose(v, expected, rel_tol=1e-5, abs_tol=1e-7) or not math.isfinite(j):
                raise ValueError("Invalid J-V output or skipped bias")
            item = {"v": expected, "j": j}
            if it is not None:
                t = float(row[it])
                if not math.isclose(t, i * p.vmax / _STEPS / p.scan_rate, rel_tol=1e-5):
                    raise ValueError("Unexpected time axis")
                item["t"] = t
            curve.append(item)
    if len(curve) < 2 or curve[0]["j"] <= 0:
        raise ValueError("Missing photovoltaic branch")
    if it is not None and len(curve) != 2 * _STEPS + 1:
        raise ValueError("Incomplete transient")
    if it is None and (len(curve) > _STEPS + 1 or (len(curve) < _STEPS + 1 and curve[-1]["j"] > 0)):
        raise ValueError("Incomplete simulation")
    result = {"model": f"SIMsalabim {_VERSION} · {_ENGINES[p.engine]}", "kind": p.engine,
              "curve": curve[:_STEPS + 1]}
    if it is not None:
        result["reverse"] = {"curve": curve[_STEPS:]}
    return result


def run(p):
    binary = executable(p.engine)
    if binary is None:
        raise HTTPException(503, f"Install SIMsalabim {_VERSION} and set PEROVPILOT_SIMSALABIM.")
    files = deck(p)
    if not _jobs.acquire(blocking=False):
        raise HTTPException(429, "Both external simulation slots are busy.")
    try:
        with tempfile.TemporaryDirectory(prefix="pp-sim-") as work:
            folder = Path(work)
            for name, contents in files.items():
                (folder / name).write_text(contents, encoding="ascii")
            env = {k: v for k, v in os.environ.items() if k.upper() in {"SYSTEMROOT", "WINDIR", "TEMP", "TMP"}}
            subprocess.run([str(binary), "simulation_setup.txt"], cwd=folder, env=env,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, check=True, timeout=36)
            return parse_output(folder / _OUTPUT[p.engine], p)
    finally:
        _jobs.release()


@router.post("/api/simsalabim")
async def external(request: Request):
    if request.headers.get("content-type", "").partition(";")[0].strip().lower() != "application/json":
        raise HTTPException(422, "Send application/json.")
    raw = bytearray()
    async for part in request.stream():
        if len(raw) + len(part) > 8192:
            raise HTTPException(422, "Parameter limit exceeded.")
        raw.extend(part)
    try:
        p = Run.model_validate_json(raw)
        return await run_in_threadpool(run, p)
    except (ValidationError, ValueError, IndexError, OSError, subprocess.SubprocessError):
        raise HTTPException(422, f"Check the stack inputs, SIMsalabim {_VERSION} binary and scan range. "
                                 "The run did not return a complete converged curve.") from None
