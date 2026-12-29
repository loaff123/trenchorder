"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    def ready():
        expect(L('#summary b').nth(0)).to_have_text('5')
        expect(L('#summary b').nth(1)).to_have_text('7')
        expect(L('#matrix button')).to_have_count(56)
        expect(L('#cards')).to_contain_text('3 / 7')
        expect(L('#cards')).to_contain_text('4 / 7')
        expect(L('#rows button')).to_have_count(15)
        layout()

    def download(id):
        page.wait_for_timeout(180)
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="input" else click(id)
        return d.value.path().read_bytes()

    def verify(small=False):
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'input.json'
            f=Path(tmp)/'report.json'
            j.write_bytes(download('input'))
            f.write_bytes(download('report'))
            data=json.loads(f.read_bytes())
            assert data['job']==json.loads(j.read_bytes())
            def cli(*args):
                return subprocess.check_output(['node','cli.mjs',*args],cwd=ROOT)
            assert cli('verify',j,f)==b'Verified\n'
            raw=download('csv')
            assert raw==cli('csv',j)
            assert len(raw.splitlines())==len(data['pairs'])+1
            if small:
                from reference import check as exhaustive
                assert exhaustive(data)

    page.goto(url,wait_until='networkidle')
    ready()
    for lang in ('en','zh'):
        if w<=390:
            L('h1').tap()
        page.mouse.move(1,1)
        page.wait_for_timeout(250)
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)
        if lang=='en':
            if w<=390:
                L('#lang').tap()
            else:
                L('#lang').press('Enter')
            expect(L('h1')).to_have_text('地层关系复核')
            layout()
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    click('lang')
    verify(True)
    L('#matrix button[aria-pressed=true]').press('ArrowLeft')
    expect(L('#focus')).to_have_text('Wall / Base')
    expect(L('#cards')).to_contain_text('Impossible')
    expect(L('#cards')).to_contain_text('Fixed path — Base → Wall')
    rec=L('#rows button').nth(10)
    rec.tap() if w<=390 else rec.press('Enter')
    expect(L('#focus')).to_have_text('Silt / Fill')
    expect(L('#cards')).to_contain_text('(+4)')
    expect(L('#cards')).to_contain_text('tie at weight 6')
    click('edit')
    lines=L('#lines').input_value()
    L('#lines').fill('Wall,Floor,!\nFloor,Wall,!')
    click('apply')
    expect(L('#invalid')).to_contain_text('Wall → Floor → Wall')
    expect(L('#summary b').nth(0)).to_have_text('5')
    L('#lines').fill(lines.replace('Silt,Fill,2','Silt,Fill,6'))
    click('apply')
    expect(L('#cards')).to_contain_text('17 / 24')
    expect(L('#cards')).to_contain_text('7 / 24')
    verify(True)
    click('edit')
    L('#ids').fill('A,B')
    L('#lines').fill('')
    click('apply')
    expect(L('#cards')).to_contain_text('1 / 2')
    L('#matrix button[aria-pressed=true]').press('ArrowRight')
    expect(L('#focus')).to_have_text('B / A')
    expect(L('#matrix button[aria-pressed=true]')).to_be_focused()
    click('edit')
    job=json.loads((ROOT/'evidence/benchmark.json').read_bytes())['stress']['job']
    L('#ids').fill(','.join(job['ids']))
    L('#lines').fill('\n'.join(f"{a},{b},{w or '!'}" for a,b,w in job['claims']))
    click('apply')
    expect(L('#rows button')).to_have_count(120)
    expect(L('#matrix button')).to_have_count(306)
    verify()
    layout()
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print("PASS",w,h,"EN ZH, pair audit, tie, cycle, keyboard, CSV, report, invalid, maximum size, reload, console",flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/trenchorder/'
        else:
            stage=Path(temp)/'trenchorder'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/trenchorder/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/courtyard.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Example unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/courtyard.json')
            p.reload()
            expect(p.locator('#focus')).to_have_text('Wall / Floor')
            p.close()
            delayed=browser.new_page()
            waiting=[]
            delayed.route('**/examples/courtyard.json',lambda route:waiting.append(route))
            delayed.goto(url,wait_until='domcontentloaded')
            delayed.locator('#edit').click()
            delayed.locator('#apply').click()
            expect(delayed.locator('#focus')).to_have_text('A / B')
            waiting[0].continue_()
            expect(delayed.locator('#reset')).to_be_enabled()
            expect(delayed.locator('#focus')).to_have_text('A / B')
            delayed.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
