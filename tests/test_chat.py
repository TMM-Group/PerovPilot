"""Local Q&A transport and gateway SQLite reservations using synthetic inputs only."""

import json
import re
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from perovpilot import server

GATEWAY = Path(__file__).resolve().parents[1] / "gateway"
TOKEN = "dummy-provider-token-for-tests"
PROVIDER = server.agents.Provider("https://provider.invalid/v1/chat/completions", "test-model", TOKEN)
QUESTION = {
    "provider": "deepseek",
    "lang": "zh",
    "question": "示例电池的效率是多少？",
    "context": ["Synthetic cell · 18%"],
    "history": [["示例中有几种电池？", "一种。"]],
}


def reply(text, reason="stop", **metadata):
    return httpx.Response(200, json={"choices": [
        {"message": {"content": text, **metadata}, "finish_reason": reason}
    ]})


def search_step(sources, status="completed"):
    return {"calls": [{
        "type": "deepseek_web_search", "kind": "search", "status": status,
        "action": {"type": "search", "queries": ["internal query"]}, "sources": sources,
    }]}


def annotation(url, title=None):
    return {"type": "url_citation", "url_citation": {"url": url, "title": title}}


class LocalAnswer(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(server.app))
        self.provider = self.enterContext(patch.object(server, "provider", return_value=PROVIDER))
        self.requests = []
        self.response = reply(" 18% [1] ", "length")

        def respond(request):
            self.requests.append(request)
            if isinstance(self.response, Exception):
                raise self.response
            return self.response

        real_client = httpx.AsyncClient
        self.enterContext(patch.object(
            httpx, "AsyncClient",
            side_effect=lambda **kw: real_client(transport=httpx.MockTransport(respond), **kw),
        ))

    def test_provider_and_evidence(self):
        for provider in ["deepseek", "kimi", "custom"]:
            with self.subTest(provider=provider):
                self.response = reply(" 18% [1] ", "length")
                result = self.client.post("/api/answer", json={**QUESTION, "provider": provider})
                self.assertEqual(result.status_code, 200, result.text[:200])
                self.assertEqual(result.headers["cache-control"], "no-store")
                self.assertEqual(result.json(), {"answer": "18% [1]", "model": "test-model", "truncated": True})
                self.provider.assert_called_with(provider)
                request = self.requests[-1]
                self.assertEqual(str(request.url), PROVIDER.url)
                self.assertEqual(request.method, "POST")
                self.assertEqual(request.headers["authorization"], "Bearer " + TOKEN)
                self.assertNotIn(TOKEN.encode(), request.content)
                body = json.loads(request.content)
                self.assertEqual(body["model"], PROVIDER.model)
                self.assertNotIn("tools", body)
                self.assertEqual([m["role"] for m in body["messages"]], ["system", "user"])
                self.assertEqual(json.loads(body["messages"][1]["content"]),
                                 {k: v for k, v in QUESTION.items() if k != "provider"})
                if provider == "kimi":
                    self.assertEqual(body["max_completion_tokens"], 2048)
                    self.assertNotIn("max_tokens", body)
                else:
                    self.assertEqual(body["max_tokens"], 900)
                if provider == "deepseek":
                    self.assertEqual(body["thinking"], {"type": "disabled"})
        self.assertEqual(len(self.requests), 3)

    def test_flash_search_uses_one_request_and_returns_cited_metadata(self):
        self.provider.return_value = server.agents.Provider(PROVIDER.url, "deepseek-flash", TOKEN)
        paper = "https://doi.org/10.1234/example"
        record = "https://example.org/record"
        self.response = reply(
            "研究结果", "length", reasoning_content="internal reasoning",
            annotations=[annotation(paper, "Example"), annotation(record), annotation(paper)],
            server_tool_calls=[search_step([
                {"url": "https://example.org/uncited", "title": "Uncited"},
                {"url": record, "title": "Record", "published_at": "2026-02-30"},
                {"url": paper, "published_at": "2026-02-13T13:55:03+00:00", "snippet": "untrusted"},
            ])],
        )
        result = self.client.post("/api/answer", json={**QUESTION, "search": True})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json(), {
            "answer": "研究结果", "model": "deepseek-flash", "truncated": True, "searched": True,
            "webSources": [{"url": paper, "title": "Example", "date": "2026-02-13"},
                           {"url": record, "title": "Record", "date": ""}],
        })
        self.assertEqual(len(self.requests), 1)
        body = json.loads(self.requests[0].content)
        self.assertEqual(body["tools"], [{"type": "deepseek_web_search"}])
        self.assertEqual(body["thinking"], {"type": "disabled"})
        self.assertEqual(body["max_tokens"], 900)
        self.assertNotIn("tool_choice", body)
        self.assertIn("Atlas", body["messages"][0]["content"])
        self.assertEqual(json.loads(body["messages"][1]["content"]),
                         {k: v for k, v in QUESTION.items() if k != "provider"})

    def test_flash_search_limits_and_sanitizes_result_links_without_citations(self):
        self.provider.return_value = server.agents.Provider(PROVIDER.url, "deepseek-flash", TOKEN)
        bad = [None, "no URL", {"url": []}, {"url": "javascript:alert(1)"}, {"url": "file:///etc"},
               {"url": "https://[invalid/"}, {"url": "https://example.org:bad/"},
               {"url": "https://user:password@example.org/"}, {"url": "https://ex ample.org/"},
               {"url": "https://example.org/" + TOKEN}, {"url": "https://example.org/a", "title": TOKEN}]
        good = [{"url": f"https://example.org/{i}", "title": f"Study {i}"} for i in range(12)]
        self.response = reply("Summary", annotations=[None, {}, annotation("data:text/html,foo")],
                              server_tool_calls=[None, {"calls": {}}, search_step(bad + good)])
        result = self.client.post("/api/answer", json={**QUESTION, "search": True})
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.json()["searched"])
        self.assertEqual(result.json()["webSources"], [{**x, "date": ""} for x in good[:8]])
        self.assertNotIn(TOKEN, result.text)

    def test_no_verified_tool_results_never_claim_web_search(self):
        self.provider.return_value = server.agents.Provider(PROVIDER.url, "deepseek-flash", TOKEN)
        url = "https://example.org/"
        for steps in [None, [], [{"calls": [None]}], [search_step([])],
                      [search_step([{"url": url}], "failed")],
                      [{"calls": [{"type": "deepseek_read_url", "status": "completed", "page": {"url": url}}]}]]:
            with self.subTest(steps=steps):
                self.response = reply("See " + url, annotations=[annotation(url)], server_tool_calls=steps)
                result = self.client.post("/api/answer", json={**QUESTION, "search": True})
                self.assertEqual(result.status_code, 200)
                self.assertFalse(result.json()["searched"])
                self.assertEqual(result.json()["webSources"], [])

    def test_search_tool_requires_explicit_opt_in_and_supported_deepseek_model(self):
        for provider, model, search in [
            ("deepseek", "deepseek-flash", False), ("deepseek", "other-model", True),
            ("custom", "deepseek-flash", True), ("kimi", "deepseek-flash", True),
        ]:
            with self.subTest(provider=provider, model=model, search=search):
                self.provider.return_value = server.agents.Provider(PROVIDER.url, model, TOKEN)
                self.response = reply("OK", server_tool_calls=[search_step([{"url": "https://example.org/"}])])
                result = self.client.post("/api/answer", json={**QUESTION, "provider": provider, "search": search})
                self.assertEqual(result.status_code, 200)
                self.assertNotIn("tools", json.loads(self.requests[-1].content))
                self.assertFalse(result.json().get("searched"))
                self.assertFalse(result.json().get("webSources"))
        self.assertEqual(len(self.requests), 4)

    def test_rejects_untrusted_origin_and_invalid_input_before_selection(self):
        for headers in [{"origin": "https://example.invalid"}, {"Sec-Fetch-Site": "cross-site"}]:
            self.assertEqual(self.client.post("/api/answer", headers=headers, json=QUESTION).status_code, 403)
        for changes in [
            {"provider": "other"}, {"url": "https://example.invalid"}, {"lang": "other"},
            {"search": 1}, {"search": "true"}, {"search": None},
            {"question": "  "}, {"question": "x" * 1801}, {"context": ["x" * 561]},
            {"context": ["a"] * 7}, {"history": [["q"]]}, {"history": [["q", "a"]] * 6},
            {"history": [["q" * 341, "a"]]}, {"history": [["q", "a" * 451]]},
        ]:
            with self.subTest(fields=list(changes)):
                result = self.client.post("/api/answer", json={**QUESTION, **changes})
                self.assertEqual(result.status_code, 422)
        self.assertEqual(self.client.post("/api/answer", content=b"{}").status_code, 422)
        self.provider.assert_not_called()
        self.assertEqual(self.requests, [])

    def test_no_provider(self):
        self.provider.return_value = None
        self.assertEqual(self.client.post("/api/answer", json=QUESTION).status_code, 503)
        self.assertEqual(self.requests, [])

    def test_error_payloads_and_credentials_stay_on_server(self):
        for response in [
            reply("  "), reply(23), reply("x" * 13001), reply("echo " + TOKEN),
            httpx.Response(200, json={"choices": []}), httpx.Response(200, text=TOKEN),
            httpx.Response(200, content=b"x" * (server.agents.MAX_RESPONSE + 1)),
            httpx.Response(429, text=TOKEN), httpx.ConnectError(TOKEN),
        ]:
            self.response = response
            result = self.client.post("/api/answer", json=QUESTION)
            self.assertEqual(result.status_code, 502)
            self.assertNotIn(TOKEN, result.text)
            self.assertNotIn(TOKEN, str(result.headers))


class GatewayLimits(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Read the statement used by D1 so the tests also catch SQL changes.
        source = (GATEWAY / "index.js").read_text(encoding="utf-8")
        cls.sql = re.search(r"export const reserveSQL\s*=\s*`([^`]+)`", source).group(1)
        cls.schema = (GATEWAY / "0000_limits.sql").read_text(encoding="utf-8")

    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.path = Path(tmp) / "counter.sqlite"
        self.db = self.enterContext(closing(sqlite3.connect(self.path, isolation_level=None)))
        self.db.executescript(self.schema)

    def reserve(self, db, visitor, ms, day=10, daily=3, each=2):
        values = (day, visitor, ms, day, daily, each)
        return db.execute(self.sql, values).fetchall()

    def test_cooldown_caps_and_day_rollover(self):
        self.assertEqual(self.reserve(self.db, "a", 0), [(1,)])
        self.assertEqual(self.reserve(self.db, "a", 1499), [])
        self.assertEqual(self.reserve(self.db, "a", 1500), [(2,)])
        self.assertEqual(self.reserve(self.db, "a", 3000), [])
        self.assertEqual(self.reserve(self.db, "b", 3000), [(1,)])
        self.assertEqual(self.reserve(self.db, "b", 5000), [])
        self.assertEqual(self.reserve(self.db, "c", 5000), [])
        # The previous day's counters remain in the database during rollover.
        self.assertEqual(self.reserve(self.db, "a", 5001, day=11), [(1,)])
        self.assertEqual(self.db.execute(
            "SELECT day, SUM(hits) FROM pilot_limits GROUP BY day ORDER BY day"
        ).fetchall(), [(10, 3), (11, 1)])

    def test_concurrent_visitors_cannot_exceed_global_cap(self):
        count = 8
        gate = threading.Barrier(count, timeout=10)

        def attempt(i):
            with closing(sqlite3.connect(self.path, timeout=10, isolation_level=None)) as db:
                gate.wait()
                return self.reserve(db, str(i), 1234)

        with ThreadPoolExecutor(max_workers=count) as pool:
            admitted = list(pool.map(attempt, range(count)))
        self.assertEqual(admitted.count([(1,)]), 3)
        self.assertEqual(admitted.count([]), count - 3)
        self.assertEqual(self.db.execute("SELECT SUM(hits) FROM pilot_limits").fetchone(), (3,))


if __name__ == "__main__":
    unittest.main()
