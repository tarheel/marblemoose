// Interrupts big breaks: starts a disaster in a race, waits for the first piece to go, and within about a second does
// something else: Rebuild, Undo, another disaster on top, Stop, GO, a paint, a new scenery, or a tap on a piece. Not part of `npm test`.
//
//   npx vite --port 5199 &
//   node tools/chaos/breaks.cjs [--seed 1] [--cycles 12] [--line rail|coaster] [--pick 0] [--skin meadow] [--render]
//
// After each: errors in the page; broken parts with no position or far under the ground; a run that is not whole after
// Rebuild or Undo; and what the page holds (it should not grow from one cycle to the next). Also the longest frame while
// things broke, without drawing. `--render` draws every frame (slow), to catch errors in drawing too.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('url', 'http://localhost:5199/marblemoose/'), SEED = +arg('seed', 1), CYCLES = +arg('cycles', 12), LINE = arg('line', ''), RENDER = process.argv.includes('--render'), ONLY = arg('only', ''), THEN = arg('then', '');
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/demoRuns.json'), 'utf8'));
const LINES = {
  rail: ['start', 'straight', 'station', 'rail', 'rail-l', 'rail', 'rail-r', 'rail', 'station-end', 'curve-l', 'straight', 'finish'],
  coaster: ['start', 'straight', 'coaster', 'cst-lift', 'cst-drop', 'cst-l', 'cst-loop', 'cst-end', 'curve-r', 'straight', 'finish'],
};
let s = SEED * 7919;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, pick = a => a[Math.floor(rnd() * a.length)];
const THENS = ['rebuild', 'undo', 'again', 'stop', 'go', 'paint', 'scenery', 'tap', 'replay', 'wait'];

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const page = await (await browser.newContext({ viewport: { width: 590, height: 410 } })).newPage(), d = LINE ? { ids: LINES[LINE], map: { id: 'flat', seed: 0 }, start: 16 } : LIB[+arg('pick', SEED % LIB.length)];
  const errors = []; let bad = 0;
  page.on('pageerror', e => errors.push(String(e.stack || e).slice(0, 700)));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load/.test(m.text())) errors.push('console: ' + m.text().slice(0, 500)); });
  // The Finish is added by hand, so Undo has something to take back.
  await page.addInitScript(({ run, skin }) => {
    const queue = []; let t = 1000;
    window.requestAnimationFrame = f => { queue.push(f); return queue.length; }; window.cancelAnimationFrame = () => {};
    window.__advance = (n, ms = 16) => { let most = 0; for (let i = 0; i < n; i++) { t += ms; window.__draw = i === n - 1; const a = performance.now(); for (const f of queue.splice(0)) f(t); if (i < n - 1) most = Math.max(most, performance.now() - a); } return most; };
    window.addEventListener('unhandledrejection', e => console.error('unhandled: ' + String(e.reason?.stack || e.reason)));
    localStorage.setItem('marblemoose.settings', JSON.stringify({ v: 1, sound: false, music: 'off', skin, graphics: 'simple' })); localStorage.setItem('marblemoose.v2', JSON.stringify({ v: 2, current: run, slots: [], next: 1 }));
  }, { run: { ids: d.ids.slice(0, -1), colors: [], world: 'jupiter', count: 6, map: d.map, start: d.start }, skin: arg('skin', 'meadow') });
  await page.goto(URL); await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
  await page.evaluate(all => { const v = window.marblemoose.view, real = v.render.bind(v); v.render = (dt, c) => { if (window.__draw || all) real(dt, c); }; document.querySelector('.splash')?.remove(); window.__advance(5); }, RENDER);
  const adv = (n, ms) => page.evaluate(([n, ms]) => window.__advance(n, ms), [n, ms]);
  const tap = q => page.evaluate(q => { const b = document.querySelector(q); if (!b || b.closest('[hidden]') || b.getAttribute('aria-disabled') === 'true') return false; b.click(); return true; }, q);
  const finish = () => page.evaluate(async () => { const { PIECES } = await import('/marblemoose/src/core/pieces.ts'); const i = PIECES.filter(p => p.role !== 'start').findIndex(p => p.id === 'finish'); document.querySelectorAll('#palette .piece:not(.helper)')[i].click(); });
  const strike = async kind => {
    await tap('#menu-open'); await tap('#disasters'); await adv(1);
    const id = await page.evaluate(async ([kind, r]) => { const { DISASTERS } = await import('/marblemoose/src/core/disasters.ts'); const bs = [...document.querySelectorAll('#disaster-list button')], ok = bs.map((b, i) => [b, DISASTERS[i]]).filter(([b, x]) => !b.hidden && x.breaks && b.getAttribute('aria-disabled') !== 'true' && (!kind || kind.split(',').includes(x.id))); if (!ok.length) return null; const [b, x] = ok[Math.floor(r * ok.length)]; b.click(); return x.id; }, [kind, rnd()]);
    if (!id) await tap('#disaster-close');
    await page.waitForTimeout(150); await tap('#aim-random');
    return id;
  };
  const state = () => page.evaluate(() => {
    const M = window.marblemoose, w = M.fx.wreck, bad = [];
    for (const p of w.parts) { const o = p.obj.position; if (!Number.isFinite(o.x + o.y + o.z)) bad.push('part with no position'); else if (p.obj.parent === w.group && p.body && o.y < M.sim.terrain.height(o.x, o.z) - 3) bad.push(`part ${(M.sim.terrain.height(o.x, o.z) - o.y).toFixed(0)} under the ground (the wreckage's own ground is ${w.terrain ? (w.terrain.height(o.x, o.z) - M.sim.terrain.height(o.x, o.z)).toFixed(1) : 'none, '} from the game's; ${p.body.isSleeping() || p.body.isFixed() ? 'still' : 'moving'}, ${p.stuff})`); }
    for (const m of M.sim.marbles) if (!Number.isFinite(m.body.translation().x)) bad.push('marble with no position');
    return { parts: w.parts.length, broken: M.sim.broken.size, ids: M.run.ids.length, bad: [...new Set(bad)].slice(0, 3), rewinding: !!M.fx.rewinding };
  });
  const held = () => page.evaluate(() => { window.gc?.(); const M = window.marblemoose, i = M.view.renderer.info; let o = 0; M.view.scene.traverse(() => o++); return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, objects: o, bodies: M.sim.world.bodies.len(), heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(0) }; });
  const say = (k, text) => { bad++; console.log(`BAD ${k}: ${text}`); };
  await finish(); await adv(20);
  const whole = d.ids.length;
  if ((await state()).ids !== whole) say(0, `the run did not load whole (${(await state()).ids} of ${whole})`);
  console.log('start', JSON.stringify(await held()));
  for (let k = 1; k <= CYCLES; k++) {
    await page.evaluate(() => window.marblemoose.go()); await adv(60 + Math.floor(rnd() * 500));
    const kind = await strike(ONLY), done = []; let most = 0;
    for (let i = 0; i < 400 && !(await state()).broken; i++) most = Math.max(most, await adv(8));
    const top = (await state()).broken;
    for (let j = 0, n = 1 + Math.floor(rnd() * 3); j < n; j++) {
      most = Math.max(most, await adv(2 + Math.floor(rnd() * 45)));
      const then = THEN || pick(THENS); done.push(then);
      if (then === 'rebuild') { await tap('#rebuild'); if (rnd() < 0.5) await adv(130); }
      if (then === 'undo') { await tap('#back'); await adv(2); await finish(); }
      if (then === 'again') { await page.evaluate(() => { for (let i = 0; i < 40 && window.marblemoose.sim.broken.size && document.querySelector('#disaster-end').hidden; i++) window.__advance(50); }); await strike(''); }
      if (then === 'stop') await tap('#reset');
      if (then === 'go') { await tap('#go'); await adv(3); await tap('.mp-start'); }
      if (then === 'paint') { await tap('#paint-toggle'); await adv(2); await page.evaluate(r => { const p = [...document.querySelectorAll('#paints .pot')]; p[Math.floor(r * p.length)]?.click(); }, rnd()); await page.evaluate(() => { window.marblemoose.select(2); }); await adv(2); }
      if (then === 'scenery') await page.evaluate(r => { const b = [...document.querySelectorAll('#settings-body button')].filter(b => /^(Meadow|Desert|Snow|Moon|Jupiter|Candy)$/.test(b.textContent.trim())); b[Math.floor(r * b.length)]?.click(); }, rnd());
      if (then === 'tap') { await page.evaluate(i => window.marblemoose.select(i), 1 + Math.floor(rnd() * (whole - 1))); await adv(3); await page.evaluate(() => window.marblemoose.select(-1)); }
      if (then === 'replay') { await page.evaluate(() => { for (let i = 0; i < 60 && document.querySelector('#disaster-end').hidden; i++) window.__advance(50); }); await tap('#disaster-replay'); }
      for (const b of (await state()).bad) say(k, `${kind} then ${done.join(', ')}: ${b}`);
    }
    most = Math.max(most, await adv(150)); const after = await state();
    for (const b of after.bad) say(k, `${kind} then ${done.join(', ')}: ${b}`);
    await page.evaluate(() => window.marblemoose.select(-1)); await adv(2);                     // (Rebuild steps aside for a chosen piece)
    await tap('#reset'); await tap('#rebuild'); await adv(150);
    const s = await state();
    if (s.broken || s.parts || s.rewinding || s.ids !== whole) say(k, `${kind} then ${done.join(', ')}: not whole after Rebuild: ${JSON.stringify(s)}`);
    while (errors.length) say(k, `${kind} then ${done.join(', ')}: ${errors.shift()}`);
    console.log(`${k} ${kind} (${top} broke at once, ${after.parts} parts), then ${done.join(', ')}; longest frame ${most.toFixed(0)} ms`, JSON.stringify(await held()));
  }
  console.log(bad ? `${bad} problems` : 'clean');
  await browser.close();
})();
