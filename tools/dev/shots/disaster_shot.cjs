// Needs the dev server (npx vite --port 5199) and Playwright. Pictures of a disaster part way through, for the realistic
// disasters work (docs/handoffs/DISASTERS.md). Builds the run, waits for the realistic scenery at the chosen graphics
// level, starts the disaster with a fixed seed and steps physics, disaster and drawing by hand (as main.ts's frame loop
// does), taking a picture at each of `times` seconds.
// Usage: node disaster_shot.cjs '<json jobs>' [scale]
// job: {tag, ids, start (height), map:{id,seed}, skin, quality, disaster, seed, aim (piece index), times:[s...], theta, phi, radius, useShot (the camera the game moves to), focus:[x,y,z]|'start'|'end'|'mid'|'disaster'|'beaver'|'tunnel' (the first tunnel's middle), w, h, outDir,
//   race (seconds of a race with ten marbles before it starts), time ('day' unless given; 'night', 'sunset'...),
//   crash (true: `times` count from the first explosion, a train's engine hitting the ground, and the camera looks there),
//   rewind (true: then three pictures of Rebuild played backward),
//   settle (ms to wait after it starts, for a creature's body to load: 1500), rebuild (one more picture after Rebuild, as the game does it: ground back, the button pressed), port}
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
    if (j.start) cur.start = j.start;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const q = j.quality || 'nice';
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: q, showFps: false, timeOfDay: j.time || 'day' };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5199}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(1000); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');   // a fresh dev server may reload the page once
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (let k = 0; k < 240; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    const times = j.times || [1];
    const t0 = Date.now();
    const info = await pg.evaluate(async (j) => {
      const M = window.marblemoose, v = M.view, sim = M.sim, run = M.run, fx = M.fx, sw = run.swept;
      const S = await import('/marblemoose/src/core/sim.ts');
      const STEP = S.STEP;
      await v.warm();
      const balls = new Map();
      const roll = () => { for (const m of sim.marbles) { const b = balls.get(m); if (!b) continue; const p = m.body.translation(), r = m.body.rotation(); b.position.set(p.x, p.y, p.z); b.quaternion.set(r.x, r.y, r.z, r.w); } };
      if (j.race) {
        for (const m of sim.machines.find(m => m.race).race(sim, 10)) balls.set(m, v.addMarble(m.racer));
        for (let t = 0; t < j.race; t += STEP) { sim.step(); sim.events.length = 0; }
      }
      // The game's own startDisaster (an import here can be a second copy of the module after a reload: instanceof fails).
      const d = M.startDisaster(j.disaster, run, j.seed ?? 7, sim.broken, j.aim ?? -1);
      if (d.setTrees) d.setTrees(v.scenery.props().filter(p => p.group === 'tree').map(p => ({ id: p.id, x: p.x, z: p.z, h: p.h })));
      if (j.settle) { fx.update(0, d); await new Promise(r => setTimeout(r, j.settle)); await v.warm(); }   // a giant creature's body is fetched when it starts
      if (j.useShot) { const f = d.focus, s = d.shot; j.radius = s.radius; j.phi = s.phi; if (s.toward && f) j.theta = Math.atan2(f.x - s.toward.x, f.z - s.toward.z); }
      const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
      v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 1.05; v.cam.radius = j.radius ?? 34;
      const shots = []; let t = 0, last = null, zero = 0, slow = 0;
      for (const T of j.crash ? ['crash', ...j.times] : j.times) {
        const boom = j.crash && T === 'crash';
        while (boom ? !fx.explosions && t < 90 : t < T + zero) {
          sim.step(); if (!d.done) d.step(sim, STEP);
          let broke = false;
          for (const e of d.events) { const n = performance.now(); fx.handle(e, run, d); if (e.type === 'break') slow = Math.max(slow, performance.now() - n); if (e.type === 'break') broke = true; }
          d.events.length = 0;
          if (broke) { v.setBroken(sim.broken); v.setMachines(sim.machines, run); }
          fx.update(STEP, d);
          if (v.advance) v.advance(STEP);
          t += STEP;
          if (d.focus) { v.target.set(d.focus.x, d.focus.y, d.focus.z); }   // drawing that follows the camera follows the disaster
        }
        if (boom) { zero = t; const p = fx.flash.position; j.focus = [p.x, p.y - 1, p.z]; continue; }
        let f = j.focus || 'disaster';
        if (f === 'beaver') { const bv = d.beavers.find(b => b.state === 'chew') || d.beavers.find(b => b.state !== 'gone' && b.state !== 'wait'); f = bv ? [bv.x, bv.y + 0.4, bv.z] : 'disaster'; }
        if (f === 'disaster') { const w = d.focus || last; last = w; f = w ? [w.x, w.y, w.z] : P(Math.floor(sw.n / 2)); }
        else if (f === 'tunnel') { const tn = v.tunnels, a = tn.portals[0].at, b = tn.portals[1].at, k = Math.round((a + b) / 2); f = [tn.P[3 * k], tn.P[3 * k + 1], tn.P[3 * k + 2]]; }
        else if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1); else if (f === 'mid') f = P(Math.floor(sw.n / 2));
        v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        roll(); v.render(0.001, 0); v.render(0.001, 0);
        const ri = v.renderer.info.render;
        shots.push({ t: T, url: document.querySelector('canvas').toDataURL('image/jpeg', 0.9), calls: ri.calls, tris: ri.triangles, bits: `${fx.wreck.parts.length} parts${fx.wreck.still.length ? ', still' : ''}, slowest break ${slow.toFixed(0)} ms` });
      }
      if (j.rewind) {
        // Rebuild's first part: everything flies back to where it was (main.ts, REWIND_SECS); three pictures on the way.
        fx.rewind(1.8);
        for (const T of [0.6, 1.2, 1.79]) {
          while (fx.rewound * 1.8 < T && fx.rewinding) { fx.update(STEP, null); if (fx.rewinding) for (const m of sim.machines) if (m.wreck) m.wreck.gather(fx.rewound); }
          v.render(0.001, 0); v.render(0.001, 0);
          shots.push({ t: `rewind${T}`, url: document.querySelector('canvas').toDataURL('image/jpeg', 0.9), calls: 0, tris: 0, bits: `farthest from home ${Math.max(0, ...fx.wreck.parts.filter(p => p.obj.parent === fx.wreck.group).map(p => p.obj.position.distanceTo(p.home.p))).toFixed(2)}` });
        }
      }
      if (j.rebuild) {
        // As the game: the disaster dropped (its ground back, its drawing cleared), then Rebuild.
        d.dispose(sim); fx.clear(); if (sim.terrain !== run.terrain) { sim.setTerrain(run.terrain); v.setGround(run.terrain); }
        document.getElementById('rebuild').click();
        for (let k = 0; k < 10; k++) { sim.step(); if (v.advance) v.advance(STEP); }
        v.render(0.001, 0); v.render(0.001, 0);
        const ri = v.renderer.info.render;
        shots.push({ t: 'rebuilt', url: document.querySelector('canvas').toDataURL('image/jpeg', 0.9), calls: ri.calls, tris: ri.triangles });
      }
      return shots;
    }, { ...j, times });
    const dir = j.outDir || '/tmp/shots';
    fs.mkdirSync(dir, { recursive: true });
    for (const s of info) {
      const out = `${dir}/${j.tag}-${String(s.t).replace('.', '_')}.jpg`;
      fs.writeFileSync(out, Buffer.from(s.url.split(',')[1], 'base64'));
      console.log(out, s.calls, s.tris, s.bits ?? '');
    }
    console.log(j.tag, `${((Date.now() - t0) / 1000).toFixed(1)}s`, errs.join(' | '));
    await pg.close();
  }
  await b.close();
})();
