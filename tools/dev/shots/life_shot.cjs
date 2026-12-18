// Needs the dev server (npx vite --port 5231 --strictPort) and Playwright. Close pictures of passers-by (src/life3d.ts)
// standing where you put them, posed as you say, at one or more graphics levels on one page load (waits for the
// realistic look when a level wants it). The walkers' own planner is stopped while the picture is taken, so the same job
// always draws the same figures.
// Usage: node life_shot.cjs '<json jobs>' [scale]
// job: {tag, ids, map:{id,seed}, skin, qualities:['simple','nice'], theta, phi, radius, focus:[x,y,z], out:'/tmp/shots/{tag}-{q}.png', w, h, port,
//       figures:[{id, medium:'land'|'water'|'air', x, z, y (water and air: the pose's height), heading, walked, age, moving, pause, member, seed}],
//       hideRun, hideProps, birds (seconds of sky time to advance so the birds show), pre}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]), scale = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 1024, height: j.h || 768 }, deviceScaleFactor: scale }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids || ['start'], colors: (j.ids || ['start']).map(() => null), world: 'earth', count: 10 };
    if (j.map) cur.map = j.map;
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: (j.qualities || ['simple'])[0], showFps: false };
    await pg.addInitScript(([s, t]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
    }, [JSON.stringify(store), JSON.stringify(sett)]);
    await pg.goto(`http://localhost:${j.port || 5231}/marblemoose/`, { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.waitForTimeout(800);
    await pg.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}' });
    for (const q of j.qualities || ['simple']) {
      await pg.evaluate(q => { window.__man = false; if (window.__cb) { const f = window.__cb; window.__cb = null; requestAnimationFrame(f); } window.marblemoose.view.setQuality(q); }, q);
      for (let k = 0; k < 360; k++) { const r = await pg.evaluate('window.marblemoose.view.real ? window.marblemoose.view.real.settled() : true'); if (r) break; await pg.waitForTimeout(250); }
      await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
      const info = await pg.evaluate(async ([j]) => {
        const M = window.marblemoose, v = M.view, W = v.life.wander;
        // Stop the planner and stand the figures where the job says.
        W.step = () => {};
        W.parties.length = 0;
        const figs = j.figures || [];
        for (const f of figs) W.parties.push({ active: true, spec: { id: f.id, medium: f.medium || 'land' }, members: 1, fig: f });
        W.pose = (p, _m, out) => {
          const f = p.fig;
          out.x = f.x; out.z = f.z; out.y = f.y ?? 0; out.heading = f.heading ?? 0; out.size = 1; out.moving = f.moving ?? false;
          out.walked = f.walked ?? 0; out.age = f.age ?? 0; out.pause = f.pause ?? null; out.sliding = false; out.member = f.member ?? 0; out.seed = f.seed ?? 0;
          return out;
        };
        v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 1.3; v.cam.radius = j.radius ?? 6;
        const f = j.focus || [0, 1, 0]; v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus);
        if (j.hideRun) { v.track.visible = false; v.marker.visible = false; }
        if (j.hideProps) v.scenery.group.visible = false;
        const r0 = v.machineViews; v.machineViews = [];
        if (j.hideRun) for (const m of r0) if (m.group) m.group.visible = false;
        if (j.pre) await (new (Object.getPrototypeOf(async function () {}).constructor)('M', 'v', j.pre))(M, v);
        if (j.birds) { const st = v.life.tick; v.life.tick = () => {}; v.advance(j.birds); v.life.tick = st; }
        await v.warm();
        v.render(0.001, 0); v.render(0.001, 0);
        v.machineViews = r0;
        const info = v.renderer.info.render;
        window.__url = document.querySelector('canvas').toDataURL('image/png');
        return { q: v.graphics, calls: info.calls, tris: info.triangles, life: { ...v.life.stats }, real: v.real ? v.real.on : null };
      }, [j]);
      const out = (j.out || '/tmp/shots/{tag}-{q}.png').replace('{tag}', j.tag).replace('{q}', q);
      const url = await pg.evaluate('window.__url'); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
      console.log(j.tag, q, JSON.stringify(info), errs.join(' | '));
      errs.length = 0;
    }
    await pg.close();
  }
  await b.close();
})();
