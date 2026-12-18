// Needs the dev server (npx vite --port 5231 --strictPort) and Playwright. Films the realistic Candy's flying unicorn
// (src/candySky3d.ts) from entry to exit with the page's clock stepped by hand at 60 a second: the camera stays still
// (the usual view of the start), a flight is started with `debug.flyNow`, and frames are saved as
// `{out}-fly-{k}.jpg` (the whole flight, `frames` of them from `pre` seconds before it starts to `post` after it
// ends) and `{out}-beat-{k}.jpg` (`beatFrames` frames over `beat` seconds from `beatAt` seconds in), with the body's
// place on screen per frame in `{out}.json` (for close crops: tools/dev/shots/fly_sheet.py). Math.random is seeded, so
// a job draws the same flight every time (on the same code).
// Usage: node fly_film.cjs '<json jobs>'
// job: {tag, out:'/tmp/fly/{tag}', w, h, secs (how long the flight lasts at most, default 20), frames (24), pre, post,
//       beat (seconds, default 1.6), beatAt (seconds into the flight, default 5), beatFrames (16), theta, phi, radius, seed}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const pg = await b.newPage({ viewport: { width: j.w || 960, height: j.h || 600 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: ['start'], colors: [null], world: 'earth', count: 10, map: j.map || { id: 'flat', seed: 0 } };
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: 'candy', graphics: j.quality || 'nice', showFps: false };
    await pg.addInitScript(([s, t, seed]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      const now = performance.now.bind(performance); window.__clock = null;
      performance.now = () => (window.__clock === null ? now() : window.__clock);
      let x = seed >>> 0; window.__seed = () => { Math.random = () => { x = (x + 0x6d2b79f5) >>> 0; let q = x; q = Math.imul(q ^ (q >>> 15), q | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; }; };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett), j.seed ?? 7]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(800);
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    const BF = j.beatFrames || 16, b0 = Math.round((j.beatAt ?? 5) * 60), beat = Array.from({ length: BF }, (_, k) => b0 + Math.round(k * (j.beat ?? 1.6) * 60 / (BF - 1)));
    const every = j.every || 10, pre = Math.round((j.pre ?? 0.3) * 60);
    const got = await pg.evaluate(async ([j, beat, every, pre]) => {
      const v = window.marblemoose.view;
      // The same module the game loaded (after an edit Vite serves it with a ?t= stamp).
      const url = performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('/src/candySky3d.ts')).pop() || '/marblemoose/src/candySky3d.ts';
      const sky = await import(url);
      window.__seed();
      v.goal = null; v.radiusGoal = null;
      if (j.theta !== undefined) v.cam.theta = j.theta; if (j.phi !== undefined) v.cam.phi = j.phi; if (j.radius !== undefined) v.cam.radius = j.radius;
      v.target.copy(v.focus);
      let t = 100; window.__clock = t * 1000;
      const dt = 1 / 60, cv = document.querySelector('canvas'), step = () => { t += dt; window.__clock = t * 1000; v.render(dt, 0); };
      for (let k = 0; k < 30; k++) step();
      // The body: the unicorn's biggest mesh with its own matrix (it sets its world matrix before it is drawn).
      let body = null;
      v.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material && o.material.userData && o.material.userData.keep && o.geometry.getAttribute('position').count > (body ? body.geometry.getAttribute('position').count : 0)) body = o; });
      const where = () => {
        // (Since 2026-12-18 the sky says where the flyer is; before, its body mesh's matrix did.)
        const D = sky.debug, e = D.pose ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, D.pose.x, D.pose.y, D.pose.z] : body.matrixWorld.elements;
        const s = D.pose ? (D.flying ? D.pose.scale : 0) : Math.hypot(e[0], e[1], e[2]), V = new v.camera.position.constructor(e[12], e[13], e[14]).project(v.camera);
        return { x: (V.x + 1) / 2 * innerWidth, y: (1 - V.y) / 2 * innerHeight, s, on: s > 1e-6, z: V.z, w: [e[12], e[13], e[14]] };
      };
      const shots = {}, track = [];
      for (let k = -pre; k < 0; k++) { step(); if ((k + pre) % every === 0) shots[k] = cv.toDataURL('image/jpeg', 0.92); }
      sky.debug.flyNow = true; step();
      let end = -1;
      for (let k = 0; k < (j.secs || 20) * 60; k++) {
        step(); const w = where(); track.push(w);
        if (k % every === 0 || beat.includes(k) || (end >= 0)) shots[k] = cv.toDataURL('image/jpeg', 0.92);
        if (end < 0 && !w.on && k > 10) end = k;
        if (end >= 0 && k >= end + pre) break;
      }
      return { end, track, shots };
    }, [j, beat, every, pre]);
    console.log(j.tag, 'flight frames', got.end, errs.join(' | '));
    const base = (j.out || '/tmp/fly/{tag}').replace('{tag}', j.tag), keys = Object.keys(got.shots).map(Number).sort((a, b) => a - b);
    // The whole flight: `frames` of the shots, evenly from before it starts to after it ends.
    const F = j.frames || 24, lastK = got.end + pre, fly = [];
    for (let i = 0; i < F; i++) { const want = -pre + i * (lastK + pre) / (F - 1); fly.push(keys.reduce((a, k) => (Math.abs(k - want) < Math.abs(a - want) ? k : a), keys[0])); }
    fly.forEach((k, i) => fs.writeFileSync(`${base}-fly-${String(i).padStart(2, '0')}.jpg`, Buffer.from(got.shots[k].split(',')[1], 'base64')));
    beat.forEach((k, i) => fs.writeFileSync(`${base}-beat-${String(i).padStart(2, '0')}.jpg`, Buffer.from(got.shots[k].split(',')[1], 'base64')));
    fs.writeFileSync(`${base}.json`, JSON.stringify({ end: got.end, flyFrames: fly, fly: fly.map(k => got.track[k] || null), beat: beat.map(k => got.track[k] || null), track: got.track }));
    await pg.close();
  }
  await b.close();
})();
