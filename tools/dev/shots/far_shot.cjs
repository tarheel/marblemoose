// Pictures of the far scenery (docs/handoffs/SCENERY.md, 2026-12-25), each taken with it and without it (the probe
// 'no-far'), the clock held still. Needs the dev server on port 5231 and Playwright (NODE_PATH to its node_modules).
// Usage: node far_shot.cjs '<json jobs>' [out folder, ending in a slash]
// job: {tag, ids, map:{id,seed}, skin, graphics ('nice'), now, w, h, ratio (1.5: an iPad's at Nice), port (5231),
//   only: 'on'|'off' (one of the two), fixed (every random number the same, so two versions of the game can be compared
//   pixel by pixel), stills: [{name, theta, phi, radius, focus: [x,y,z], eye: [x,y,z] and look: [x,y,z] (in place of the
//   first four: a camera anywhere), noSky (without the sky's things, which fly at times of their own: for `fixed`)}]}
// Writes <tag>-<name>-on.png and -off.png, and prints draw calls and triangles (shadow pass included: summed over a frame).
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), dir = process.argv[3] || '/tmp/far/';
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    const ids = typeof j.ids === 'string' ? j.ids.split(' ') : j.ids || ['start'];
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 720 }, deviceScaleFactor: j.ratio || 1 }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids, colors: ids.map(() => null), world: 'earth', count: 10 }; if (j.map) cur.map = j.map;
    const store = { v: 2, next: 1, current: cur, slots: [] }, sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: j.graphics || 'nice', talk: 'off' };
    await pg.addInitScript(([at, s, t, fixed]) => {
      const D = Date, now = new D(at).getTime(); let q = 12345;
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
      Math.random = fixed ? () => 0.37 : () => { q = Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((q ^ (q >>> 13)) >>> 0) / 4294967296; };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [j.now || '2026-06-21T12:00:00', JSON.stringify(store), JSON.stringify(sett), !!j.fixed]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.evaluate(() => { const v = marblemoose.view; window.__r = v.render.bind(v); v.render = () => {}; });
    // Drawn by hand from here on: the same number of frames of the same length every time, until the files and the far scenery are in.
    for (let k = 0; k < 900; k++) {
      const done = await pg.evaluate(() => { const v = marblemoose.view; if (!(v.time > 1 && v.real.settled() && (!v.far || v.far.ready))) { v.renderer.setPixelRatio(0.1); __r(0.02, 0); return false; } return true; });
      if (done) break; await pg.waitForTimeout(30);
    }
    // Then on to the same count of frames on every run, so clouds and passers-by stand where they stood (for `fixed`).
    if (j.fixed) await pg.evaluate(() => { const v = marblemoose.view; let k = 0; while (v.time < 12 && k++ < 2000) __r(0.02, 0); });
    const st = await pg.evaluate(async () => { const v = marblemoose.view; v.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); v.resize(); await v.warm(); return v.far && v.far.stats; });
    console.log(j.tag, 'far', JSON.stringify(st), errs.join(' | '));
    for (const s of j.stills) for (const on of j.only ? [j.only === 'on'] : [false, true]) {
      const r = await pg.evaluate(([s, on]) => {
        const M = marblemoose, v = M.view, c = v.cam, ri = v.renderer.info; if (v.far) v.probe(on ? 'none' : 'no-far');
        if (M.bot && M.bot.group) M.bot.group.visible = false;
        v.life.group.visible = v.rare.group.visible = false;
        if (s.noSky) v.sky.group.visible = v.sky.world.visible = false;
        v.goal = null; v.radiusGoal = null;
        if (s.eye) {
          const [x, y, z] = [0, 1, 2].map(i => s.eye[i] - s.look[i]), R = Math.hypot(x, y, z);
          c.theta = Math.atan2(x, z); c.phi = Math.acos(y / R); c.radius = R; v.focus.set(...s.look);
        } else { if (s.theta !== undefined) Object.assign(c, { theta: s.theta, phi: s.phi, radius: s.radius }); if (s.focus) v.focus.set(...s.focus); }
        v.target.copy(v.focus);
        const mv = v.machineViews; v.machineViews = []; v.time = 5; __r(0, 0); ri.autoReset = false; ri.reset(); v.time = 5; __r(0, 0); v.machineViews = mv;
        const out = { calls: ri.render.calls, tris: ri.render.triangles }; ri.autoReset = true;
        return [document.querySelector('canvas').toDataURL('image/png'), out, { eye: v.camera.position.toArray().map(q => +q.toFixed(1)) }];
      }, [s, on]);
      fs.writeFileSync(`${dir}${j.tag}-${s.name}-${on ? 'on' : 'off'}.png`, Buffer.from(r[0].split(',')[1], 'base64'));
      console.log(j.tag, s.name, on ? 'on ' : 'off', JSON.stringify(r[1]), JSON.stringify(r[2]));
    }
    if (errs.length) console.log(errs.slice(0, 5).join('\n'));
    await pg.close();
  }
  await b.close();
})();
