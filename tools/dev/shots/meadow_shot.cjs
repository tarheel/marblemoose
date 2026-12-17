// Needs the dev server (npx vite --port 5199) and Playwright. Pictures of one view at several graphics levels on one page
// load, for the realistic Meadow (docs/handoffs/SCENERY.md). Waits for the Meadow assets when a level wants them.
// Usage: node meadow_shot.cjs '<json jobs>' [scale]
// job: {tag, ids, map:{id,seed}, skin, theta, phi, radius, focus:[x,y,z]|'start'|'end'|'mid', qualities:['simple','nice'], out:'/tmp/shots/{tag}-{q}.png', w, h, port, pre (code run before drawing), hideProps}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids || ['start'], colors: (j.ids || ['start']).map(() => null), world: 'earth', count: 10 };
    if (j.map) cur.map = j.map;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: (j.qualities || ['simple'])[0], showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5199}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.waitForTimeout(800); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (const q of j.qualities || ['simple']) {
      // Let the real frame loop run while assets arrive (they load only when the game draws), then stop it.
      await pg.evaluate(q => { window.__man = false; if (window.__cb) { const f = window.__cb; window.__cb = null; requestAnimationFrame(f); } const v = window.marblemoose.view; v.setQuality(q); v.setMachines(window.marblemoose.sim.machines, window.marblemoose.run); }, q);
      const t0 = Date.now();
      for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
      const waited = Date.now() - t0;
      await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
      const info = await pg.evaluate(async ([j, q]) => {
        const M = window.marblemoose, v = M.view, sim = M.sim, run = M.run, sw = run.swept;
        let f = j.focus || 'mid'; const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
        if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1); else if (f === 'mid') f = P(Math.floor(sw.n / 2));
        v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 0.98; v.cam.radius = j.radius ?? 40; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        if (j.hideProps) v.scenery.group.visible = false;
        const r0 = v.machineViews; v.machineViews = [];
        if (j.pre) await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', 'sim', 'run', j.pre))(M, v, sim, run);
        await v.warm();
        v.render(0.001, 0); v.render(0.001, 0);
        v.machineViews = r0;
        const info = v.renderer.info.render;
        window.__url = document.querySelector('canvas').toDataURL('image/png');
        return { q: v.graphics, calls: info.calls, tris: info.triangles, props: v.scenery.stats };
      }, [j, q]);
      const out = (j.out || '/tmp/shots/{tag}-{q}.png').replace('{tag}', j.tag).replace('{q}', q);
      const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
      console.log(j.tag, q, `waited ${waited} ms`, JSON.stringify(info), errs.join(' | '));
      errs.length = 0;
    }
    await pg.close();
  }
  await b.close();
})();
