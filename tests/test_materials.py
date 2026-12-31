"""No live key or network needed."""
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from perovpilot import server


class MaterialLookup(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(server.app))
        self.path = "/api/materials-project"
        self.form = {"formula": "CsPbI3", "key": "mock" * 8}
        self.requests = []

    def mock(self, code):
        def handle(request):
            self.requests.append(request)
            return httpx.Response(code, json={"data": [{"material_id": "mp-149"}],
                                               "detail": self.form["key"]},
                                  headers={"Location": "https://example.org/"})
        original = httpx.AsyncClient
        return patch.object(server.httpx, "AsyncClient",
                            lambda **kw: original(transport=httpx.MockTransport(handle), **kw))

    def test_fixed_destination_and_response_fields(self):
        with self.mock(200):
            for val, param in [("mp-149", "material_ids"), ("CsPbI3", "formula")]:
                result = self.client.post(self.path, json={**self.form, "formula": val})
                self.assertEqual(result.json(), {"data": [{"material_id": "mp-149"}]})
                req = self.requests[-1]
                self.assertEqual(req.url.host, "api.materialsproject.org")
                self.assertEqual(req.url.params[param], val)
                self.assertEqual(req.headers["X-API-KEY"], self.form["key"])
                self.assertNotIn(self.form["key"], str(req.url))
                self.assertEqual(result.headers["Cache-Control"], "no-store")

    def test_reject_invalid_requests_without_network(self):
        with self.mock(200):
            for bad in ({"formula": "https://example.org"}, {"key": "a" * 31 + "\n"},
                        {"key": "no"}, {"url": "example.org"}, {"formula": "mp-"}):
                r = self.client.post(self.path, json={**self.form, **bad})
                self.assertEqual(r.status_code, 422)
                self.assertNotIn(self.form["key"], r.text)
            r = self.client.post(self.path, json=self.form, headers={"Origin": "https://example.org"})
            self.assertEqual(r.status_code, 403)
            self.assertEqual(self.requests, [])

    def test_no_redirect_or_error_echo(self):
        for status in (302, 401, 429, 500):
            with self.mock(status):
                r = self.client.post(self.path, json=self.form)
                self.assertEqual(r.status_code, status if status in (401, 429) else 502)
                self.assertNotIn(self.form["key"], r.text)
        self.assertEqual(len(self.requests), 4)
