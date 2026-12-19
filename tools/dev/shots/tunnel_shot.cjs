// Pictures of tunnels and cuttings (docs/handoffs/TUNNELS.md). Needs the dev server on port 5231 (npx vite --port 5231
// --strictPort) and Playwright (NODE_PATH to its node_modules).
// Usage: node tunnel_shot.cjs '<json jobs>'
// job: {tag, ids, start, map:{id,seed}, skin, graphics: 'simple'|'nice'|'best', out, w, h, port (5231),
//   hideBot (it moves by itself: for pixel comparisons), cost (the counters again without the tunnels' meshes),
//   plainGround (the ground drawn as with no tunnels, and none of the tunnels' meshes: to compare),
//   still: {theta, phi, radius, focus: [x,y,z] | 'portal0' | 'portal1' | 'mid' (the tunnel's middle) | 'cut' (a cutting) | 'end' | 'start'}
//   or play: {secs: [t1, t2, ...], ride: bool, follow: bool, count} (a race played frame by frame; a picture at each time,
//   out gets -<t>.png on the end)}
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
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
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
        const P = i => [sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]];
        let f = j.still.focus;
        if (f === 'start') f = P(0); else if (f === 'end') f = P(sw.n - 1);
        else if (f === 'portal0') f = P(tn.portals[0].at); else if (f === 'portal1') f = P(tn.portals[1].at);
        else if (f === 'mid') f = P(Math.round((tn.portals[0].at + tn.portals[1].at) / 2));
        else if (f === 'cut') { let best = [0, 0]; for (let i = 0; i < tn.n; i++) { if (tn.kind[i] !== 1) continue; let k = i; while (k + 1 < tn.n && tn.kind[k + 1] === 1) k++; if (k - i > best[1] - best[0]) best = [i, k]; i = k; } f = P(Math.round((best[0] + best[1]) / 2)); }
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
        if (p.ride) document.getElementById('ride').click();
        document.getElementById('go').click();
      }, j.play);
      let t = 0;
      for (const at of j.play.secs) {
        const steps = Math.round((at - t) / 0.05); t = at;
        await pg.evaluate(n => { for (let i = 0; i < n; i++) { const f = window.__cb; window.__cb = null; window.__t += 50; f(window.__t); } }, steps);
        const info = await pg.evaluate(() => {
          const M = window.marblemoose, v = M.view, sim = M.sim;
          window.__r(1.0, sim.clock); window.__r(0.001, sim.clock);
          const ri = v.renderer.info.render, lead = sim.marbles[0];
          window.__url = document.querySelector('canvas').toDataURL('image/png');
          return { ride: !!v.ride, at: lead ? lead.at : null, p: lead ? Object.values(lead.body.translation()).map(x => +x.toFixed(1)) : null, home: sim.home, marbles: sim.marbles.length, calls: ri.calls, triangles: ri.triangles };
        });
        const url = await pg.evaluate('window.__url'); fs.writeFileSync(out.replace(/\.png$/, `-${at}.png`), Buffer.from(url.split(',')[1], 'base64'));
        console.log(j.tag, at, JSON.stringify(info), errs.join(' | '));
      }
    }
    await pg.close();
  }
  await b.close();
})();
