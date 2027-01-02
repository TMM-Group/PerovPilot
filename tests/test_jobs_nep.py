"""Optional reference calculation. No fixture weights or downloads in the default test run."""

import hashlib
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from perovpilot import jobs, server

DIGEST = "8f70ac445fe63cef30d1b235d6b0ba3918f05fc8a057aeb6c81fc37ebb19443e"
ORIGIN = "http://127.0.0.1:8765"


@unittest.skipUnless(os.getenv("PEROVPILOT_TEST_SI_NEP"), "Optional Si NEP4 reference. See docs/compute.md")
class SiliconNEP(unittest.TestCase):
    def test_energy_and_force_derivative(self):
        model = Path(os.environ["PEROVPILOT_TEST_SI_NEP"]).resolve()
        self.assertEqual(hashlib.sha256(model.read_bytes()).hexdigest(), DIGEST)
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        config = root / "compute.json"
        config.touch(mode=0o600)
        profile = dict(id="si", engine="nep", label="Si NEP4", device="cpu", model=str(model),
                       python=os.environ["PEROVPILOT_TEST_PYTHON"], timeout_s=60)
        config.write_text(json.dumps({"directory": str(root), "profiles": [profile]}))
        with patch.dict(os.environ, PEROVPILOT_COMPUTE=str(config)):
            self.enterContext(patch.object(jobs, "manager", jobs.JobManager.load()))
        client = self.enterContext(TestClient(server.app, base_url=ORIGIN, headers={"Origin": ORIGIN}))

        def calculate(dx):
            lines = Path("examples/POSCAR-Si-NEP").read_text().splitlines()
            # Primitive diamond cell. Displace atom 1 by dx Å along Cartesian x.
            d = 0.002 + dx / 5.43
            lines[8] = f"{-d} {d} {d}"
            body = {"profile": "si", "files": {"POSCAR": "\n".join(lines)}, "confirmed": True}
            response = client.post("/api/jobs", json=body)
            self.assertEqual(response.status_code, 202, response.text)
            path = "/api/jobs/" + response.json()["id"]
            end = time.monotonic() + 65
            while time.monotonic() < end:
                state = client.get(path).json()
                if state["status"] != "running":
                    break
                time.sleep(0.05)
            self.assertEqual(state["status"], "completed", state)
            data = client.get(path + "/files/nep.json").json()
            self.assertEqual(data["model_sha256"], DIGEST)
            self.assertEqual(data["natoms"], 2)
            return data

        center = calculate(0)
        force = center["forces_eV_A"][0][0]
        self.assertAlmostEqual(center["energy_eV"], -9.250531318342, places=6)
        self.assertAlmostEqual(force, -0.1325460251, places=5)
        self.assertAlmostEqual(force + center["forces_eV_A"][1][0], 0.0, places=7)
        h = 1e-4
        numerical = (calculate(-h)["energy_eV"] - calculate(h)["energy_eV"]) / (2 * h)
        self.assertAlmostEqual(force, numerical, places=5)
        print(f"Si2 E = {center['energy_eV']:.10f} eV, Fx = {force:.10f}, -dE/dx = {numerical:.10f} eV/Å")
