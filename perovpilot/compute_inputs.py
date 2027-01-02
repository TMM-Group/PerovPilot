"""Narrow local job protocol. Accept generated structures and a subset of VASP tags only."""

import math
import re
from pathlib import Path

import numpy as np
from fastapi import HTTPException

ELEMENTS = set("""
H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr
Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm
Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr
Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og
""".split())
NUMBER = re.compile(r"[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?")
FIXED_TAGS = {
    "GGA": {"PE"}, "ISPIN": {"1"}, "PREC": {"Accurate"}, "EDIFF": {"1E-8", "1E-7"},
    "ISMEAR": {"0"}, "SIGMA": {"0.05"}, "LASPH": {".TRUE."}, "LREAL": {".FALSE."},
    "KGAMMA": {".TRUE."}, "LMAXMIX": {"6"}, "IBRION": {"-1", "2", "6", "8"},
    "NSW": {"0", "1", "100"}, "ISIF": {"2", "3"}, "EDIFFG": {"-0.02"},
    "NFREE": {"2"}, "POTIM": {"0.015"}, "LEPSILON": {".TRUE."}, "LRPA": {".FALSE."},
    "NEDOS": {"2001"}, "LORBIT": {"11"}, "LOPTICS": {".TRUE."}, "CSHIFT": {"0.1"},
    "LCALCPOL": {".TRUE."}, "LSORBIT": {".TRUE."}, "ISYM": {"-1", "0"},
    "GGA_COMPAT": {".FALSE."}, "LHFCALC": {".TRUE."}, "HFSCREEN": {"0.2"},
    "AEXX": {"0.25"}, "ALGO": {"Damped"}, "TIME": {"0.4"}, "NELM": {"160"},
    "ADDGRID": {".TRUE."}, "LWAVE": {".FALSE."}, "LCHARG": {".TRUE.", ".FALSE."},
}


def require(condition, detail="Use unmodified PerovPilot inputs and check the selected profile."):
    if not condition:
        raise HTTPException(422, detail)


def number(token, lower=-1e4, upper=1e4):
    require(len(token) <= 36 and NUMBER.fullmatch(token))
    x = float(token)
    require(lower <= x <= upper)
    return x


def positive_int(token, maximum):
    require(re.fullmatch("[0-9]{1,6}", token) and 1 <= int(token) <= maximum)
    return int(token)


def structure(text):
    # Rebuild rather than trusting the POSCAR title/comments or a restart block.
    lines = text.strip("\r\n").splitlines()
    require(len(lines) >= 9 and lines[1] == "1.0", "Generate a Direct POSCAR with scale 1.0.")
    columns = [line.split() for line in lines[2:5]]
    require(all(len(row) == 3 for row in columns))
    lattice = np.array([[number(s) for s in row] for row in columns])
    require(np.linalg.det(lattice) > 0.01 and np.max(np.linalg.norm(np.linalg.inv(lattice), axis=0)) < 5,
            "Check the lattice volume and cell dimensions.")
    species = lines[5].split()
    require(1 <= len(species) <= 118 and set(species) <= ELEMENTS)
    counts = lines[6].split()
    require(len(counts) == len(species))
    total = sum(positive_int(c, 4096) for c in counts)
    selective = lines[7] == "Selective dynamics"
    start = 9 if selective else 8
    require(total <= 4096 and len(lines) == start + total and lines[start - 1] == "Direct",
            "Use a generated Direct POSCAR with at most 4096 sites.")
    rows = ["PerovPilot", "1.0", *(" ".join(v) for v in columns), " ".join(species), " ".join(counts)]
    if selective:
        rows.append("Selective dynamics")
    rows.append("Direct")
    seen = set()
    for line in lines[start:]:
        parts = line.split()
        require(len(parts) == (6 if selective else 3) and set(parts[3:]) <= {"T", "F"})
        site = tuple(round(number(x) * 1e8) % 100_000_000 for x in parts[:3])
        require(site not in seen, "Duplicate atom in the periodic cell.")
        seen.add(site)
        rows.append(" ".join(parts))
    return "\n".join(rows) + "\n", species, total, lattice


def vasp_settings(text, kpoints, total, lattice, soc):
    require(len(text) <= 4096)
    tags = {}
    for line in text.splitlines():
        if line.startswith("#"):
            continue
        name, sep, value = line.partition(" = ")
        require(sep and name not in tags)
        if name == "SYSTEM":
            require(re.fullmatch(r"[A-Za-z0-9 ]{1,512}", value))
        elif name == "ENCUT":
            number(value, 1, 2000)
        elif name == "NBANDS":
            positive_int(value, 10_000)
        elif name == "KSPACING":
            number(value, 0.01, 10)
        elif name == "MAGMOM":
            require(value == f"{3 * total}*0.0")
        elif name == "ICHARG":
            raise HTTPException(422, "Bands need a matching CHGCAR. Run that workflow manually.")
        else:
            require(value in FIXED_TAGS.get(name, ()))
        tags[name] = value
    require({"SYSTEM", "ENCUT", "PREC", "GGA", "EDIFF", "IBRION", "NSW", "LWAVE", "LCHARG"} <= tags.keys())
    require(("LSORBIT" in tags) == soc, "Select a matching VASP profile for SOC.")
    require(("KSPACING" in tags) == ("KGAMMA" in tags) == (kpoints is None),
            "Choose either a Gamma mesh or KSPACING.")
    result = {"INCAR": "".join(f"{key} = {value}\n" for key, value in tags.items())}
    if kpoints is None:
        spacing = float(tags["KSPACING"])
        mesh = [math.ceil(2 * math.pi * n / spacing) for n in np.linalg.norm(np.linalg.inv(lattice), axis=0)]
    else:
        lines = kpoints.splitlines()
        require(len(lines) == 5 and lines[:3] == ["PerovPilot bulk mesh", "0", "Gamma"]
                and lines[4] == "0 0 0" and len(lines[3].split()) == 3)
        mesh = [positive_int(x, 100) for x in lines[3].split()]
        result["KPOINTS"] = "PerovPilot bulk mesh\n0\nGamma\n" + " ".join(map(str, mesh)) + "\n0 0 0\n"
    require(max(mesh) <= 100 and math.prod(mesh) <= 100_000, "Reduce the k grid for a local run.")
    return result


def prepare(directory, inputs, profile):
    is_vasp = profile.engine == "vasp"
    require(set(inputs) in ({"POSCAR", "INCAR"}, {"POSCAR", "INCAR", "KPOINTS"}) if is_vasp
            else set(inputs) == {"POSCAR"})
    poscar, species, total, lattice = structure(inputs["POSCAR"])
    if profile.engine == "nep":
        # Fail before allocating a worker when the loaded crystal is outside the model.
        with Path(profile.model).open("rb") as model:
            header = model.readline(16_384).decode("ascii").split()
        require(len(header) >= 3 and header[1] == str(len(header) - 2) and set(header[2:]) <= ELEMENTS,
                "Check the element header of your local NEP model.")
        require(set(species) <= set(header[2:]), "The local NEP model does not cover every input element.")
    (directory / "POSCAR").write_text(poscar, encoding="ascii")
    if not is_vasp:
        return
    settings = vasp_settings(inputs["INCAR"], inputs.get("KPOINTS"), total, lattice, profile.soc)
    for name, text in settings.items():
        (directory / name).write_text(text, encoding="ascii")
    # Local element-to-file mapping only. VASP interprets potentials in POSCAR order.
    require(set(species) <= profile.potcars.keys(), "No configured POTCAR for one or more species.")
    with (directory / "POTCAR").open("xb") as dst:
        for symbol in species:
            path = Path(profile.potcars[symbol])
            require(path.is_file() and 0 < path.stat().st_size <= 32 * 1024**2,
                    "Check local POTCAR files.")
            # A pre-concatenated file would silently shift the potential of every following species.
            contents = path.read_bytes()
            matches = re.findall(rb"\bVRHFIN\s*=\s*([A-Z][a-z]?)\s*:", contents)
            require(matches == [symbol.encode("ascii")] and contents.endswith(b"\n"),
                    "Each POTCAR must contain one matching element (VRHFIN) and end in a newline.")
            dst.write(contents)
