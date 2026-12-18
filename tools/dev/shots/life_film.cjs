// Needs the dev server (npx vite --port 5231 --strictPort) and Playwright. Filmstrips of one passer-by (src/life3d.ts,
// src/core/wander.ts) walking a straight path on Flat with the page's clock stepped by hand at 60 a second: a stride,
// the start of a pause (it slows, stops, turns to the camera, waves or grazes) and its end. Frames go to
// `{out}-{sheet}-{k}.png`; tools/dev/shots/life_sheet.py lays them out as contact sheets. The planner is stopped and
// its random source seeded, so a job draws the same frames every time (on the same code).
// Usage: node life_film.cjs '<json jobs>'
// job: {tag, skin, quality:'simple'|'nice', id, out:'/tmp/film/{tag}', theta, phi, radius, h (focus height), w, h,
//       walk (seconds before the pause comes, default 4), stride (seconds the stride sheet spans), frames (per sheet, 16),
//       before, after (seconds shown round the start and the end of the pause), hold (pause seconds, default 2.5),
//       map ({id, seed}: a map instead of Flat), at ([x, z, angle]: where the straight path starts and which way it goes,
//       angle 0 along +x; the camera stays on the walker's left, theta measured from there), lead (camera ahead of it)}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: j.w || 480, height: j.hgt || 400 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (m.text().startsWith('DBG')) console.log(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: ['start'], colors: [null], world: 'earth', count: 10, map: j.map || { id: 'flat', seed: 0 } };
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin, graphics: j.quality || 'simple', showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(800);
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    // One pass of the walk: returns the step numbers where the pause starts and ends; with `shots` (step numbers) set,
    // also renders those frames.
    const pass = async (shots, firsts) => pg.evaluate(async ([j, shots, firsts]) => {
      const M = window.marblemoose, v = M.view, W = v.life.wander, dt = 1 / 60;
      let s = 99; W.rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      W.spawn = () => false; W.wait = 1e9;
      for (const p of W.parties) p.active = false;
      const S = W.species.find(q => q.id === j.id), p = W.parties[0];
      // A straight path along x, the camera on the +z side; it looks at the camera when it stops to look.
      const n = 60, A = j.at || [-40, 0, 0], ux = Math.cos(A[2]), uz = Math.sin(A[2]); p.n = n; p.loopFrom = -1;
      for (let k = 0; k < n; k++) { p.path[2 * k] = A[0] + ux * k * 1.5; p.path[2 * k + 1] = A[1] + uz * k * 1.5; }
      W.measure(p);
      // (The camera's side: left of the way it walks, +z for a walk along +x.)
      const cx = -uz, cz = ux;
      W.anchors = [{ x: A[0] + 40 * ux + 60 * cx, y: 0, z: A[1] + 40 * uz + 60 * cz, r: 0 }];
      Object.assign(p, { active: true, spec: S, members: 1, dir: 1, speed: S.speed, state: 'walk', pauseKind: null, size: 1, age: 0, walked: 0,
        sliding: false, slideTimer: 1e9, laps: 2, lureX: NaN, lureZ: NaN, lureWait: 0, seed: 3, s: 12, timer: j.walk ?? 4 });
      p.side[0] = 0;
      if (W.begin) W.begin(p);
      v.goal = null; v.radiusGoal = null; v.cam.theta = Math.atan2(cx, cz) + (j.theta ?? 0.25); v.cam.phi = j.phi ?? 1.35; v.cam.radius = j.radius ?? 6;
      v.track.visible = false; v.marker.visible = false; v.scenery.group.visible = false;
      for (const m of v.machineViews) if (m.group) m.group.visible = false;
      let start = -1, end = -1, frames = {}, was = 'walk';
      const total = shots ? Math.max(...shots) + 1 : Math.round(((j.walk ?? 4) + 20) * 60);
      const pose = { x: 0, y: 0, z: 0 };
      for (let k = 0; k < total; k++) {
        v.life.tick(dt, v.target);
        if (p.state === 'pause' && was !== 'pause' && start < 0) { start = k; if (!W.begin) p.timer = j.hold ?? 2.5; }
        if (p.state !== 'pause' && was === 'pause' && end < 0) end = k;
        was = p.state;
        if (shots && shots.includes(k)) {
          const sheet = firsts.includes(k);
          W.pose(p, 0, pose);
          // Each sheet's camera is still: set at its first frame, a little ahead of the figure.
          if (sheet || !window.__fx) { const s0 = ((pose.x - A[0]) * ux + (pose.z - A[1]) * uz) + (j.lead ?? 0.4); window.__fx = [A[0] + ux * s0, A[1] + uz * s0]; }
          const fx = window.__fx[0], fz = window.__fx[1];
          v.focus.set(fx, v.terrain.height(fx, fz) + (j.fh ?? 0.8), fz); v.target.copy(v.focus);
          const st = v.life.tick; v.life.tick = () => {}; v.render(1e-6, 0); v.life.tick = st;
          frames[k] = document.querySelector('canvas').toDataURL('image/png');
          if (j.debug) console.log('DBG', k, JSON.stringify([pose.x, pose.z, pose.heading, v.camera.position.toArray(), v.target.toArray()]));
        }
      }
      return { start, end, frames };
    }, [j, shots, firsts]);
    const first = await pass(null, []);
    const F = j.frames || 16, at = (a, span) => Array.from({ length: F }, (_, k) => Math.round(a + k * span / (F - 1)));
    const sheets = {
      stride: at(60 * ((j.walk ?? 4) - 1.6 - (j.stride ?? 1.2)), 60 * (j.stride ?? 1.2)),
      stop: at(first.start - 60 * (j.before ?? 0.6), 60 * ((j.before ?? 0.6) + (j.after ?? 2.4))),
      go: first.end > 0 ? at(first.end - 60 * (j.before2 ?? 1), 60 * ((j.before2 ?? 1) + (j.after2 ?? 2.2))) : [],
    };
    if (first.start < 0) delete sheets.stop;
    const shots = [...new Set(Object.values(sheets).flat())].sort((a, b) => a - b);
    // Each sheet's first frame resets the camera: shots are taken in time order, so sheets must not overlap.
    const got = await pass(shots, Object.values(sheets).map(l => l[0]));
    for (const [name, list] of Object.entries(sheets)) list.forEach((k, i) => {
      const out = `${(j.out || '/tmp/film/{tag}').replace('{tag}', j.tag)}-${name}-${String(i).padStart(2, '0')}.png`;
      fs.writeFileSync(out, Buffer.from(got.frames[k].split(',')[1], 'base64'));
    });
    console.log(j.tag, 'pause', first.start, first.end, errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
