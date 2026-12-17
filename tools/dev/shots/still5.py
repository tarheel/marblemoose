import sys, json, base64
from playwright.sync_api import sync_playwright
# jobs: [tag, ids, phase, t, theta, phi, radius, focus]  focus: [x,y,z] or "car" (front car) or "line" (frame the whole run)
jobs=json.loads(sys.argv[1])
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])
    for tag,ids,phase,t,th,ph,rad,focus in jobs:
        pg=b.new_page(viewport={'width':1024,'height':768}); errs=[]
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.add_init_script("""const real=requestAnimationFrame.bind(window); window.__cb=null; window.__man=false; window.requestAnimationFrame=f=>{ if(window.__man){window.__cb=f;return 0;} return real(f); };
          localStorage.setItem('marblemoose.v2', JSON.stringify(%s));""" % json.dumps({'v':2,'next':1,'current':{'ids':ids,'colors':[None]*len(ids),'world':'earth','count':10},'slots':[]}))
        pg.goto('http://localhost:5199/marblemoose/?coaster', wait_until='load'); pg.wait_for_function('window.marblemoose')
        pg.wait_for_timeout(800); pg.evaluate('window.__man=true')
        for _ in range(20):
            if pg.evaluate('!!window.__cb'): break
            pg.wait_for_timeout(300)
        info=pg.evaluate("""([phase,t])=>{const v=marblemoose.view; v.render=v.render.bind(v); const co=marblemoose.sim.machines.find(m=>m.kind==='coaster');
           if(!co) return 'no coaster; ids='+document.querySelectorAll('.piece:not([hidden])').length;
           const tr=co.track; let target=null;
           if(t==='looptop'){let b=-1;for(let i=0;i<tr.n;i++) if((tr.flags[i]&2)&&(b<0||tr.P[3*i+1]>tr.P[3*b+1])) b=i; target=b*tr.ds;}
           else if(t==='drop'){let b=0;for(let i=0;i<tr.n;i++) if(!(tr.flags[i]&2)&&tr.T[3*i+1]<tr.T[3*b+1]) b=i; target=b*tr.ds;}
           else if(t==='turn'){let b=0,bk=0;for(let i=0;i<tr.n;i++){const k=Math.hypot(tr.K[3*i],tr.K[3*i+2]); if(!(tr.flags[i]&2)&&Math.abs(tr.T[3*i+1])<0.05&&k>bk){bk=k;b=i;}} target=b*tr.ds;}
           else if(typeof t==='string'&&t.startsWith('s=')) target=+t.slice(2);
           else if(typeof t==='string'&&t.startsWith('creep')){ co.bay=0; co.creep=+t.slice(5); t=0.5; }
           else if(t==='bay1'){ co.bay=1; co.creep=-1; t=0.5; }
           if(target!==null){let lo=0,hi=tr.duration; for(let k=0;k<60;k++){const m=(lo+hi)/2; if(tr.sAt(m)<target) lo=m; else hi=m;} t=lo; phase='out';}
           co.phase=phase; co.t=t; if(phase==="back") co.from=co.track.s1; if(phase==="tip"){co.flare=1; co.bar=[1.75,1.75];} if(phase==='out'){co.bar=[0.12,0.12];} co.place(true); const mv=v.machineViews.find(x=>x.group.userData.coaster); if(mv) for(let k=1;k<=12;k++) mv.update(marblemoose.sim.clock+k*0.1);
           const p=co.poses(); return {t:t, q:tr.qAt(co.s()), s:co.s(), car:[p[0].x,p[0].y,p[0].z], up:p[0].up, dur:co.track.duration, s1:co.track.s1, shown:document.querySelectorAll('.piece:not([hidden])').length};}""",[phase,t])
        if focus in ('car','ride'): f=info['car']
        else: f=focus
        pg.evaluate("([th,ph,rad,fx,fy,fz])=>{const v=marblemoose.view; v.goal=null; v.radiusGoal=null; v.cam.theta=th; v.cam.phi=ph; v.cam.radius=rad; v.focus.set(fx,fy,fz); v.target.copy(v.focus);}",[th,ph,rad]+list(f))
        if focus=='ride':
            pg.evaluate("async()=>{const R=await import('/marblemoose/src/coasterRide.ts'); const co=marblemoose.sim.machines.find(m=>m.kind==='coaster'); const b=R.rideEyeBuf(); R.rideEye(co,b); const v=marblemoose.view, V=v.camera.position.constructor; v.ride={eye:new V(...b.eye), look:new V(...b.look), up:new V(...b.up)}; v.machineViews.forEach(x=>x.update(marblemoose.sim.clock+1.3)); const r0=v.machineViews; v.machineViews=[]; v.render(1.0,0); v.machineViews=r0;}")
        url=pg.evaluate("(()=>{const v=marblemoose.view; v.machineViews.forEach(x=>x.update(marblemoose.sim.clock+1.3)); const r0=v.machineViews; v.machineViews=[]; v.render(0.001, 0); v.render(0.001, 0); v.machineViews=r0; return document.querySelector('canvas').toDataURL('image/jpeg',0.9)})()")
        open(f'/tmp/{tag}.jpg','wb').write(base64.b64decode(url.split(',')[1]))
        print(tag, json.dumps(info), errs); pg.close()
    b.close()
