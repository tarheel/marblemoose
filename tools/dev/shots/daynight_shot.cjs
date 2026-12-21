// Pictures of one skin at several times of day (Los Angeles, 2026-12-21 by default). Needs the dev server (npx vite --port 5199).
// Usage: node daynight_shot.cjs '[{"skin":"meadow","graphics":"simple","phi":1.45,"radius":45,"times":["2026-12-21T14:58:00Z"],"thetas":[-1.36]}]'  -> /tmp/dn/<skin>-<graphics>-<k>.jpg
// node shot.cjs '<json>' : jobs [{skin, graphics, times:[iso...], out}] -> one png per time
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: 800, height: 600 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const ids = 'start long long long long spiral-l spiral-l straight finish'.split(' ');
    const store = { v: 2, next: 1, current: { ids, colors: ids.map(() => null), world: 'earth', count: 10, map: { id: 'hills', seed: 3 } }, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin, graphics: j.graphics || 'simple', talk: 'off' };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto('http://localhost:5199/marblemoose/?nosplash', { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.waitForTimeout(1500);
    if (j.graphics && j.graphics !== 'simple') {
      await pg.evaluate(q => { const v = window.marblemoose.view; v.setQuality(q); v.setMachines(window.marblemoose.sim.machines, window.marblemoose.run); }, j.graphics);
      for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    }
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    await pg.evaluate('window.marblemoose.view.warm()');
    // Render one night frame first and wait, so the star catalog (fetched at the first dusk) is in.
    await pg.evaluate(t => { const v = window.marblemoose.view; v.clock.time = () => Date.parse(t); v.daySnap(); v.render(0.001, 0); }, j.times[0]);
    await pg.waitForTimeout(1500);
    for (const [k, t] of j.times.entries()) {
      await pg.evaluate(([t, j]) => {
        const v = window.marblemoose.view, sw = window.marblemoose.run.swept;
        v.clock.place = { lat: 34.1, lon: -118.2 }; v.clock.days = new Map(); v.clock.time = () => Date.parse(t); v.daySnap();
        const f = [sw.P[3 * 20], sw.P[3 * 20 + 1], sw.P[3 * 20 + 2]];
        v.goal = null; v.radiusGoal = null; v.cam.theta = (j.thetas ? j.thetas[j.k] : j.theta) ?? 0.65; if (v.cam.theta === 'moon') { v.render(0.001, 0); const m = v.nightSky.group.children.find(o => o.material && o.material.uniforms && o.material.uniforms.light).position; v.cam.theta = Math.atan2(-m.x, -m.z); } v.cam.phi = j.phi ?? 1.2; v.cam.radius = j.radius ?? 40; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        const r0 = v.machineViews; v.machineViews = []; v.render(0.001, 0); v.render(0.001, 0); v.machineViews = r0;
        window.__url = document.querySelector('canvas').toDataURL('image/jpeg', 0.85);
      }, [t, { ...j, k }]);
      const url = await pg.evaluate('window.__url');
      fs.mkdirSync('/tmp/dn', { recursive: true }); fs.writeFileSync(`/tmp/dn/${j.skin}-${j.graphics || 'simple'}-${k}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log(j.skin, errs.slice(0, 3).join(' | '));
    await pg.close();
  }
  await b.close();
})();
