// Needs the dev server (npx vite --port 5231 --strictPort) and Playwright. Films Candy's unicorn taking off or landing
// (src/candyFlight.ts, src/core/wander.ts, src/life3d.ts) with the page's clock stepped by hand at 60 a second: a
// straight walk on Flat (or a map), the planner stopped and its random source seeded, so a job draws the same frames
// every time. JPEG frames go to `{out}-{k}.jpg`; tools/dev/shots/air_sheet.py lays them out and makes a GIF.
// Usage: node air_film.cjs '<json jobs>'
// job: {tag, mode: 'up'|'down', quality, out ('/tmp/air/{tag}'), w, hgt, theta, phi, radius, fh (focus height),
//       from, to (seconds from the take-off's start, or the landing's touch-down), frames, map, at ([x, z, angle]),
//       follow (camera focus follows the unicorn), wings (seconds of walk before take-off)}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: j.w || 640, height: j.hgt || 420 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (m.text().startsWith('DBG')) console.log(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: ['start'], colors: [null], world: 'earth', count: 10, map: j.map || { id: 'flat', seed: 0 } };
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: 'candy', graphics: j.quality || 'simple', showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(800);
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.waitForFunction("window.marblemoose.view.life.wander.skin === 'candy' && window.marblemoose.view.life.wander.species.some(q => q.id === 'unicorn')");
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    const pass = async (shots) => pg.evaluate(async ([j, shots]) => {
      const M = window.marblemoose, v = M.view, W = v.life.wander, dt = 1 / 60;
      let s = 7; W.rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      for (const p of W.parties) p.active = false;
      W.eye.on = false;
      const S = W.species.find(q => q.id === 'unicorn'), keepSp = W.species;
      const A = j.at || [-40, 25, 0], ux = Math.cos(A[2]), uz = Math.sin(A[2]), n = 60;
      // One unicorn on a straight path: it lands at the path's start, or takes off after walking a while.
      W.species = [{ ...S, group: [1, 1], pause: undefined, fly: { every: [j.wings ?? 3, j.wings ?? 3], arrive: j.mode === 'down' ? 1 : 0 } }];
      const plan = W.plan;
      W.plan = (p) => { p.n = n; p.loopFrom = -1; for (let k = 0; k < n; k++) { p.path[2 * k] = A[0] + ux * (k * 1.5 + (j.mode === 'down' ? 0 : 0)); p.path[2 * k + 1] = A[1] + uz * k * 1.5; } W.measure(p); return true; };
      window.__spawn ??= W.spawn; window.__spot = null; W.wait = 0; const ok = window.__spawn.call(W); W.plan = plan; W.species = keepSp; W.spawn = () => false; W.wait = 1e9;
      const p = W.parties.find(q => q.active);
      if (!p) return { t0: -1, frames: {}, info: { ok, sp: W.species.map(q => q.id), terrain: !!W.terrain } };
      if (j.mode !== 'down') p.s = 10;
      v.goal = null; v.radiusGoal = null; v.cam.phi = j.phi ?? 1.25; v.cam.radius = j.radius ?? 30;
      v.track.visible = false; v.marker.visible = false;
      for (const m of v.machineViews) if (m.group) m.group.visible = false;
      let t0 = -1, frames = {}, info = { ok, state: p.state, spot: W.spotClear(p.spec, p.path[0], p.path[1]), air: W.airClear(p.air) };
      const total = shots ? Math.max(...shots) + 1 : 60 * 60;
      const pose = { x: 0, y: 0, z: 0, air: {} };
      for (let k = 0; k < total; k++) {
        v.life.tick(dt, v.target);
        if (t0 < 0 && ((j.mode === 'up' && p.state === 'up' && p.airGo) || (j.mode === 'down' && p.landed))) { t0 = k; info.secs = p.air.secs; info.at = p.air.at; info.spot = [p.air.gx, p.air.gz]; }
        if (!shots && t0 >= 0 && k > t0 + 60 * (j.to ?? 6) + 2) break;
        if (shots && shots.includes(k)) {
          W.pose(p, 0, pose);
          const sp = window.__spot || [p.air.gx, p.air.gz];
          window.__spot = sp;
          const fx = j.follow ? pose.x : sp[0], fz = j.follow ? pose.z : sp[1];
          const fy = j.follow ? pose.y + (j.fh ?? 1) : v.terrain.height(fx, fz) + (j.fh ?? 1);
          v.cam.theta = Math.atan2(-uz, ux) + Math.PI / 2 + (j.theta ?? 0.4);
          v.focus.set(fx, fy, fz); v.target.copy(v.focus);
          const st = v.life.tick; v.life.tick = () => {}; v.render(1e-6, 0); v.life.tick = st;
          frames[k] = document.querySelector('canvas').toDataURL('image/jpeg', 0.86);
        }
      }
      return { t0, frames, info };
    }, [j, shots]);
    const first = await pass(null);
    if (first.t0 < 0) { console.log(j.tag, 'no event', JSON.stringify(first.info), errs.join(' | ')); await pg.close(); continue; }
    const F = j.frames || 24, a = first.t0 + Math.round(60 * (j.from ?? 0)), span = Math.round(60 * ((j.to ?? 6) - (j.from ?? 0)));
    const shots = Array.from({ length: F }, (_, k) => Math.round(a + k * span / (F - 1)));
    const got = await pass(shots);
    shots.forEach((k, i) => fs.writeFileSync(`${(j.out || '/tmp/air/{tag}').replace('{tag}', j.tag)}-${String(i).padStart(2, '0')}.jpg`, Buffer.from(got.frames[k].split(',')[1], 'base64')));
    console.log(j.tag, JSON.stringify(first.info), errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
