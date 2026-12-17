// Needs the dev server (npx vite --port 5199) and Playwright (NODE_PATH=$(npm root -g)). Like scene_shot.cjs, but one page
// load draws the same view at several graphics levels (View.setQuality), for comparing them. Settings start at
// `graphics` (default 'simple'). Usage: node looks_shot.cjs '<json jobs>' [scale]
// job: {tag, variants:[{hemi, env, sun, ...}] (try other View.LIGHT numbers at the levels other than simple; pictures named {q}0, {q}1, ...), ids, map:{id,seed}, skin, theta, phi, radius, focus:[x,y,z]|'start'|'end'|'mid', pre, qualities:['simple','nice'],
//       out:'/tmp/shots/{tag}-{q}.png', w, h, port, machines:true (let mechanisms' views update at clock `clock`)}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' || m.text().startsWith('[shot]')) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids || ['start'], colors: (j.ids || ['start']).map(() => null), world: 'earth', count: 10 };
    if (j.map) cur.map = j.map;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: j.graphics || 'simple', showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5199}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.waitForTimeout(800); await pg.evaluate('window.__man=true');
    for (let k = 0; k < 20; k++) { if (await pg.evaluate('!!window.__cb')) break; await pg.waitForTimeout(300); }
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    const runs = [];
    for (const q of j.qualities || ['simple']) for (const [vi, vr] of (q === 'simple' ? [null] : j.variants || [null]).entries()) runs.push([q, vi, vr]);
    for (const [q, vi, vr] of runs) {
      const info = await pg.evaluate(async ([j, q, vr]) => {
        const M = window.marblemoose, v = M.view, sim = M.sim, run = M.run, sw = run.swept;
        // A variant tries other light numbers for this level (View.LIGHT) without changing the code.
        if (vr) { const L = v.constructor.LIGHT[q]; v.__orig ??= JSON.parse(JSON.stringify(v.constructor.LIGHT)); Object.assign(L, v.__orig[q], vr); v.setQuality('simple'); }
        if (v.setQuality) { v.setQuality(q); v.setMachines(sim.machines, run); }
        let f = j.focus || 'mid'; const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
        if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1); else if (f === 'mid') f = P(Math.floor(sw.n / 2));
        v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 0.98; v.cam.radius = j.radius ?? 40; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        const r0 = v.machineViews; if (!j.machines) v.machineViews = [];
        let out = null;
        if (j.pre) out = await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', 'sim', 'run', j.pre))(M, v, sim, run);
        v.render(0.001, j.clock || 0); v.render(0.001, j.clock || 0);
        if (j.post) out = await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', 'sim', 'run', j.post))(M, v, sim, run) ?? out;
        v.render(0.001, j.clock || 0);
        v.machineViews = r0;
        const info = v.renderer.info.render;
        window.__url = document.querySelector('canvas').toDataURL('image/png');
        return { q: v.graphics ?? 'main', calls: info.calls, tris: info.triangles, out };
      }, [j, q, vr]);
      const out = (j.out || '/tmp/shots/{tag}-{q}.png').replace('{tag}', j.tag).replace('{q}', vr ? q + vi : q);
      const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
      console.log(j.tag, q, vr ? JSON.stringify(vr) : '', JSON.stringify(info), errs.join(' | '));
      errs.length = 0;
    }
    await pg.close();
  }
  await b.close();
})();
