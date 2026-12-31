"""Loopback API and isolation checks. All model calls are mocked."""
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from perovpilot import server


def pdf(text=None, count=1):
    writer = PdfWriter()
    for _ in range(count):
        page = writer.add_blank_page(width=400, height=400)
        if text:
            font = DictionaryObject({
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            })
            page["/Resources"][NameObject("/Font")] = DictionaryObject({NameObject("/F1"): font})
            stream = DecodedStreamObject()
            stream.set_data(f"BT /F1 12 Tf 40 120 Td ({text}) Tj ET".encode())
            page[NameObject("/Contents")] = stream
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


class LocalAPI(unittest.TestCase):
    def setUp(self):
        settings = {key: "" for key in ("PEROVPILOT_MODEL", "PEROVPILOT_BASE_URL", "PEROVPILOT_API_KEY",
                                         "DEEPSEEK_API_KEY", "MOONSHOT_API_KEY", "KIMI_API_KEY",
                                         "PEROVPILOT_SHANHAI", "PEROVPILOT_LIBRARY")}
        self.enterContext(patch.dict(os.environ, settings))
        self.client = self.enterContext(TestClient(server.app))

    def test_health_and_frontend(self):
        health = self.client.get("/api/health").json()
        self.assertTrue(health["ok"])
        self.assertFalse(health["planner"])
        self.assertIsNone(health["model"])
        self.assertFalse(health["shanhai"])
        self.assertEqual(set(health["simsalabim"]), {"simss", "zimt"})
        self.assertEqual(health["providers"], [])
        self.assertEqual(health["version"], json.loads(Path("package.json").read_text())["version"])
        with tempfile.TemporaryDirectory() as tmp:
            index = Path(tmp) / "index.html"
            with patch.object(server, "INDEX", index):
                self.assertEqual(self.client.get("/").status_code, 404)
                index.write_text("<h1>PerovPilot</h1>")
                self.assertIn("PerovPilot", self.client.get("/").text)

    def test_origin_and_host(self):
        for headers in [{"Origin": "https://bad.example"}, {"Origin": "null"},
                        {"Host": "localhost.bad.example"}, {"Sec-Fetch-Site": "cross-site"}]:
            self.assertEqual(self.client.post("/api/solve", json={}, headers=headers).status_code, 403)
        for origin in ["http://localhost:5173", "http://127.0.0.1:8765"]:
            r = self.client.options("/api/solve", headers={"Origin": origin,
                                                         "Access-Control-Request-Method": "POST"})
            self.assertEqual(r.headers["access-control-allow-origin"], origin)

    def test_connection_inventory(self):
        os.environ.update(DEEPSEEK_API_KEY="sensitive-token", MOONSHOT_API_KEY="sensitive-token",
                          KIMI_MODEL="moon-model", DEEPSEEK_MODEL="ds-model")
        response = self.client.get("/api/health")
        self.assertNotIn("sensitive-token", response.text)
        self.assertEqual({p["id"]: p["model"] for p in response.json()["providers"]},
                         {"deepseek": "ds-model", "kimi": "moon-model"})
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        for path in ("/api/shanhai", "/api/simsalabim"):
            self.assertEqual(self.client.post(path, json={"file": "other"}).status_code, 422)
            self.assertEqual(self.client.post(path, json={}, headers={"Origin": "null"}).status_code, 403)

    def test_drift(self):
        r = self.client.post("/api/solve", json={"thickness_nm": 450, "cells": 60})
        self.assertEqual(r.status_code, 200, r.text[:200])
        self.assertGreater(r.json()["metrics"]["pce"], 0)
        self.assertAlmostEqual(r.json()["profile"][-1]["x"], 450)
        for data in [{"temperature_k": 0}, {"lifetime_ns": True}, {"unknown": 0}, {"cells": 500}]:
            r = self.client.post("/api/solve", json=data)
            self.assertEqual(r.status_code, 422)
            self.assertIsInstance(r.json()["detail"], str)
        with patch.object(server.drift, "simulate", side_effect=RuntimeError("private traceback")):
            r = self.client.post("/api/solve", json={})
            self.assertEqual(r.status_code, 422)
            self.assertNotIn("private traceback", r.text)

    def test_pdf_upload(self):
        headers = {"content-type": "application/pdf"}
        r = self.client.post("/api/pdf", content=pdf("J-V example", count=2), headers=headers)
        self.assertEqual(r.status_code, 200, r.text[:200])
        self.assertEqual(r.json(), {"pages": ["J-V example", "J-V example"]})
        for data in [b"not a PDF", b"%PDF-1.4 broken", pdf(), pdf(count=101)]:
            r = self.client.post("/api/pdf", content=data, headers=headers)
            self.assertEqual(r.status_code, 422)
            self.assertIsInstance(r.json()["detail"], str)
        self.assertEqual(self.client.post("/api/pdf", json={}).status_code, 422)
        with patch.object(server, "PDF_LIMIT", 32):
            self.assertEqual(self.client.post("/api/pdf", content=pdf("too long"), headers=headers).status_code, 422)

    def test_model_opt_in(self):
        body = {"prompt": "compare thickness", "lang": "en"}
        with patch.object(server, "request_model") as request_model:
            self.assertEqual(self.client.post("/api/plan", json=body).status_code, 503)
            os.environ.update(PEROVPILOT_BASE_URL="http://remote.example/v1", PEROVPILOT_MODEL="model")
            self.assertFalse(self.client.get("/api/health").json()["planner"])
            self.assertEqual(self.client.post("/api/plan", json={**body, "file": "x"}).status_code, 422)
            request_model.assert_not_called()

    def test_model_call_and_restricted_result(self):
        os.environ.update(PEROVPILOT_BASE_URL="https://model.example/v1/",
                          PEROVPILOT_MODEL="model", PEROVPILOT_API_KEY="private-token")
        body = {"prompt": "比较厚度", "lang": "zh"}
        good = {"action": "sweep", "summary": "测试", "steps": ["扫描厚度"], "thicknesses": [300, 400]}
        health = self.client.get("/api/health")
        self.assertTrue(health.json()["planner"])
        self.assertEqual(health.json()["model"], "model")
        self.assertIn({"id": "custom", "model": "model"}, health.json()["providers"])
        self.assertNotIn("private-token", health.text)
        def respond(request):
            self.assertEqual(str(request.url), "https://model.example/v1/chat/completions")
            self.assertEqual(request.headers["Authorization"], "Bearer private-token")
            self.assertEqual(json.loads(request.content)["messages"][-1]["content"], body["prompt"])
            self.assertNotIn(b"private-token", request.content)
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(result)}}]})

        real_client = httpx.AsyncClient
        with patch.object(httpx, "AsyncClient", side_effect=lambda **kw:
                          real_client(transport=httpx.MockTransport(respond), **kw)):
            result = good
            self.assertEqual(self.client.post("/api/plan", json=body).json(), good)
            for invalid in [{"action": "run"}, {"command": "invalid"}, {"thicknesses": [80, 300]},
                            {"thicknesses": [300] * 8}, {"steps": []}, {"summary": None}]:
                result = {**good, **invalid}
                r = self.client.post("/api/plan", json=body)
                self.assertEqual(r.status_code, 502)
                self.assertNotIn("private-token", r.text)


if __name__ == "__main__":
    unittest.main()
