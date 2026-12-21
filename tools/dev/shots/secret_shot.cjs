// Needs the dev server (npx vite --port 5199) and Playwright. Pictures of the toys' secrets (src/secrets3d.ts): builds a
// run, makes every secret's chance come up (secrets.rnd = () => 0), presses GO and drives the game's own frame loop with
// a fake clock, taking a picture at each of `times` seconds.
// Usage: node secret_shot.cjs '<json jobs>'
// job: {tag, nogo (don't press GO), calls: [[secs, 'js'], ...] (run at that time), rand (fix Math.random from GO on), ids, skin, quality, times:[s...], focus: piece index (its middle) | [x,y,z], theta, phi, radius, follow (keep the game's camera), hour (fake local hour), marbles, w, h, outDir}
const { chromium } = require('playwright');
const fs = require('fs');
const jobs = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const j of jobs) {
    if (typeof j.ids === 'string') j.ids = j.ids.split(' ');
    const pg = await b.newPage({ viewport: { width: j.w || 900, height: j.h || 640 } }); const errs = [];
    pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
    const cur = { ids: j.ids, colors: j.ids.map(() => null), world: 'earth', count: j.marbles || 6 };
    const store = { v: 2, next: 1, current: cur, slots: [] };
    const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: j.skin || 'meadow', graphics: j.quality || 'simple', showFps: false };
    await pg.addInitScript(([s, t, hour]) => {
      const real = requestAnimationFrame.bind(window); window.__cb = null; window.__man = false;
      window.requestAnimationFrame = f => { if (window.__man) { window.__cb = f; return 0; } return real(f); };
      let x = 12345; Math.random = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
      localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t);
      localStorage.setItem('marblemoose.seen', JSON.stringify(['hello', 'gestures', 'ghosthand']));
      if (hour !== null) { const D = Date; const fake = new D(); fake.setHours(hour, 3, 0); const off = fake.getTime() - D.now(); window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } }; }
    }, [JSON.stringify(store), JSON.stringify(sett), j.hour ?? null]);
    await pg.goto('http://localhost:5199/marblemoose/', { waitUntil: 'load' });
    await pg.waitForFunction('window.marblemoose && window.marblemoose.view'); await pg.waitForTimeout(1500);
    await pg.waitForFunction('window.marblemoose && window.marblemoose.view');
    await pg.evaluate('document.querySelector(".splash")?.remove(); document.querySelectorAll(".sheet").forEach(s => s.hidden = true)');
    await pg.evaluate('window.__man=true'); await pg.waitForTimeout(300);
    await pg.evaluate('window.marblemoose.secrets.rnd = () => 0');
    if (j.rand !== undefined) await pg.evaluate(r => { Math.random = () => r; }, j.rand);
    if (!j.nogo) await pg.evaluate('document.getElementById("go").click()');
    const calls = (j.calls || []).slice();
    const shots = [];
    let t = 0, now = await pg.evaluate("performance.now() + 50");
    const times = j.times || [3]; let seen = 0;
    for (const T of times) {
      while (t < T) {
        while (calls.length && calls[0][0] <= t) { const [, js] = calls.shift(); await pg.evaluate(js); }
        const k = await pg.evaluate(n => { const f = window.__cb; window.__cb = null; if (f) f(n); return window.marblemoose.secretLog.found.length; }, now); now += 50; t += 0.05;
        if (k > seen) { seen = k; console.log(j.tag, 'secret at', t.toFixed(2)); }
      }
      const url = await pg.evaluate(j => {
        const M = window.marblemoose, v = M.view, sw = M.run.swept;
        let f = j.focus;
        if (j.at) { const p = new Function('M', 'return ' + j.at)(M); f = [p.x, p.y, p.z]; }
        if (typeof f === 'number') { let a = -1, b2 = -1; for (let i = 0; i < sw.n; i++) if (sw.piece[i] === f) { if (a < 0) a = i; b2 = i; } const k = Math.round((a + b2) / 2); f = [sw.P[3 * k], sw.P[3 * k + 1], sw.P[3 * k + 2]]; }
        if (!j.follow) {
          if (f) { v.focus.set(f[0], f[1], f[2]); v.target.copy(v.focus); }
          v.goal = null; v.radiusGoal = null; v.cam.theta = j.theta ?? 0.65; v.cam.phi = j.phi ?? 1.0; v.cam.radius = j.radius ?? 14;
        }
        v.render(0.001, M.sim.clock); v.render(0.001, M.sim.clock);
        return document.querySelector('canvas').toDataURL('image/jpeg', 0.85);
      }, j);
      const st = await pg.evaluate('(() => { const M = window.marblemoose; return { n: M.sim.marbles.length, clock: M.sim.clock.toFixed(1), machines: M.sim.machines.map(m => m.kind + (m.wind !== undefined ? ":" + m.wind.toFixed(2) : "")).join(",") }; })()');
      console.log(j.tag, T, JSON.stringify(st));
      shots.push({ t: T, url });
    }
    const found = await pg.evaluate('window.marblemoose.secretLog.found');
    const dir = j.outDir || '/tmp/secrets'; fs.mkdirSync(dir, { recursive: true });
    for (const s of shots) fs.writeFileSync(`${dir}/${j.tag}-${s.t}.jpg`, Buffer.from(s.url.split(',')[1], 'base64'));
    if (j.page) await pg.screenshot({ path: `${dir}/${j.tag}-page.png` });
    console.log(j.tag, 'found', JSON.stringify(found), errs.slice(0, 5).join(' | '));
    await pg.close();
  }
  await b.close();
})();
