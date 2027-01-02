"""Test the local compute boundary using only disposable mock VASP executables."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from fastapi import HTTPException
from fastapi.testclient import TestClient

from perovpilot import jobs, server, mlip_singlepoint
from perovpilot.compute_inputs import vasp_settings

URL = "http://127.0.0.1:8765"
STRUCTURE = Path("examples/POSCAR").read_text()
INCAR = """SYSTEM = CsPbI3 PBE static
GGA = PE
PREC = Accurate
ENCUT = 520
EDIFF = 1E-7
IBRION = -1
NSW = 0
LWAVE = .FALSE.
LCHARG = .TRUE.
"""
MESH = "PerovPilot bulk mesh\n0\nGamma\n6 6 6\n0 0 0\n"
FILES = dict(POSCAR=STRUCTURE, INCAR=INCAR, KPOINTS=MESH)
PAYLOAD = dict(files=FILES, profile="lab", confirmed=True)


def wait(client, url, seconds=6):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        response = client.get(url)
        if response.json()["status"] != "running":
            return response.json()
        time.sleep(0.03)
    raise AssertionError("Job did not finish")


@unittest.skipUnless(os.name == "posix", "Job supervisor needs POSIX process groups")
class LocalJob(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.script = self.root / "lab.py"
        self.config = self.root / "compute.json"
        self.config.touch(mode=0o600)
        self.outputs = self.root / "jobs"
        self.outputs.mkdir(mode=0o700)
        self.profile = dict(
            id="lab", label="Lab CPU", engine="vasp", device="cpu", timeout_s=5,
            command=[sys.executable, "-I", str(self.script)],
            potcars={s: str(self.root / s) for s in ("Cs", "Pb", "I")})
        for s, p in self.profile["potcars"].items():
            Path(p).write_text(f"VRHFIN ={s}:demo\n")
        self.enterContext(patch.dict(os.environ, PEROVPILOT_COMPUTE=str(self.config),
                                     DEEPSEEK_API_KEY="neverpass"))
        self.write()
        self.enterContext(patch.object(jobs, "manager", jobs.JobManager.load()))
        self.client = self.enterContext(TestClient(server.app, base_url=URL, headers={"Origin": URL}))

    def write(self):
        self.config.write_text(json.dumps({"directory": str(self.outputs), "profiles": [self.profile]}))

    def start(self, code):
        self.script.write_text(code)
        response = self.client.post("/api/jobs", json=PAYLOAD)
        self.assertEqual(response.status_code, 202, response.text)
        self.assertRegex(response.json()["id"], r"^[a-f0-9]{32}$")
        self.assertEqual(response.json()["status"], "running")
        return "/api/jobs/" + response.json()["id"]

    def test_private_config_and_explicit_opt_in(self):
        health = self.client.get("/api/health")
        info = health.json()["compute"]
        self.assertEqual(info["profiles"][0]["device"], "cpu")
        for private in ("command", "potcars", "neverpass", str(self.root)):
            self.assertNotIn(private, health.text)
        self.config.chmod(0o644)
        self.assertTrue(jobs.JobManager.load().error)
        self.config.chmod(0o600)
        self.profile["command"] = ["vasp_std"]
        self.write()
        self.assertTrue(jobs.JobManager.load().error)
        self.profile["command"] = [sys.executable]
        self.outputs.chmod(0o755)
        self.write()
        self.assertTrue(jobs.JobManager.load().error)
        with patch.dict(os.environ, PEROVPILOT_COMPUTE=""):
            jobs.manager = jobs.JobManager.load()
        self.assertEqual(jobs.manager.inventory(), {"profiles": [], "error": False})
        self.assertEqual(self.client.post("/api/jobs", json=PAYLOAD).status_code, 503)

    def test_origin_and_input_restrictions(self):
        for headers in [{"Origin": "http://localhost:5173"}, {"Origin": "null"},
                        {"Sec-Fetch-Site": "same-site"}, {"Origin": "https://example.com"}]:
            self.assertEqual(self.client.post("/api/jobs", headers=headers, json=PAYLOAD).status_code, 403)
        invalid = [
            {"profile": "unknown"}, {"confirmed": False}, {"confirmed": 1},
            {"command": ["test"]}, {"files": {"POSCAR": STRUCTURE}},
        ]
        for changes in [{"POSCAR": STRUCTURE + "bad"},
                        {"POSCAR": STRUCTURE.replace("Cs Pb I", "../Cs Pb I")},
                        {"POSCAR": STRUCTURE.replace("Cs Pb I", "H Pb I")},
                        {"POSCAR": STRUCTURE.replace("6.30", "1.0e500")},
                        {"POSCAR": STRUCTURE.replace("0.5 0.5 0.5", "1 1 1")},
                        {"INCAR": INCAR + "INCLUDE = ../private\n"},
                        {"INCAR": INCAR + "LSORBIT = .TRUE.\n"},
                        {"INCAR": INCAR + "ICHARG = 11\n"},
                        {"INCAR": INCAR + "LREAL = .FALSE.; SYSTEM = file\n"},
                        {"KPOINTS": MESH.replace("6 6 6", "100 100 100")},
                        {"KPOINTS": MESH + "bad"}, {"POTCAR": "forbidden"}]:
            invalid.append({"files": {**FILES, **changes}})
        for mutation in invalid:
            with self.subTest(mutation=mutation):
                self.assertEqual(self.client.post("/api/jobs", json={**PAYLOAD, **mutation}).status_code, 422)
        self.assertEqual(self.client.post("/api/jobs", json={"x": "y" * 1024**2}).status_code, 413)
        self.assertEqual(list(self.outputs.iterdir()), [])

    @unittest.skipUnless(shutil.which("node"), "Node needed to generate browser presets")
    def test_generated_vasp_profiles(self):
        script = """
        import { vaspInputs, examplePOSCAR } from './src/atom.js'
        import { vaspModes } from './src/vaspModes.js'
        const modes = Object.keys(vaspModes).filter(mode=>mode!=='bands')
        console.log(JSON.stringify(modes.flatMap(mode=>['mesh','spacing'].map(sampling=>
          [mode,vaspInputs(examplePOSCAR,{mode,sampling,nbands:64})]))))
        """
        drafts = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script]))
        for mode, files in drafts:
            with self.subTest(mode=mode):
                settings = vasp_settings(files["INCAR"], files.get("KPOINTS"), 5, 6.3 * np.eye(3), mode == "soc")
                self.assertIn("INCAR", settings)

    def test_concatenated_potential_rejected(self):
        Path(self.profile["potcars"]["Cs"]).write_text("VRHFIN = Cs:demo\nVRHFIN = I:demo\n")
        self.assertEqual(self.client.post("/api/jobs", json=PAYLOAD).status_code, 422)
        self.assertEqual(list(self.outputs.iterdir()), [])

    def test_process_inputs_results_and_private_files(self):
        url = self.start("""
from pathlib import Path
import os
assert "DEEPSEEK_API_KEY" not in os.environ
assert os.environ["CUDA_VISIBLE_DEVICES"] == ""
assert Path("POTCAR").read_text().splitlines() == ["VRHFIN =Cs:demo","VRHFIN =Pb:demo","VRHFIN =I:demo"]
Path("OUTCAR").write_bytes(b"result")
Path("CONTCAR").symlink_to("POTCAR")
os.link("POTCAR","DOSCAR")
with open("vasprun.xml", "wb") as f:
    f.truncate(129 * 1024**2)
""")
        job = wait(self.client, url)
        self.assertEqual(job["status"], "completed")
        self.assertEqual(job["files"], ["OUTCAR"])
        self.assertEqual(job["skipped"], ["vasprun.xml"])
        for name in ("POTCAR", "run.log", "CONTCAR", "DOSCAR", "vasprun.xml"):
            self.assertEqual(self.client.get(url + "/files/" + name).status_code, 404)
        self.assertEqual(self.client.get(url + "/files/OUTCAR").content, b"result")
        output = self.outputs / job["id"] / "OUTCAR"
        output.unlink()
        output.symlink_to("POTCAR")
        self.assertEqual(self.client.get(url + "/files/OUTCAR").status_code, 404)

    def test_failure_busy_cancel_timeout(self):
        url = self.start('raise RuntimeError("private error")')
        job = wait(self.client, url)
        self.assertEqual(job["status"], "failed")
        self.assertNotIn("private error", str(job))
        url = self.start("import time; time.sleep(40)")
        self.assertEqual(self.client.post("/api/jobs", json=PAYLOAD).status_code, 409)
        self.client.post(url + "/cancel", json={})
        self.assertEqual(wait(self.client, url)["status"], "cancelled")
        jobs.manager.profiles["lab"].timeout_s = 1
        url = self.start("import time; time.sleep(40)")
        self.assertEqual(wait(self.client, url)["status"], "timeout")
        self.assertEqual(self.client.get("/api/jobs/unknown").status_code, 404)

    def test_nep_coverage_before_launch(self):
        model = self.root / "nep.txt"
        model.write_text("nep4 1 Si\n")
        self.profile = dict(id="nep", label="Si", engine="nep", model=str(model),
                            python=sys.executable, device="cpu")
        self.write()
        jobs.manager = jobs.JobManager.load()
        payload = {"profile": "nep", "confirmed": True, "files": {"POSCAR": STRUCTURE}}
        with patch.object(subprocess, "Popen") as launch:
            response = self.client.post("/api/jobs", json=payload)
            self.assertEqual(response.status_code, 422)
            self.assertIn("input element", response.text)
            launch.assert_not_called()

    def test_mace_profile_keeps_model_and_interpreter_on_server(self):
        model = self.root / "trained.model"
        model.touch()
        self.profile = dict(id="mace", label="MACE", engine="mace", model=str(model),
                            python=sys.executable, device="gpu")
        self.write()
        profile = jobs.JobManager.load().profiles["mace"]
        self.assertEqual(profile.argv()[-3:], ["mace", "gpu", str(model)])
        with self.assertRaises(HTTPException):
            jobs.prepare(self.outputs, FILES, profile)
        with patch.dict(sys.modules, {"mace.calculators": unittest.mock.Mock()}) as modules:
            mlip_singlepoint.calculator("mace", "gpu", str(model))
            modules["mace.calculators"].MACECalculator.assert_called_once_with(
                model_paths=[str(model)], device="cuda")
