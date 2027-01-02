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
from check_research import check as check_research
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

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def check_layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.title()
        assert not page.locator('[role="alert"]').count(), page.locator('[role="alert"]').all_text_contents()

    turns = page.locator(".chat-turn")
    recents = page.locator(".recent-open")
    composer = page.locator(".prompt textarea")

    def ask(question, provider, enter=False):
        count = turns.count()
        composer.fill(question)
        if enter:
            composer.press("Enter")
        else:
            button("Send").click()
        page.locator('.prompt[aria-busy="false"]').wait_for()
        check_layout()
        assert turns.count() == count + 1
        turn = turns.last
        assert turn.locator(".question").inner_text() == question
        assert turn.locator(".answer-label b").inner_text() == "Device"
        assert turn.locator(".provider-name").inner_text() == provider
        assert page.locator('.recent-open[aria-current="true"] [data-agent="Pilot"]').is_visible()
        return turn

    def new_chat():
        page.locator("aside").get_by_role("button", name="New chat", exact=True).click()
        page.locator(".intro").wait_for()
        assert not turns.count() and not composer.input_value()

    page.goto("http://127.0.0.1:8765/")
    page.locator(".intro").wait_for()
    check_layout()
    first = "Compare 300, 500 and 700 nm."
    local = ask(first, "Local knowledge", enter=True)
    local.get_by_text("Thickness comparison", exact=True).click()
    assert local.locator(".device-results tbody tr").count() == 3
    tandem = ask("Simulate a 2T tandem", "Local knowledge")
    assert tandem.locator(".device-results .chart").count() == 1
    tandem.get_by_text("Profiles", exact=True).click()
    tandem.get_by_role("button", name="Bottom cell").click()
    assert tandem.locator(".device-results .chart").count() == 1
    assert not calls

    # Long conversations scroll independently of the composer and the sidebar.
    log = page.get_by_role("log")
    assert log.evaluate("el => el.scrollHeight > el.clientHeight + 180")
    log.evaluate("el => el.scrollTop = 0")
    button("Latest message").click()
    assert log.evaluate("el => el.scrollHeight - el.scrollTop - el.clientHeight < 2")
    assert composer.evaluate("el => el.getBoundingClientRect().bottom <= innerHeight")
    button("Toggle sidebar").click()
    assert not recents.first.is_visible()
    button("Toggle sidebar").click()
    assert recents.first.is_visible()

    for name in ("DeepSeek", "Kimi"):
        new_chat()
        if name == "DeepSeek":
            button("Settings").click()
            page.locator(".engine-grid").get_by_text(name, exact=True).click()
            page.locator("nav").get_by_text("Pilot", exact=True).click()
        else:
            button("Agent team").click()
            page.locator(".model-trigger").click()
            page.get_by_role("menuitemradio").get_by_text("Python · Kimi", exact=True).click()
            hint = page.locator(".engine-hint").inner_text()
            assert "task, device settings and tool summaries" in hint and "11 requests" in hint
        turn = ask("Compare 300, 500 and 700 nm, then refine the result.", name)
        turn.get_by_text("Agent reviewed", exact=True).wait_for()
        assert turn.locator(".trace-list li").count() == 5
        assert calls[-5:] == ["plan_study", "sweep", "review_study", "sweep", "review_study"]
        assert "650 nm" in turn.locator(".result").inner_text()
        assert "session-fixture" not in page.evaluate("JSON.stringify(localStorage)")
        with page.expect_download() as download:
            button("Export report").click()
        report = Path(download.value.path()).read_text(encoding="utf-8")
        assert "Reviewed with second sweep" in report and "650" in report
        assert "Simulate a 2T tandem" not in report
        check_layout()
    assert len(calls) == 10
    assert recents.count() == 3
    recents.last.click()
    assert turns.count() == 2 and turns.first.locator(".question").inner_text() == first
    recents.nth(1).click()
    assert turns.count() == 1 and turns.first.locator(".provider-name").inner_text() == "DeepSeek"

    page.reload()
    turns.first.get_by_text("Agent reviewed", exact=True).wait_for()
    assert recents.count() == 3 and turns.first.locator(".provider-name").inner_text() == "DeepSeek"
    button("Settings").click()
    page.locator(".engine-grid").get_by_text("Kimi", exact=True).wait_for()
    assert page.locator('.engine-grid [aria-pressed="true"] b').inner_text() == "Local library"
    page.locator("nav").get_by_text("Pilot", exact=True).click()
    page.set_viewport_size({"width": 375, "height": 812})
    button("中文").click()
    check_layout()
    button("菜单").click()
    recents.first.click()
    assert turns.first.locator(".provider-name").inner_text() == "Kimi"
    check_layout()
    button("新对话").click()
    page.locator(".intro").wait_for()
    check_layout()
    button("菜单").click()
    button("设置").click()
    for name in ("DeepSeek", "Kimi"):
        assert page.get_by_label(name + " API 密钥").is_visible()
    check_layout()
    assert page.locator(".compatible-form").is_visible()
    button("菜单").click()
    button("版权与致谢").click()
    contact = page.locator(".contact-row")
    assert contact.locator('a[href="mailto:gtang@bit.edu.cn"]').is_visible()
    assert contact.locator('a[href="https://tmm-group.github.io/"]').get_attribute("target") == "_blank"
    check_layout()
    page.set_viewport_size({"width": 1366, "height": 860})
    button("晶体计算").click()
    page.get_by_text("Pm-3m", exact=False).first.wait_for()
    divider = page.get_by_role("separator", name="调整侧栏宽度")
    width = page.locator("aside").bounding_box()["width"]
    divider.press("ArrowRight")
    assert page.locator("aside").bounding_box()["width"] == width + 8
    divider.dblclick()
    assert page.locator("aside").bounding_box()["width"] == width
    assert not button("建模").count() and not button("编辑 POSCAR").count()
    assert button("导出图片").is_visible()
    assert button("新建项目文件夹").is_visible()
    palettes = page.get_by_label("可视化风格", exact=True).locator("option").all_text_contents()
    assert len(palettes) == 7 and palettes[0] == "默认" and "Phonon Studio" not in palettes
    button("化学键").click()
    cutoff = page.get_by_label("Pb–I 最长键长 (Å)", exact=True)
    canvas = page.locator(".crystal-stage canvas")
    cutoff.fill("3.14")
    no_bonds = canvas.evaluate("el => el.toDataURL()")
    assert "0 条连线" in page.locator(".bond-heading").inner_text()
    cutoff.press("ArrowUp")
    assert "6 条连线" in page.locator(".bond-heading").inner_text()
    assert canvas.evaluate("el => el.toDataURL()") != no_bonds
    button("关闭化学键设置").click()
    button("边界设置").click()
    page.get_by_label("x 起点", exact=True).fill("-1")
    button("应用范围").click()
    assert "显示 25 个原子" in page.locator(".bounds-panel output").inner_text()
    page.locator(".bounds-panel").get_by_role("button", name="恢复默认").click()
    assert "显示 15 个原子" in page.locator(".bounds-panel output").inner_text()
    button("关闭边界设置").click()
    # Distinguish a changed count from a stale canvas. No blur or apply step.
    page.get_by_role("combobox", name="数据库", exact=True).select_option("nitride")
    page.get_by_label("筛选化学式或编号", exact=True).fill("agm003104749")
    button("载入结构").click()
    button("化学键").click()
    maximum = page.get_by_label("Mo–N 最长键长 (Å)", exact=True)
    maximum.fill("2.4")
    pnma = canvas.evaluate("el => el.toDataURL()")
    assert "24 条连线" in page.locator(".bond-heading").inner_text()
    assert "4.230 Å" in page.locator(".bond-live").inner_text()
    maximum.fill("2.02")
    assert "16 条连线" in page.locator(".bond-heading").inner_text()
    assert canvas.evaluate("el => el.toDataURL()") != pnma
    button("增至 2.033 Å").click()
    assert "24 条连线" in page.locator(".bond-heading").inner_text()
    assert canvas.evaluate("el => el.toDataURL()") == pnma
    button("载入示例").click()
    button("关闭化学键设置").click()
    check_layout()
    button("2 · VASP 与机器学习势").click()
    assert "deploy.zh-CN.md" in page.locator(".atom-jobs a").first.get_attribute("href")
    assert not button("核对并提交").count()
    button("机器学习势").click()
    assert button("初始 POSCAR").is_visible()
    assert button("运行 NEP89").is_visible()
    page.get_by_role("combobox", name="模型与运行环境").select_option("local")
    assert button("导出 POSCAR").is_visible()
    assert "NEP" in page.locator(".atom-inputs").inner_text()
    button("VASP").click()
    modes = page.locator(".atom-inputs select").first
    assert modes.locator("option").count() >= 15
    modes.select_option("bands")
    button("生成 VASP 输入文件").click()
    button("KPOINTS").click()
    assert "Line-mode" in page.locator(".atom-code").inner_text()
    button("3 · 结果可视化").click()
    assert all(label in page.locator(".atom-results").inner_text()
               for label in ("电子能带", "态密度", "声子谱", "光学吸收"))
    page.locator('.atom-results input[type=file]').set_input_files({
        "name": "nep.json", "mimeType": "application/json",
        "buffer": b'{"natoms":2,"energy_eV":-6.1,"forces_eV_A":[[3,4,0],[-3,-4,0]]}'})
    page.locator(".atom-results svg.chart").first.wait_for()
    assert "5 eV/Å" in page.locator(".atom-analysis").inner_text()
    assert page.locator(".atom-forces [data-indices] text").all_text_contents() == ["1", "2"]
    assert page.locator(".atom-forces circle").count() == 2
    page.locator('.atom-results input[type=file]').set_input_files({
        "name": "absorption.csv", "mimeType": "text/csv",
        "buffer": b"energy_eV,alpha_cm^-1\n0,0\n1,0\n1.5,100000\n5,100000"})
    page.locator('.atom-results button[aria-label="absorption.csv"]').wait_for()
    button("4 · SLME 预测").click()
    assert "absorption.csv" in page.locator(".atom-results").inner_text()
    assert button("估算 SLME").is_visible()
    check_layout()
    button("数据分析").click()
    button("EQE").click()
    assert "外量子效率" in page.locator("main").inner_text()
    button("器件寿命").click()
    assert "T₈₀" in page.locator("main").inner_text()
    button("文献数据").click()
    assert page.locator(".data-subnav").get_by_text("本地文献").is_visible()
    button("文献助手").click()
    page.locator('.sch-controls input[type="file"]').wait_for(state="attached")
    button("科研助手").click()
    check_layout()
    button("切换至深色模式").click()
    page.reload()
    button("方法说明").click()
    assert page.locator("html").get_attribute("data-theme") == "dark"
    methods = page.locator(".curve-methods")
    methods.locator("summary").click()
    assert all(term in methods.inner_text() for term in ("PDF.js", "动态规划", "首个采样值", "Khenkin", "Kato", "Penn State"))
    for width in (320, 1366):
        page.set_viewport_size({"width": width, "height": 860})
        assert methods.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        check_layout()
    button("切换至浅色模式").click()
    assert len(calls) == 10 and not errors, errors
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
                check_research(browser)
                browser.close()
        finally:
            service.should_exit = True
            worker.join(timeout=4)
    print("Browser checks passed · local mode, mock review loops, chat history, scrolling, export and mobile layout")


if __name__ == "__main__":
    main()
