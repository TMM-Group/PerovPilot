"""Vendor contracts and trust boundaries, with no live credentials or billable requests."""
import json
import os
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from perovpilot import agents


def call(name, args):
    return {"type": "function", "id": "example", "function": {
        "name": name, "arguments": json.dumps(args, ensure_ascii=False)}}


class AgentTurn(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {
            "DEEPSEEK_API_KEY": "test-secret-d", "MOONSHOT_API_KEY": "test-secret-k",
        }, clear=True))
        app = FastAPI()
        app.include_router(agents.router)
        self.client = self.enterContext(TestClient(app))
        self.body = {
            "provider": "kimi", "lang": "zh", "prompt": "比较厚度", "role": "Planner", "round": 1,
            "available": {"device": {"thickness_nm": 500}, "has_jv": False, "has_poscar": False,
                          "columns": [], "paper_count": 4}, "observations": [],
        }
        self.plan = {"summary": "研究厚度影响", "tasks": [{"agent": "Device", "task": "比较厚度"}]}
        self.calls = [call("plan_study", self.plan)]
        self.requests = []
        self.status = 200
        real = httpx.AsyncClient
        self.enterContext(patch.object(httpx, "AsyncClient", side_effect=lambda **kw:
                          real(transport=httpx.MockTransport(self.respond), **kw)))

    def respond(self, request):
        self.requests.append(request)
        self.assertNotIn(b"test-secret", request.content)
        message = {"tool_calls": self.calls, "content": "discard", "reasoning_content": "discard"}
        return httpx.Response(self.status, headers={"Location": "https://example.com/"},
                              json={"choices": [{"message": message}]})

    def request(self, status=200, **kwargs):
        r = self.client.post("/api/agent", json={**self.body, **kwargs})
        self.assertEqual(r.status_code, status, r.text[:120])
        self.assertNotIn("test-secret", r.text)
        self.assertNotIn("discard", r.text)
        return r.json()

    def test_providers_and_native_function_calls(self):
        self.assertNotIn("test-secret", str(agents.providers()))
        self.assertNotIn("test-secret", repr(agents.provider("deepseek")))
        for name, url, suffix, model in [
            ("kimi", "https://api.moonshot.cn/v1/chat/completions", "k", "kimi-k3.2-flash"),
            ("deepseek", "https://api.deepseek.com/chat/completions", "d", "deepseek-flash"),
        ]:
            self.assertEqual(self.request(provider=name), {
                "tool": "plan_study", "args": self.plan, "model": model})
            req = self.requests[-1]
            self.assertEqual(str(req.url), url)
            self.assertEqual(req.headers["Authorization"], "Bearer test-secret-" + suffix)
            payload = json.loads(req.content)
            self.assertEqual(payload["tool_choice"], "required")
            self.assertEqual(payload["model"], model)
            self.assertIn("Chinese", payload["messages"][0]["content"])
            self.assertEqual(len(payload["tools"]), 1)
            self.assertEqual(payload["tools"][0]["function"]["name"], "plan_study")
            self.assertNotIn("$ref", str(payload["tools"]))
            if name == "kimi":
                self.assertNotIn("thinking", payload)
                self.assertEqual(payload["reasoning_effort"], "low")
            else:
                self.assertEqual(payload["thinking"], {"type": "disabled"})
        os.environ.update(KIMI_API_KEY=os.environ.pop("MOONSHOT_API_KEY"), KIMI_MODEL="custom-kimi",
                          DEEPSEEK_MODEL="custom-ds")
        self.assertEqual(self.request()["model"], "custom-kimi")
        self.assertEqual(self.request(provider="deepseek")["model"], "custom-ds")

    def test_specialist_restrictions(self):
        for name, invalid in [
            ("simulate", {"thickness_nm": "500"}), ("simulate", {"command": "no"}),
            ("simulate", {"thickness_nm": None}), ("sweep", {"thicknesses": [400, 400]}),
            ("sweep", {"thicknesses": [400, 1300]}), ("stack", {"scan": False, "ion_cm3": 5e15}),
            ("stack", {"scan": True, "scan_rate": -1}), ("train_atlas", {"query": ""}),
            ("run_shell", {}), ("__proto__", {}),
        ]:
            self.calls = [call(name, invalid)]
            self.request(502, role="Device")
        self.calls = [call("simulate", {"mobility": 1})]
        self.assertEqual(self.request(role="Device")["args"], {"mobility": 1})
        self.calls *= 2
        self.request(502, role="Device")
        self.calls = []
        self.request(502)

    def test_reviewer_requires_real_evidence_id(self):
        review = {"summary": "复核完成", "verdict": "accept", "steps": ["测量稳态输出"],
                  "evidence_ids": [1], "tasks": []}
        self.calls = [call("review_study", review)]
        self.request(502, role="Reviewer")
        observation = {"id": 1, "role": "Device", "round": 1, "task": "对比", "tool": "sweep",
                       "ok": False, "detail": "Missing", "evidence": {}}
        self.request(502, role="Reviewer", observations=[observation])
        observation["ok"] = True
        self.assertEqual(self.request(role="Reviewer", observations=[observation])["args"], review)
        review["verdict"] = "revise"
        self.calls = [call("review_study", review)]
        self.request(502, role="Reviewer", observations=[observation])
        review["tasks"] = self.plan["tasks"]
        self.calls = [call("review_study", review)]
        self.assertEqual(self.request(role="Reviewer", observations=[observation])["args"], review)

    def test_plan_requires_earlier_distinct_dependencies(self):
        first = {"agent": "Device", "task": "计算厚度"}
        second = {"agent": "Analyst", "task": "排序", "depends_on": [1]}
        plan = {"summary": "比较效率", "tasks": [first, second]}
        self.calls = [call("plan_study", plan)]
        self.assertEqual(self.request()["args"], plan)
        for invalid in ([2], [0], [1, 1], [3], ["1"]):
            second["depends_on"] = invalid
            self.calls = [call("plan_study", plan)]
            self.request(502)
        failed = {"id": 1, "role": "Device", "round": 1, "task": "计算", "tool": "sweep",
                  "ok": False, "detail": "Error", "evidence": {}}
        second["depends_on"] = [1]
        revise = {"summary": "重试", "steps": ["调整厚度"], "verdict": "revise",
                  "evidence_ids": [], "tasks": [first, second]}
        self.calls = [call("review_study", revise)]
        self.request(502, role="Reviewer", observations=[failed])
        second["depends_on"] = [2]
        self.calls = [call("review_study", revise)]
        self.assertEqual(self.request(role="Reviewer", observations=[failed])["args"], revise)

    def test_analyst_compares_successful_device_and_measurement_ids_only(self):
        sim = {"id": 1, "role": "Device", "round": 1, "task": "Compare", "tool": "sweep",
               "ok": True, "detail": "Done", "evidence": {}}
        meas = {**sim, "id": 2, "role": "Analyst", "tool": "analyze_jv"}
        context = {"role": "Analyst", "observations": [sim, meas]}
        for args in [{"simulation_id": 1}, {"simulation_id": 1, "measured_id": 2}]:
            self.calls = [call("compare_pce", args)]
            self.assertEqual(self.request(**context)["args"], args)
        for args in [{"simulation_id": 3}, {"simulation_id": 2, "measured_id": 1},
                     {"simulation_id": 1, "pce_pct": 32}, {"simulation_id": 1, "measured_id": 1}]:
            self.calls = [call("compare_pce", args)]
            self.request(502, **context)
        sim["ok"] = False
        self.calls = [call("compare_pce", {"simulation_id": 1})]
        self.request(502, **context)

    def test_example_requires_explicit_prompt(self):
        self.calls = [call("inspect_structure", {"example": True})]
        self.request(502, role="Atom", prompt="Inspect my POSCAR")
        self.assertTrue(self.request(role="Atom", prompt="检查示例 POSCAR")["args"]["example"])

    def test_no_client_provider_overrides_or_upstream_content(self):
        self.request(422, url="https://example.com/")
        self.request(422, provider="http://localhost:5000")
        self.request(422, provider="https://example.com/")
        self.request(422, api_key="test-secret")
        self.request(422, prompt="x" * 100000)
        self.request(422, role="Admin")
        self.request(422, round=4)
        self.request(503, provider="custom")
        self.assertFalse(self.requests)
        self.status = 302
        self.request(502)
        self.assertEqual(len(self.requests), 1)
        self.status = 401
        self.assertIn("401", self.request(502)["detail"])
        self.status = 200
        with patch.object(agents, "MAX_RESPONSE", 64):
            self.request(502)


if __name__ == "__main__":
    unittest.main()
