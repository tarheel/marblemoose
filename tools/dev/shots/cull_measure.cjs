// Needs the dev server (npx vite --port 5231 --strictPort) and Playwright. Measures the props' patch culling
// (src/scenery3d.ts `cull`): draw calls and triangles submitted in a frame (three.js renderer.info, shadow pass
// included) with culling on and off, from the usual camera, a close one and a ride-like low view, and saves both
// pictures (`{out}-{case}-{on|off}.png`) to compare pixel for pixel. The page's own frame loop is stopped.
// Usage: node cull_measure.cjs '<json jobs>'   job: {tag, skin, quality, map: {id, seed}, out}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: 800, height: 520 } }); const errs = [];
    pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const cur = { ids: ['start', 'curve-l', 'chute', 'uturn-r', 'finish'], colors: [null, null, null, null, null], world: 'earth', count: 10, map: j.map || { id: 'flat', seed: 0 } };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: j.quality || 'simple', showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__man = false;
      window.requestAnimationFrame = f => (window.__man ? 0 : real(f));
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify({ v: 2, next: 1, current: cur, slots: [] }), JSON.stringify(sett)]);
    await pg.goto('http://localhost:5231/marblemoose/', { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(1500);
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.waitForTimeout(800);
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    const res = await pg.evaluate(() => {
      const v = window.marblemoose.view, out = {}, life = v.life.group.visible;
      v.life.group.visible = false;   // (passers-by move; leave them out of the comparison)
      const r0 = v.cam.radius, f0 = v.focus.clone(), t0 = v.target.clone();
      const cases = {
        usual: () => { v.ride = null; v.cam.radius = r0; v.focus.copy(f0); v.target.copy(t0); },
        close: () => { v.ride = null; v.cam.radius = 8; v.focus.copy(f0); v.target.copy(t0); },
        ride: () => { const e = f0.clone().set(f0.x + 6, v.terrain.height(f0.x + 6, f0.z + 6) + 2.5, f0.z + 6); v.ride = { eye: e, look: e.clone().add(f0.clone().set(-10, -1.2, -10)), up: f0.clone().set(0, 1, 0) }; },
      };
      for (const [name, set] of Object.entries(cases)) {
        // (The ride view blends in over time: once, before both pictures, so the sky has not moved between them.)
        if (name === 'ride') { set(); v.render(1, 0); v.render(1, 0); }
        // (A few still frames first, so whichever picture comes first is not the one the sky settles in.)
        set(); for (let i = 0; i < 3; i++) v.render(1e-6, 0);
        for (const on of [true, false]) {
          set(); v.scenery.culling = on;
          v.goal = null; v.radiusGoal = null;
          for (let i = 0; i < 3; i++) v.render(1e-6, 0);
          const info = v.renderer.info.render;
          out[`${name}-${on ? 'on' : 'off'}`] = { calls: info.calls, triangles: info.triangles, props: v.scenery.stats.shown, propTris: Math.round(v.scenery.stats.triangles), png: document.querySelector('canvas').toDataURL('image/png') };
        }
      }
      v.life.group.visible = life;
      return out;
    });
    for (const [k, x] of Object.entries(res)) { fs.writeFileSync(`${j.out || '/tmp/cull/' + j.tag}-${k}.png`, Buffer.from(x.png.split(',')[1], 'base64')); delete x.png; }
    console.log(j.tag, JSON.stringify(res), errs.slice(0, 2).join(' | '));
    await pg.close();
  }
  await b.close();
})();
