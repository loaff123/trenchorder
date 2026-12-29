from playwright.sync_api import sync_playwright
import shutil,sys
from pathlib import Path
src=Path(__file__).resolve().parent
axe=Path(sys.argv[1]) if len(sys.argv)>1 else src / 'qa/node_modules/axe-core/axe.min.js'
fail=0
with sync_playwright() as pw:
    from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
    import threading
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=src))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    b=pw.chromium.launch(executable_path=shutil.which('chromium'))
    for w in (1366,320):
        p=b.new_page(viewport={'width':w,'height':850})
        p.goto('http://127.0.0.1:%s/'%server.server_port,wait_until='networkidle')
        p.route('**/axe.min.js',lambda route:route.fulfill(path=axe,content_type='text/javascript'))
        p.add_script_tag(url='./axe.min.js')
        for stage in ['default','pair','lang','help','edit','open']:
            if stage=='open':
                p.locator('#edit').click()
                p.locator('#lines').fill('Wall,Floor,!\nFloor,Wall,!')
                p.locator('#apply').click()
            elif stage=='pair':p.locator('#matrix button[aria-pressed=true]').press('ArrowLeft')
            elif stage!='default':
                p.locator('#'+stage).click()
            result=p.evaluate("""async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return [r.passes.length,r.violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,3),v.nodes[0].failureSummary]),r.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target]))]}""")
            nodes=[]
            for rule,selectors in result[2]:
                assert rule=='color-contrast' and len(selectors)==1,(rule,selectors)
                nodes.append(selectors[0])
            ratios=p.evaluate("""selectors=>selectors.map(sel=>{
                    const e=document.querySelector(sel)
                    const style=getComputedStyle(e)
                    function luminance(color){
                        if(!color.startsWith('rgb('))throw Error(color)
                        const channels=color.match(/[0-9]+/g).map(v=>v/255)
                            .map(f=>f<=0.04045?f/12.92:((f+0.055)/1.055)**2.4)
                        return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722
                    }
                    let bg=e
                    while(getComputedStyle(bg).backgroundColor==="rgba(0, 0, 0, 0)") bg=bg.parentElement
                    const a=luminance(style.color)
                    const colors=[getComputedStyle(bg).backgroundColor]
                    if(style.backgroundImage!=='none'){
                        const stops=style.backgroundImage.match(/rgb[(][0-9, ]+[)]/g)
                        if(!stops)throw Error(style.backgroundImage)
                        colors.push(...stops)
                    }
                    return Math.min(...colors.map(luminance).map(b=>(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)))
                })""",nodes)
            assert all(c>=4.5 for c in ratios)
            ratios=[round(c,2) for c in ratios]
            print(w,stage,'passes',result[0],'violations',result[1],'incomplete contrast nodes',len(ratios),'min computed',min(ratios,default=None))
            if result[1]:fail+=1
            if stage in ('help','edit'):p.keyboard.press('Escape')
    b.close()
    server.shutdown()
sys.exit(int(fail>0))
