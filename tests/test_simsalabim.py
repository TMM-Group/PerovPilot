import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from perovpilot import simsalabim as sim
from perovpilot.server import app


def values(inputs):
    return {line.split(" = ")[0]: line.split(" = ")[1].split()[0]
            for line in inputs.splitlines() if " = " in line}


class Simsalabim(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"PEROVPILOT_SIMSALABIM": ""}))
        self.client = self.enterContext(TestClient(app))

    def test_geometry_units_and_orientation(self):
        deck = sim.deck(sim.Run(engine="zimt", trap_left=2e10, trap_right=4e10))
        etl, pvk, htl = [values(deck[f"L{i}.txt"]) for i in (1, 2, 3)]
        self.assertAlmostEqual(float(etl["L"]), 30e-9)
        self.assertAlmostEqual(float(htl["L"]), 25e-9)
        self.assertAlmostEqual(float(pvk["mu_n"]), 1e-3)
        self.assertAlmostEqual(float(pvk["G_ehp"]) / 1e27, 3)
        self.assertAlmostEqual(float(pvk["N_cation"]) / 1e21, 5)
        self.assertAlmostEqual(float(pvk["N_anion"]), float(pvk["N_cation"]))
        self.assertAlmostEqual(float(pvk["N_t_bulk"]) / 1e21, 1)
        self.assertEqual(float(etl["N_t_int"]), 4e14)
        self.assertEqual(float(pvk["N_t_int"]), 2e14)
        self.assertEqual(float(htl["N_t_int"]), 0)
        self.assertIn("** version: 5.37", deck["simulation_setup.txt"])
        rows = deck["tVG.txt"].splitlines()
        self.assertEqual(rows[0], "t Vext G_frac Track")
        self.assertEqual(rows[1], "0 0 1 0")
        self.assertEqual(rows[81], "13 1.3 1 0")
        self.assertEqual(rows[-1], "26 0 1 0")
        self.assertNotIn("tVG.txt", sim.deck(sim.Run(engine="simss")))

    def test_unavailable_and_invalid_input(self):
        self.assertEqual(self.client.post("/api/simsalabim", json={"engine": "simss"}).status_code, 503)
        for bad in [{"engine": "arbitrary"}, {"engine": "zimt", "scan_rate": 0},
                    {"engine": "simss", "cmd": "example"}, {"engine": "simss", "vmax": True}]:
            self.assertEqual(self.client.post("/api/simsalabim", json=bad).status_code, 422)

    def test_isolated_subprocess_and_unit_conversion(self):
        def fake(argv, **kw):
            self.assertEqual(argv, ["/trusted/simss", "simulation_setup.txt"])
            self.assertNotIn("KIMI_API_KEY", kw["env"])
            folder = kw["cwd"]
            self.assertTrue((folder / "L2.txt").exists())
            self.folder = folder
            (folder / "JV.dat").write_text("Vext Jext errJ\n0 -240 0\n0.01625 5 0\n")

        with patch.object(sim, "executable", return_value=Path("/trusted/simss")), \
                patch.dict(os.environ, KIMI_API_KEY="unavailable-to-simulator"), \
                patch.object(subprocess, "run", side_effect=fake):
            response = self.client.post("/api/simsalabim", json={"engine": "simss"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["curve"][0]["j"], 24)
        self.assertFalse(self.folder.exists())

    def test_transient_time_and_skipped_point_checks(self):
        p = sim.Run(engine="zimt")
        rows = sim.deck(p)["tVG.txt"].splitlines()[1:]
        lines = ["t Vext Jext errJ"] + [" ".join(row.split()[:2]) + " -240 0" for row in rows]
        with tempfile.TemporaryDirectory() as work:
            path = Path(work) / "tj.dat"
            path.write_text("\n".join(lines))
            result = sim.parse_output(path, p)
            self.assertEqual(result["reverse"]["curve"][0]["v"], 1.3)
            self.assertEqual(result["reverse"]["curve"][-1]["t"], 26)
            del lines[20]
            path.write_text("\n".join(lines))
            with self.assertRaises(ValueError):
                sim.parse_output(path, p)

    def test_failure_is_explicit(self):
        with patch.object(sim, "executable", return_value=Path("/trusted/zimt")), \
                patch.object(subprocess, "run", side_effect=subprocess.TimeoutExpired("private", 36)):
            response = self.client.post("/api/simsalabim", json={"engine": "zimt"})
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("private", response.text)


@unittest.skipUnless(os.environ.get("PEROVPILOT_SIMSALABIM"), "Set the SIMsalabim root for binary tests")
class NativeSimsalabim(unittest.TestCase):
    def setUp(self):
        # The HTTP service discards binary output. Show it only when a native
        # test fails, so version mismatches and convergence issues can be diagnosed.
        native = subprocess.run

        def run_with_diagnostics(*args, **kwargs):
            kwargs.update(stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            try:
                return native(*args, **kwargs)
            except subprocess.CalledProcessError as err:
                self.fail(err.stdout[-1800:].decode(errors="replace"))

        self.enterContext(patch.object(subprocess, "run", side_effect=run_with_diagnostics))

    def test_simss(self):
        s = sim.run(sim.Run(engine="simss"))
        self.assertGreater(s["curve"][0]["j"], 0)
        self.assertLessEqual(s["curve"][-1]["j"], 0)

    def test_zimt(self):
        s = sim.run(sim.Run(engine="zimt"))
        self.assertEqual(len(s["curve"]), 81)
        self.assertEqual(len(s["reverse"]["curve"]), 81)
        self.assertGreater(s["curve"][0]["j"], 0)
        self.assertLess(s["curve"][-1]["j"], 0)
        self.assertGreater(s["reverse"]["curve"][-1]["j"], 0)
