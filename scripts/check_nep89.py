"""Compare the browser NEP89 evaluator with ASE and Calorine CPUNEP.

Run with Python 3.11+, ASE, Calorine 4.1 and Node.js 20+:
    python scripts/check_nep89.py /path/to/nep89_20250409.txt
The original GPUMD v4.9 model is required. No files are downloaded.
"""

import argparse
import hashlib
import json
import subprocess
import tempfile
from contextlib import chdir
from pathlib import Path

import numpy as np
from ase import Atoms
from calorine.calculators import CPUNEP


MODEL_SHA256 = "75168ece02e840e4a32644f982b78d43cba697f5b64b4c8134ab66c7a8c28be1"
MODULE = Path(__file__).resolve().parents[1] / "src" / "nep89.js"
NODE = """
import { readFileSync } from 'node:fs'
const { loadNEP } = await import(process.argv[1])
const model = loadNEP(readFileSync(process.argv[2], 'utf8'))
const results = JSON.parse(readFileSync(0, 'utf8')).map(args => {
  const { energy, forces } = model.evaluate(...args)
  return {energy, forces: Array.from(forces, row => Array.from(row))}
})
console.log(JSON.stringify(results))
"""


def structures():
    # Distort the high-symmetry cells so that a zero force cannot pass the check.
    yield Atoms("Si2", pbc=True, cell=(1 - np.eye(3)) * 2.715,
                scaled_positions=[[-.002, .002, .002], [.25, .25, .25]])
    yield Atoms("CsPbI3", pbc=True, cell=[6.3] * 3,
                scaled_positions=[[.01, .02, -.01], [.5, .49, .54], [.5, .5, 0],
                                  [0, .51, .5], [.5, 0, .5]])
    yield Atoms("BaTiO3", pbc=True, cell=[[4.02, .12, .15], [.04, 3.94, -.06], [-.04, .27, 4.03]],
                scaled_positions=[[.006, -.039, .012], [.523, .518, .537], [.498, .493, .003],
                                  [-.009, .543, .524], [.464, -.003, .512]])
    # Probe the switching and unswitched regions of short-range ZBL repulsion.
    for symbol, distance in [("C", 1.45), ("H", .8)]:
        yield Atoms(symbol * 2, pbc=True, cell=[15.] * 3,
                    positions=[[0, 0, 0], [0, .6 * distance, .8 * distance]])


def compare(model):
    if hashlib.sha256(model.read_bytes()).hexdigest() != MODEL_SHA256:
        raise SystemExit("Expected unmodified GPUMD v4.9 NEP89 (20250409) weights.")
    cells = list(structures())
    inputs = [[a.cell.tolist(), a.get_chemical_symbols(), a.get_scaled_positions(wrap=False).tolist()]
              for a in cells]
    output = subprocess.run(["node", "--input-type=module", "-e", NODE, MODULE.as_uri(), str(model)],
                            input=json.dumps(inputs), text=True, stdout=subprocess.PIPE,
                            timeout=90, check=True)
    calc = CPUNEP(str(model))
    for atoms, result in zip(cells, json.loads(output.stdout), strict=True):
        atoms.calc = calc
        energy, forces = atoms.get_potential_energy(), atoms.get_forces()
        name = atoms.get_chemical_formula(mode="reduce")
        delta = np.asarray(result["forces"], dtype=float) - forces
        print(f"{name:8}  |ΔE| = {abs(result['energy'] - energy):.3e} eV"
              f"  max |ΔF component| = {np.max(np.abs(delta)):.3e} eV/Å")
        np.testing.assert_allclose(result["energy"], energy, atol=1e-7, rtol=0, err_msg=name)
        np.testing.assert_allclose(result["forces"], forces, atol=1e-6, rtol=0, err_msg=name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    path = parser.parse_args().weights.expanduser().resolve()
    with tempfile.TemporaryDirectory() as work, chdir(work):
        compare(path)
