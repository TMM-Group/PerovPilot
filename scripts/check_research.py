"""Regression test for the portable release, offline team and temporary sessions.

Run from the repository root after npm run build. All requests are intercepted.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

BUNDLE = Path('dist/index.html').resolve()
HOST = 'https://tmm-group.github.io/PerovPilot-Web/'


def check(browser):
    page = browser.new_page(viewport={'width': 1320, 'height': 875})
    page.set_default_timeout(6500)
    unexpected = []
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def offline(route):
        req = route.request
        if req.resource_type == 'document' and req.url.split('?')[0] in (HOST, BUNDLE.as_uri()):
            route.fulfill(path=BUNDLE, content_type='text/html')
        else:
            unexpected.append(req.url.split('?')[0])
            route.abort()
    page.route('**/*', offline)
    page.on('dialog', lambda d: d.accept())

    def click(name):
        page.get_by_role('button', name=name, exact=True).click()

    def study():
        page.locator('.trace-list').last.wait_for()
        roles = page.locator('.trace-list').last.locator('li > .inline b').all_inner_texts()
        assert roles == ['Planner', 'Atom', 'Scholar', 'Device', 'Analyst', 'Reviewer'], roles
        assert '25.153' in page.locator('.chat-turn').last.inner_text()
        assert page.locator('.routing-ref').count() > 0
        assert not page.get_by_role('alert').count()

    page.goto(BUNDLE.as_uri())
    assert page.locator('.prompt .model-trigger').inner_text() == 'Local library'
    repo = page.locator('header').get_by_role('link', name='GitHub')
    assert repo.get_attribute('href') == 'https://github.com/TMM-Group/PerovPilot'
    assert repo.get_attribute('target') == '_blank' and 'noreferrer' in repo.get_attribute('rel')
    click('Try the four-agent study')
    study()
    with page.expect_download() as downloaded:
        click('Export report')
    report = Path(downloaded.value.path()).read_text()
    for term in ['inspect_structure', 'search_papers', 'sweep', 'compare_pce', 'review_study']:
        assert term in report
    page.goto(HOST)
    picker = page.locator('.prompt .model-trigger')
    assert picker.inner_text() == 'Auto'
    assert 'DeepSeek' in page.locator('.engine-hint').inner_text()
    picker.press('ArrowDown')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert picker.inner_text() == 'Local library'
    page.reload()
    assert picker.inner_text() == 'Local library'
    picker.click()
    page.get_by_role('menuitemradio').get_by_text('Auto', exact=True).click()
    click('Agent team')
    assert picker.inner_text() == 'Local rules'
    click('Research Q&A')
    assert picker.inner_text() == 'Auto'
    click('Try the four-agent study')
    study()
    page.reload()
    study()
    snapshot = page.evaluate("JSON.stringify(localStorage)")
    click('Temporary chat')
    page.wait_for_url(HOST + '?temporary=1')
    page.locator('.intro').wait_for()
    assert not page.locator('.recent-open').count()
    assert page.locator('header .session-action').get_attribute('aria-pressed') == 'true'
    assert picker.inner_text() == 'Local library'
    picker.click()
    assert page.get_by_role('menuitemradio').count() == 1
    assert not page.get_by_role('menuitem').count()
    page.keyboard.press('Escape')
    click('中文')
    click('体验四智能体协同')
    study()
    assert page.evaluate("JSON.stringify(localStorage)") == snapshot
    page.set_viewport_size({'width': 360, 'height': 740})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.reload()
    page.locator('.intro').wait_for()
    assert not page.locator('.chat-turn,.recent-open').count()
    assert page.evaluate("JSON.stringify(localStorage)") == snapshot
    click('Exit temporary chat')
    page.wait_for_url(HOST)
    study()
    assert page.locator('.chat-turn').count() == 1
    assert not unexpected, unexpected
    assert not errors, errors
    page.close()

    # A configured chat endpoint gets Q&A only. The local team stays on device.
    page = browser.new_page(viewport={'width': 320, 'height': 700})
    page.set_default_timeout(6500)
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.route('**/*', offline)
    requests = []

    def answer(route):
        requests.append(route.request.post_data_json['model'])
        assert route.request.headers['authorization'] == 'Bearer test-only-credential'
        route.fulfill(json={'choices': [{'message': {'content': 'Test model response'}}]},
                      headers={'Access-Control-Allow-Origin': '*'})

    page.route('https://model.example.test/v1/chat/completions', answer)
    page.goto(HOST)
    question = 'How does nonradiative recombination affect voltage in tin perovskites?'
    prompt = page.locator('.prompt textarea')
    prompt.fill(question)
    picker = page.locator('.prompt .model-trigger')
    picker.click()
    page.get_by_role('menuitem', name='Model settings').click()
    dialog = page.get_by_role('dialog')
    dialog.locator('.compatible-form input[type=url]').fill('https://model.example.test/v1')
    dialog.get_by_label('Custom API Key', exact=True).fill('test-only-credential')
    dialog.get_by_label('Custom API model', exact=True).fill('lab-model')
    click('Apply settings')
    dialog.get_by_role('button', name='Close', exact=True).click()
    assert picker.inner_text() == 'lab-model' and prompt.input_value() == question
    click('Agent team')
    assert picker.inner_text() == 'Local rules'
    click('Research Q&A')
    picker.click()
    menu = page.get_by_role('menu')
    assert menu.evaluate('el => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth')
    menu.get_by_text('Local library', exact=True).click()
    click('Send')
    page.locator('.chat-turn').last.wait_for()
    assert not requests
    picker.click()
    menu.get_by_text('lab-model', exact=True).click()
    prompt.fill(question)
    click('Send')
    page.get_by_text('Test model response', exact=True).first.wait_for()
    assert requests == ['lab-model']
    assert 'test-only-credential' not in page.evaluate('JSON.stringify(localStorage)')
    assert not unexpected, unexpected
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        try:
            check(b)
        finally:
            b.close()
    print('Passed: file:// study, trace export, hosted simulation, temporary session, reload and recovery.')
