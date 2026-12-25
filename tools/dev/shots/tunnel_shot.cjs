// Pictures of tunnels and cuttings (docs/handoffs/TUNNELS.md). Needs the dev server on port 5231 (npx vite --port 5231
// --strictPort) and Playwright (NODE_PATH to its node_modules).
// Usage: node tunnel_shot.cjs '<json jobs>'
// job: {tag, ids, start, map:{id,seed}, skin, graphics: 'simple'|'nice'|'best', out, w, h, port (5231),
//   hideBot (it moves by itself: for pixel comparisons), cost (the counters again without the tunnels' meshes),
//   now: '2026-06-21T12:00:00' (holds the clock there and seeds Math.random: the game's light follows the time of day, so
//   two pictures taken at different times differ everywhere without it; needed for pixel comparisons),
//   plainGround (the ground drawn as with no tunnels, and none of the tunnels' meshes: to compare),
//   still: {theta, phi, radius, focus: [x,y,z] | 'portal0' | 'portal1' | 'mid' (the tunnel's middle) | 'cut' (a cutting) | 'end' | 'start'}
//   or play: {secs: [t1, t2, ...], ride: bool, follow: bool, count, cam: {theta, phi, radius, focus} (a fixed camera, as
//   still's), tunnel: 'rail'|'coaster' (step on, to at most the last time, until a vehicle of that line is in a tunnel;
//   then the pictures)} (a race played frame by frame; a picture at each time, out gets -<t>.png on the end)}
// Focus 'portal<k>', 'mid' and 'cut' are on any route (the lines' too: design step 6); 'lmid' is the middle of the
// first line tunnel. disaster: {kind, at (seconds into the race), aim ('portal' aims an earthquake at the first portal's piece)}
// starts a disaster at that time in a play job.
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids, colors: j.ids.map(() => null), world: 'earth', count: (j.play && j.play.count) || 10 };
    if (j.map) cur.map = j.map;
    if (j.start) cur.start = j.start;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: j.graphics || 'simple', talk: 'off' };
    if (j.now) await pg.addInitScript(at => {
      const D = Date, t = new D(at).getTime(); let q = 12345;
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(t); } static now() { return t; } };
      Math.random = () => { q = Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((q ^ (q >>> 13)) >>> 0) / 4294967296; };
    }, j.now);
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
      window.__focus = (f, P, sw, tn) => {
        if (Array.isArray(f)) return f;
        if (f === 'start') return P(0); if (f === 'end') return P(sw.n - 1);
        let m = /^portal(\d+)$/.exec(f);
        if (m) return P(tn.portals[+m[1]].at);
        if (f === 'mid') return P(Math.round((tn.portals[0].at + tn.portals[1].at) / 2));
        if (f === 'lmid') { const ps = tn.portals.filter(p => p.route > 0); return P(Math.round((ps[0].at + ps[1].at) / 2)); }
        if (f === 'cut' || f === 'lcut') { let best = [0, 0]; for (let i = f === 'lcut' ? tn.n : 0; i < tn.total; i++) { if (tn.kind[i] !== 1) continue; let k = i; while (k + 1 < tn.total && tn.kind[k + 1] === 1 && tn.route[k + 1] === tn.route[i]) k++; if (k - i > best[1] - best[0]) best = [i, k]; i = k; } return P(Math.round((best[0] + best[1]) / 2)); }
        return P(0);
      };
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
    await pg.waitForTimeout(1500);
    // The realistic looks load their assets only while the game draws: let it draw until they have arrived.
    for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
    await pg.evaluate('window.__man=true');
    for (let k = 0; k < 30; k++) { if (await pg.evaluate('!!window.__cb')) break; await pg.waitForTimeout(300); }
    const out = j.out || `/tmp/${j.tag}.png`;
    if (j.still) {
      await pg.evaluate(() => window.marblemoose.view.warm());
      const info = await pg.evaluate((j) => {
        const M = window.marblemoose, v = M.view, run = M.run, sw = run.swept, tn = v.tunnels;
        const Q = tn ? tn.P : sw.P, P = i => [Q[3 * i], Q[3 * i + 1], Q[3 * i + 2]];
        let f = j.still.focus;
        f = window.__focus(f, P, sw, tn);
        if (j.hideBot && M.bot && M.bot.group) M.bot.group.visible = false;   // it blinks and turns by itself (for pixel comparisons)
        if (j.plainGround) { v.tunnels = null; v.showGround(v.terrain, true); v.scene.traverse(o => { if (o.userData.tunnel) o.visible = false; }); }   // the ground as with no tunnels (to compare)
        v.goal = null; v.radiusGoal = null; v.cam.theta = j.still.theta; v.cam.phi = j.still.phi; v.cam.radius = j.still.radius; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        const r0 = v.machineViews; v.machineViews = []; v.render(0.001, 0); v.render(0.001, 0); v.machineViews = r0;
        const ri = v.renderer.info.render, counts = { calls: ri.calls, triangles: ri.triangles };
        if (j.cost) {   // the same picture without the tunnels' own meshes (portals, lining, lights, dots, ghosts, portal patches)
          const off = []; v.scene.traverse(o => { if (o.userData.tunnel && o.visible) { o.visible = false; off.push(o); } });
          v.render(0.001, 0); counts.without = { calls: v.renderer.info.render.calls, triangles: v.renderer.info.render.triangles, hidden: off.map(o => o.userData.tunnel) };
          for (const o of off) o.visible = true; v.render(0.001, 0);
        }
        window.__url = document.querySelector('canvas').toDataURL('image/png');
        return { n: run.ids.length, focus: f.map(x => +x.toFixed(1)), portals: tn ? tn.portals.map(p => [p.at, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]) : null, ...counts, quality: v.graphics };
      }, j);
      const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
      console.log(j.tag, JSON.stringify(info), errs.join(' | '));
    } else if (j.play) {
      await pg.evaluate((p) => {
        window.__r = marblemoose.view.render.bind(marblemoose.view); window.__t = performance.now(); marblemoose.view.render = () => {};
        if (p.follow || p.ride) document.getElementById('follow').click();
        // (Follow rides through tunnels by itself since 2026-12-21; p.ride needs nothing more.)
        marblemoose.go();
      }, j.play);
      let t = 0, shift = 0;
      if (j.play.tunnel) {
        // Step on until a vehicle of that line is in a tunnel (its middle under the drawn ground), then shift the times.
        for (; t < j.play.secs[j.play.secs.length - 1]; t += 0.25) {
          await pg.evaluate(n => { for (let i = 0; i < n; i++) { const f = window.__cb; window.__cb = null; window.__t += 50; f(window.__t); } }, 5);
          const inside = await pg.evaluate(kind => { const v = window.marblemoose.view; v.vehicleGhosts.update(v.vehicles.filter(x => kind === 'rail' ? x.wide < 1.2 : x.wide >= 1.2), v.land); return v.vehicleGhosts.mesh.count > 0; }, j.play.tunnel);
          if (inside) break;
        }
        shift = t; console.log(j.tag, 'vehicle in tunnel at', t);
      }
      if (j.disaster) {
        const steps = Math.round(j.disaster.at / 0.05);
        await pg.evaluate(n => { for (let i = 0; i < n; i++) { const f = window.__cb; window.__cb = null; window.__t += 50; f(window.__t); } }, steps); t = j.disaster.at;
        const r = await pg.evaluate(d => window.__disaster ? window.__disaster(d) : 'no hook', j.disaster); console.log(j.tag, 'disaster', JSON.stringify(r));
        shift = t;
      }
      for (const at0 of j.play.secs) {
        const at = at0 + shift, steps = Math.round((at - t) / 0.05); t = at;
        await pg.evaluate(n => { for (let i = 0; i < n; i++) { const f = window.__cb; window.__cb = null; window.__t += 50; f(window.__t); } }, steps);
        const info = await pg.evaluate((j) => {
          const M = window.marblemoose, v = M.view, sim = M.sim;
          if (j.play.cam) {
            const c = j.play.cam, tn = v.tunnels, sw = M.run.swept, Q = tn ? tn.P : sw.P, f = window.__focus(c.focus, i => [Q[3 * i], Q[3 * i + 1], Q[3 * i + 2]], sw, tn);
            if (j.hideBot && M.bot && M.bot.group) M.bot.group.visible = false;
            v.goal = null; v.radiusGoal = null; v.cam.theta = c.theta; v.cam.phi = c.phi; v.cam.radius = c.radius; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
          }
          window.__r(1.0, sim.clock); window.__r(0.001, sim.clock);
          const ri = v.renderer.info.render, lead = sim.marbles[0];
          window.__url = document.querySelector('canvas').toDataURL('image/png');
          return { ride: !!v.ride, at: lead ? lead.at : null, p: lead ? Object.values(lead.body.translation()).map(x => +x.toFixed(1)) : null, home: sim.home, marbles: sim.marbles.length, calls: ri.calls, triangles: ri.triangles };
        }, j);
        const url = await pg.evaluate('window.__url'); fs.writeFileSync(out.replace(/\.png$/, `-${at0}.png`), Buffer.from(url.split(',')[1], 'base64'));
        console.log(j.tag, at, JSON.stringify(info), errs.join(' | '));
      }
    }
    await pg.close();
  }
  await b.close();
})();
