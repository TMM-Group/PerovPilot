"""Browser regression test. Requires a built dist, playwright and Chromium.

Run from the repository root. This exercises the full local server and both
provider protocols with an in-process HTTP mock. No external model is called.
"""
import json
import os
from pathlib import Path
import sys
from threading import Thread
import time
from unittest.mock import patch

import httpx
from playwright.sync_api import sync_playwright
import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from perovpilot import server  # noqa: E402

calls = []


def provider_reply(req):
    assert req.url.host in ("api.deepseek.com", "api.moonshot.cn")
    data = json.loads(req.content)
    info = json.loads(data["messages"][1]["content"])
    functions = {item["function"]["name"] for item in data["tools"]}
    assert "session-fixture" not in str(data)
    assert req.headers["Authorization"] == "Bearer session-fixture"
    if "plan_study" in functions:
        name = "plan_study"
        args = dict(summary="Compare devices", tasks=[dict(agent="Device", task="compare thickness")])
    elif "sweep" in functions:
        name = "sweep"
        args = dict(thicknesses=[300, 500, 700] if info["round"] == 1 else [650, 700])
    else:
        assert "review_study" in functions
        name = "review_study"
        assert all(item["ok"] for item in info["observations"])
        assert len(info["observations"][0]["evidence"]["results"]) == 3
        if info["round"] == 1:
            args = dict(verdict="revise", summary="Test nearby thickness", evidence_ids=[1],
                        steps=["Refine the grid"], tasks=[dict(agent="Device", task="compare near boundary")])
        else:
            args = dict(verdict="accept", summary="Reviewed with second sweep", evidence_ids=[2, 1],
                        steps=["Compare against independent batches"], tasks=[])
    calls.append(name)
    call = {"type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
    return httpx.Response(200, json={"choices": [{"finish_reason": "tool_calls", "message": {"tool_calls": [call]}}]})


def exercise(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 860})
    page.set_default_timeout(10000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    def click(text):
        page.get_by_text(text, exact=True).first.click()

    def check_layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.title()

    page.goto("http://127.0.0.1:8765/")
    check_layout()
    click("Compare thicknesses")
    page.get_by_text("Thickness comparison").wait_for()
    assert not calls
    for name in ("DeepSeek", "Kimi"):
        page.locator("footer").get_by_text("Settings").click()
        page.locator(".engine-grid").get_by_text(name, exact=True).click()
        page.locator("nav").get_by_text("Pilot", exact=True).click()
        page.locator("textarea").fill("Compare 300, 500 and 700 nm, then refine the result.")
        click("Run study")
        page.get_by_text("Agent reviewed", exact=True).wait_for()
        assert len(page.locator(".trace-list li").all()) == 5
        assert calls[-5:] == ["plan_study", "sweep", "review_study", "sweep", "review_study"]
        assert "650 nm" in page.locator(".result").inner_text()
        assert "session-fixture" not in page.evaluate("JSON.stringify(localStorage)")
        with page.expect_download() as download:
            click("Export report")
        report = Path(download.value.path()).read_text(encoding="utf-8")
        assert "Reviewed with second sweep" in report and "650" in report
        check_layout()
    assert len(calls) == 10
    page.reload()
    page.get_by_text("Local rules", exact=True).wait_for()
    page.set_viewport_size({"width": 375, "height": 812})
    click("中文")
    check_layout()
    click("接入 DeepSeek / Kimi")
    check_layout()
    assert not errors, errors
    page.close()


def main():
    real = httpx.AsyncClient
    config = uvicorn.Config(server.app, host="127.0.0.1", port=8765, access_log=False, log_level="warning")
    service = uvicorn.Server(config)
    worker = Thread(target=service.run, daemon=True)
    with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "session-fixture", "MOONSHOT_API_KEY": "session-fixture"}), \
         patch.object(httpx, "AsyncClient", side_effect=lambda **kw: real(transport=httpx.MockTransport(provider_reply), **kw)):
        worker.start()
        for _ in range(100):
            if service.started:
                break
            time.sleep(0.05)
        assert service.started, "Port 8765 must be free"
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                exercise(browser)
                browser.close()
        finally:
            service.should_exit = True
            worker.join(timeout=4)
    print("Browser checks passed · local mode, DeepSeek/Kimi mock review loops, export and mobile layout")


if __name__ == "__main__":
    main()
