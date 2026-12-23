# Drives the editing UI with real pointer events at a given size and saves /tmp/ed_*.png. Needs `npx vite --port 5202`. Usage: python3 edit.py 1024 768
import sys, json
from playwright.sync_api import sync_playwright
W, H = int(sys.argv[1]), int(sys.argv[2]); tag = f'{W}x{H}'
IDS = ['start','chute','chute','loop','lift','station','rail','rail-l','station-end','straight','finish']
PROJ = """([ix, seg])=>{const v=marblemoose.view, r=marblemoose.run, L=r.centerOf(ix); const pts=L[Math.min(seg, L.length-1)]; const n=pts.length/3, k=3*Math.floor(n/2);
  const p=v.camera.position.clone().set(pts[k],pts[k+1],pts[k+2]); p.project(v.camera); return [(p.x+1)/2*innerWidth, (1-p.y)/2*innerHeight]}"""
log = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': W, 'height': H}); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('marblemoose.v2', JSON.stringify(%s));" % json.dumps({'v':2,'next':1,'current':{'ids':IDS,'colors':[None]*len(IDS),'world':'earth','count':10},'slots':[]}))
    pg.goto('http://localhost:5202/marblemoose/', wait_until='load'); pg.wait_for_function('window.marblemoose')
    pg.wait_for_timeout(1500)
    what = lambda: pg.evaluate("document.getElementById('edit').hidden ? '(none)' : document.querySelector('#edit .what').textContent")
    hint = lambda: pg.evaluate("document.getElementById('hint').hidden ? '' : document.getElementById('hint').textContent")
    def tap(ix, seg=0):
        x, y = pg.evaluate(PROJ, [ix, seg]); pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(60); pg.mouse.up(); pg.wait_for_timeout(400)
        return (round(x), round(y))
    def shot(name): pg.screenshot(path=f'/tmp/ed_{name}_{tag}.png'); log.append(f'{name}: bar={what()!r} hint={hint()!r}')
    shot('base')
    # A drag starting on a piece turns the camera and chooses nothing.
    th0 = pg.evaluate('marblemoose.view.cam.theta'); x, y = pg.evaluate(PROJ, [3, 0])
    pg.mouse.move(x, y); pg.mouse.down()
    for k in range(10): pg.mouse.move(x + 12 * (k + 1), y + 2 * k); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(300)
    log.append(f'drag: theta {th0:.2f} -> {pg.evaluate("marblemoose.view.cam.theta"):.2f}, bar={what()!r}'); print(log[-1], flush=True)
    pg.evaluate("(t)=>{const v=marblemoose.view; v.cam.theta=t; v.goal=null}", th0); pg.wait_for_timeout(300)
    log.append(f'tap loop at {tap(3)}'); shot('select'); print(log[-1], flush=True)
    pg.click('#ed-swap'); pg.wait_for_function('marblemoose.stats.verdicts > 0', timeout=30000); pg.wait_for_timeout(300)
    log.append('verdicts: ' + json.dumps(pg.evaluate('marblemoose.stats'))); print(log[-1], flush=True)
    log.append('tags: ' + json.dumps(pg.evaluate("[...document.querySelectorAll('#palette .piece:not([hidden])')].map(b=>b.querySelector('span').textContent+'='+(b.querySelector('.why')?.textContent||'ok'))"))); print(log[-1], flush=True)
    shot('swap')
    pg.click('#palette .piece.no:not([hidden])', force=True); pg.wait_for_timeout(500); shot('swap_refused')
    pg.click('#ed-back'); pg.click('#ed-done'); pg.wait_for_timeout(300)
    log.append(f'tap chute at {tap(1)}'); pg.click('#ed-delete'); pg.wait_for_timeout(500); shot('refused'); print(log[-1], flush=True)
    pg.click('#ed-done')
    log.append(f'tap station at {tap(5, 0)}'); shot('station'); print(log[-1], flush=True)
    pg.click('#ed-delete'); pg.wait_for_timeout(300); shot('line_confirm')
    pg.click('#ed-yes'); pg.wait_for_timeout(800); log.append('after: ' + ' '.join(pg.evaluate('marblemoose.run.ids'))); print(log[-1]); shot('line_deleted')
    pg.click('#back', force=True); pg.wait_for_timeout(800); log.append('undo: ' + ' '.join(pg.evaluate('marblemoose.run.ids'))); print(log[-1])
    # Mid-race: GO, then swap a piece near the end for another.
    pg.click('#go'); pg.click('.mp-start'); pg.wait_for_timeout(4000); log.append(f'racing: {pg.evaluate("marblemoose.sim.marbles.length")} marbles'); print(log[-1])
    pg.click('#follow'); pg.evaluate('marblemoose.view.frame(marblemoose.run); marblemoose.view.cam.radius*=1.35; marblemoose.view.radiusGoal=null')
    pg.wait_for_timeout(1500); log.append(f'tap straight at {tap(9)}: {what()}'); print(log[-1], flush=True); shot('midrace_sel'); pg.click('#ed-swap'); pg.wait_for_function('marblemoose.stats.verdicts > 0 && document.querySelectorAll("#palette .piece.wait:not([hidden])").length===0', timeout=30000); print(log[-1], flush=True)
    pg.click('#palette .piece:not([hidden]):not(.no)'); pg.wait_for_timeout(600)
    log.append(f'after swap mid-race: {pg.evaluate("marblemoose.sim.marbles.length")} marbles; ids ' + ' '.join(pg.evaluate('marblemoose.run.ids'))); shot('midrace'); print(log[-1], flush=True)
    log.append(f'errors: {errs}'); print(log[-1], flush=True)
    b.close()
print('\n'.join(log))
