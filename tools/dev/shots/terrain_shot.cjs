// Needs the dev server (npx vite --port 5199) and Playwright (NODE_PATH to its node_modules). Example jobs in docs/handoffs/TERRAIN.md.
// Pictures of a run on a map. Usage: node shot.cjs '<json jobs>' [scale]
// job: {tag, ids, map:{id,seed}, skin, theta, phi, radius, focus:[x,y,z]|'start'|'end'|'mid', drops:[[x,y,z]], secs, out, w, h}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids, colors: j.ids.map(() => null), world: 'earth', count: 10 };
    if (j.map) cur.map = j.map;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow' };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto('http://localhost:5199/marblemoose/', { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.waitForTimeout(800); await pg.evaluate('window.__man=true');
    for (let k = 0; k < 20; k++) { if (await pg.evaluate('!!window.__cb')) break; await pg.waitForTimeout(300); }
    if (j.hideUi) await pg.addStyleTag({ content: 'body > *:not(canvas):not(#app){visibility:hidden !important} canvas{visibility:visible !important}' });
    const info = await pg.evaluate((j) => {
      const M = window.marblemoose, v = M.view, sim = M.sim, run = M.run, sw = run.swept;
      let f = j.focus; const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
      if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1); else if (f === 'mid') f = P(Math.floor(sw.n / 2));
      const made = [];
      for (const d of (j.drops || [])) made.push(sim.spawnAt({ x: d[0], y: d[1], z: d[2] }, made.length));
      for (let k = 0; k < Math.round((j.secs || 0) * 120); k++) sim.step();
      for (const m of made) { const mesh = v.addMarble(m.racer); const p = m.body.translation(); mesh.position.set(p.x, p.y, p.z); }
      v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta; v.cam.phi = j.phi; v.cam.radius = j.radius; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
      const r0 = v.machineViews; v.machineViews = []; v.render(0.001, 0); v.render(0.001, 0); v.machineViews = r0;
      window.__url = document.querySelector('canvas').toDataURL('image/png');
      return { n: run.ids.length, ids: run.ids.join(' '), end: run.end, marbles: made.map(m => { const p = m.body.translation(); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; }), water: sim.water };
    }, j);
    const out = j.out || `/tmp/${j.tag}.png`;
    if (j.hideUi) await pg.screenshot({ path: out });
    else { const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); }
    console.log(j.tag, JSON.stringify(info), errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
