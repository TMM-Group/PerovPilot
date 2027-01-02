"""Standalone ASE worker run by an optional MLIP environment, never the web process."""

import hashlib
import json
import math
import sys
from pathlib import Path


def calculator(engine, device, model):
    if engine == "nep" and device == "cpu":
        from calorine.calculators import CPUNEP
        return CPUNEP(model)
    if engine == "mace" and device in {"cpu", "gpu"}:
        from mace.calculators import MACECalculator
        return MACECalculator(model_paths=[model], device="cuda" if device == "gpu" else "cpu")
    raise ValueError("Unsupported MLIP profile")


def singlepoint(atoms):
    energy = float(atoms.get_potential_energy())
    forces = atoms.get_forces(apply_constraint=False)
    if forces.shape != (len(atoms), 3):
        raise ValueError("Expected one force vector per site")
    return dict(natoms=len(atoms), formula=atoms.get_chemical_formula(), energy_eV=energy,
                forces_eV_A=forces.tolist(), max_force_eV_A=max(map(math.hypot, *forces.T)))


def main(engine, device, model):
    from ase.io import read
    atoms = read("POSCAR", format="vasp")
    with open(model, "rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    atoms.calc = calculator(engine, device, model)
    result = dict(engine=engine, device=device, model_sha256=digest, **singlepoint(atoms))
    Path(f"{engine}.json").write_text(json.dumps(result, allow_nan=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:])
