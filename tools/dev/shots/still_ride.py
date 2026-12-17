import sys, json, base64
from playwright.sync_api import sync_playwright
jobs=json.loads(sys.argv[1])  # [[tag, ids, t, theta, phi, radius, fx, fy, fz]]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])
    for tag,ids,t,th,ph,rad,fx,fy,fz in jobs:
        pg=b.new_page(viewport={'width':1024,'height':768}); errs=[]
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.add_init_script("""const real=requestAnimationFrame.bind(window); window.__cb=null; window.__man=false; window.requestAnimationFrame=f=>{ if(window.__man){window.__cb=f;return 0;} return real(f); };
          localStorage.setItem('marblemoose.v2', JSON.stringify(%s));""" % json.dumps({'v':2,'next':1,'current':{'ids':ids,'colors':[None]*len(ids),'world':'earth','count':10},'slots':[]}))
        pg.goto('http://localhost:5199/marblemoose/', wait_until='load'); pg.wait_for_function('window.marblemoose')
        pg.wait_for_timeout(800); pg.evaluate('window.__man=true')
        for _ in range(20):
            if pg.evaluate('!!window.__cb'): break
            pg.wait_for_timeout(300)
        pg.evaluate("window.__r=marblemoose.view.render.bind(marblemoose.view); window.__t=performance.now(); marblemoose.view.render=()=>{}; document.getElementById('follow').click(); document.getElementById('ride').click(); if(%s>0) document.getElementById('go').click()" % t)
        pg.evaluate("n=>{for(let i=0;i<n;i++){const f=window.__cb; window.__cb=null; window.__t+=50; f(window.__t);} }", int(t/0.05)+1)
        pg.evaluate("([th,ph,rad,fx,fy,fz])=>{const v=marblemoose.view; v.goal=null; v.radiusGoal=null; v.cam.theta=th; v.cam.phi=ph; v.cam.radius=rad; v.focus.set(fx,fy,fz); v.target.copy(v.focus);}",[th,ph,rad,fx,fy,fz])
        url=pg.evaluate("(()=>{window.__info=JSON.stringify({ride:!!marblemoose.view.ride, follow:document.getElementById('follow').getAttribute('aria-pressed'), rideBtn:document.getElementById('ride').getAttribute('aria-pressed'), hidden:document.getElementById('ride').hidden, phase:marblemoose.sim.machines.find(m=>m.kind==='coaster').phase}); window.__r(1.0, marblemoose.sim.clock); window.__r(0.001, marblemoose.sim.clock); return document.querySelector('canvas').toDataURL('image/jpeg',0.9)})()")
        open(f'/tmp/{tag}.jpg','wb').write(base64.b64decode(url.split(',')[1]))
        print(tag, pg.evaluate('window.__info'), errs); pg.close()
    b.close()
