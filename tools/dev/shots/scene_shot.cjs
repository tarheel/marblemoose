// Needs the dev server (npx vite --port 5199) and Playwright. Like terrain_shot.cjs, plus a script to run before the
// picture (`pre`: JavaScript with M (window.marblemoose), v (the view), sim, run, THREE-free) and the view's own clock
// advanced by `advance` seconds without drawing (v.advance, for the sky and passers-by), then one frame drawn.
// Usage: node scene_shot.cjs '<json jobs>' [scale]
// job: {tag, ids, map:{id,seed}, skin, theta, phi, radius, focus:[x,y,z]|'start'|'end'|'mid', pre, advance, out, w, h, fov}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error' || m.text().startsWith('[shot]')) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids || ['start'], colors: (j.ids || ['start']).map(() => null), world: 'earth', count: 10 };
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
    if (j.hideUi !== false) await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    const info = await pg.evaluate(async (j) => {
      const M = window.marblemoose, v = M.view, sim = M.sim, run = M.run, sw = run.swept;
      let f = j.focus || 'mid'; const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
      if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1); else if (f === 'mid') f = P(Math.floor(sw.n / 2));
      v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 0.98; v.cam.radius = j.radius ?? 40; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
      const r0 = v.machineViews; v.machineViews = [];
      let out = null;
      if (j.pre) out = await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', 'sim', 'run', j.pre))(M, v, sim, run);
      v.render(0.001, 0);
      if (j.advance && v.advance) v.advance(j.advance);
      v.render(0.001, 0);
      if (j.post) out = await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', 'sim', 'run', j.post))(M, v, sim, run) ?? out;
      v.render(0.001, 0);
      v.machineViews = r0;
      const info = v.renderer.info.render;
      window.__url = document.querySelector('canvas').toDataURL('image/png');
      return { calls: info.calls, tris: info.triangles, out };
    }, j);
    const out = j.out || `/tmp/shots/${j.tag}.png`;
    const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log(j.tag, JSON.stringify(info), errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
