// Pictures of the pinball table (needs npx vite --port 5199; NODE_PATH to Playwright). Usage: node pinball_shot.cjs <json jobs> [scale]. job: {ids, out, theta, phi, radius, focus:[along, across] on the table, drops:[[along, across]], secs, untilFlip, flips, lanes, bumpers}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids.split(' '), colors: j.ids.split(' ').map(() => null), world: 'earth', count: 10 };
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
    const info = await pg.evaluate((j) => {
      const M = window.marblemoose, v = M.view, sim = M.sim;
      const pb = sim.machines.find(m => m.kind === 'pinball');
      const made = [];
      for (const d of (j.drops || [])) { const p = pb.world(d[0], 0.23, d[1]); made.push(sim.spawnAt(p, made.length)); }
      for (let k = 0; k < Math.round((j.secs || 0) * 120); k++) { sim.step(); sim.events.length = 0; if (j.untilFlip && k > 60 && Math.max(...pb.flips) > 0.7) break; }
      for (const m of made) { const mesh = v.addMarble(m.racer); const p = m.body.translation(); mesh.position.set(p.x, p.y, p.z); }
      if (j.flips) { pb.flips = j.flips; }
      if (j.lanes) pb.lanes = j.lanes;
      if (j.bumpers) pb.bumpers = j.bumpers;
      const f = pb.world(j.focus[0], 0, j.focus[1]);
      v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta; v.cam.phi = j.phi; v.cam.radius = j.radius; v.focus.set(f.x, f.y, f.z); v.target.copy(v.focus);
      v.render(0.001, j.clock || 0.1); v.render(0.001, j.clock || 0.1);
      window.__url = document.querySelector('canvas').toDataURL('image/png');
      return { yaw: pb.spec.yaw, o: pb.spec.o };
    }, j);
    const url = await pg.evaluate('window.__url'); fs.writeFileSync(j.out, Buffer.from(url.split(',')[1], 'base64'));
    console.log(j.out, JSON.stringify(info), errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
