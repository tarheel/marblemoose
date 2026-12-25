// Plays every disaster in every scenery it is offered in, in a real browser, the way a player does: GO, the Menu's
// Disasters, Anywhere, the card at the end, See replay, Rebuild, then a clean race. Not part of `npm test`.
//
//   npx vite --port 5199 &                       # the dev server (window.marblemoose only exists in dev)
//   node tools/chaos/disasters.cjs [--skin moon] [--only ufo] [--pick 0] [--graphics simple] [--again 1] [--line rail] [--twice] [--shots]
//
// For each: errors in the page; a disaster or a replay that never ends; a card that does not come up; marbles with no
// position; pieces still broken, or a changed ground, after Rebuild; a race afterward that does not bring its marbles
// home. `--again 10` plays the same one ten times on one page and prints what the page holds after each, to see leaks.
// `--twice` adds the Finish by hand first, then hits the run again after the card (instead of See replay) and takes the
// Finish off with Undo while things are still falling, and adds it back: everything must be mended then too.
// Writes <out>/disasters-<skin>.json. The game's clock is driven by hand, as in monkey.cjs.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', '/tmp/chaos'), URL = arg('url', 'http://localhost:5199/marblemoose/'), ONLY = arg('only', ''), LINE = arg('line', ''), PICK = +arg('pick', 0), AGAIN = +arg('again', 1);
const SKINS = arg('skin', 'meadow,desert,snow,moon,jupiter,candy').split(','), GRAPHICS = arg('graphics', 'simple'), SHOTS = process.argv.includes('--shots'), TWICE = process.argv.includes('--twice');
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/demoRuns.json'), 'utf8'));
// --line rail / coaster: a run on flat ground with one of those in it instead (the Watch library has none).
const LINES = {
  rail: ['start', 'straight', 'station', 'rail', 'rail-l', 'rail', 'rail-r', 'rail', 'station-end', 'curve-l', 'straight', 'finish'],
  coaster: ['start', 'straight', 'coaster', 'cst-lift', 'cst-drop', 'cst-l', 'cst-loop', 'cst-end', 'curve-r', 'straight', 'finish'],
};
const TERRAIN = { tsunami: ['island'], eruption: ['island', 'summit'], avalanche: ['summit'] };
const KINDS = ['meteor', 'lightning', 'earthquake', 'tornado', 'hail', 'beavers', 'wildfire', 'tsunami', 'eruption', 'candy', 'mossback', 'icecrab', 'serpent', 'crater', 'jelly', 'gummy', 'cat', 'robot', 'ufo', 'avalanche', 'sandstorm', 'redstorm', 'sinkhole'];
fs.mkdirSync(OUT, { recursive: true });

const INIT = ({ run, skin, graphics }) => {
  const queue = []; let t = 1000; window.__n = 0; window.__every = 200;
  window.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  window.cancelAnimationFrame = () => {};
  window.__advance = (n, ms = 50) => { for (let i = 0; i < n; i++) { t += ms; window.__n++; window.__draw = window.__n % window.__every === 0; for (const f of queue.splice(0)) f(t); } };
  window.__errors = [];
  window.addEventListener('error', e => window.__errors.push(String(e.error?.stack || e.message)));
  window.addEventListener('unhandledrejection', e => window.__errors.push('unhandled: ' + String(e.reason?.stack || e.reason)));
  localStorage.setItem('marblemoose.settings', JSON.stringify({ v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin, graphics }));
  localStorage.setItem('marblemoose.v2', JSON.stringify({ v: 2, current: run, slots: [], next: 1 }));
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  for (const skin of SKINS) {
    const out = [];
    for (const kind of KINDS) {
      if (ONLY && !ONLY.split(',').includes(kind)) continue;
      const lands = TERRAIN[kind] ?? null, own = LIB.filter(r => (!lands || lands.includes(r.map.id)) && (r.skin === skin)), pool = own.length ? own : LIB.filter(r => !lands || lands.includes(r.map.id));
      const d = LINE ? { ids: LINES[LINE], start: 16, skin, map: { id: lands ? lands[lands.length - 1] : 'flat', seed: 0 } } : pool[(PICK * 7 + KINDS.indexOf(kind)) % pool.length];
      const res = { skin, kind, map: d.map.id, ids: d.ids, bad: [] }, bad = (what) => { if (!res.bad.includes(what)) res.bad.push(what); };
      const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } }), page = await ctx.newPage(), t0 = Date.now();
      page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load/.test(m.text())) bad('console: ' + m.text().slice(0, 600)); });
      page.on('pageerror', e => bad('pageerror: ' + String(e.stack || e).slice(0, 600)));
      try {
        await page.addInitScript(INIT, { run: { ids: TWICE ? d.ids.slice(0, -1) : d.ids, colors: [], world: 'jupiter', count: 5, map: d.map, start: d.start }, skin, graphics: GRAPHICS });
        await page.goto(URL, { waitUntil: 'load' });
        await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
        await page.evaluate(() => { const v = window.marblemoose.view, real = v.render.bind(v); v.render = (dt, c) => { if (window.__draw) real(dt, c); }; document.querySelector('.splash')?.remove(); });
        const adv = n => page.evaluate(n => window.__advance(n), n);
        const tap = s => page.evaluate(s => { const b = document.querySelector(s); if (!b || b.hidden || b.closest('[hidden]')) return false; b.click(); return true; }, s);
        const state = () => page.evaluate(() => { const M = window.marblemoose, s = M.sim; return { ids: M.run.ids.length, n: s.marbles.length, home: s.home, nan: s.marbles.some(m => { const p = m.body.translation(); return !(p.x === p.x); }), broken: s.broken.size, which: [...s.broken].sort((a, b) => a - b).join(' '), ground: s.terrain === M.run.terrain, ride: !!M.view.ride, card: document.querySelector('#disaster-end:not([hidden])')?.textContent ?? '', rewinding: !!M.fx.rewinding }; });
        const until = async (f, secs) => { for (let t = 0; t < secs; t += 1) { await adv(20); const s = await state(); if (s.nan) bad('marble with no position'); if (f(s)) return { t, s }; } return null; };
        const shot = async n => { if (SHOTS) { await page.evaluate(() => { window.__every = 1; window.__advance(1); window.__every = 200; }); await page.screenshot({ path: path.join(OUT, `dis-${skin}-${kind}-${n}.jpg`), type: 'jpeg', quality: 70 }); } };
        await adv(10);
        const addFinish = () => page.evaluate(async () => { const { PIECES } = await import('/marblemoose/src/core/pieces.ts'); const i = PIECES.filter(p => p.role !== 'start').findIndex(p => p.id === 'finish'); document.querySelectorAll('#palette .piece:not(.helper)')[i].click(); });
        if (TWICE) { await addFinish(); await adv(10); }
        if ((await state()).ids !== d.ids.length) bad('the run did not load whole');
        res.held = [];
        const strike = async () => {
          await tap('#menu-open'); await tap('#disasters'); await adv(2);
          const name = await page.evaluate(async kind => { const { DISASTERS } = await import('/marblemoose/src/core/disasters.ts'); const i = DISASTERS.findIndex(x => x.id === kind), b = document.querySelectorAll('#disaster-list button')[i]; if (b.hidden) return null; b.click(); return DISASTERS[i].name; }, kind);
          if (!name) return false;
          await page.waitForTimeout(400);                     // a creature's model comes over the network
          await tap('#aim-random');
          return true;
        };
        for (let k = 0; k < AGAIN; k++) {
          await page.evaluate(() => window.marblemoose.go()); await adv(160);
          if (!(await strike())) { res.skip = true; break; }
          await adv(60); await shot('mid');
          const over = await until(s => s.card, 120);
          if (!over) { bad('the disaster never ended (2 minutes)'); break; }
          res.secs = over.t + 3; res.card = over.s.card; res.broken = over.s.broken;
          await shot('card');
          if (await page.evaluate(() => !!window.marblemoose.view.ride || document.querySelector('#follow').getAttribute('aria-pressed') === 'true')) bad('the camera is not back on the whole run when it is over');
          if (TWICE) {
            await tap('#disaster-close-end'); const was = over.s.broken;
            if (await strike()) { await until(s => s.broken > was || s.card, 60); await adv(20); await shot('again'); res.again = (await state()).broken; }
            if (!(await tap('#back'))) bad('no Undo');
            await adv(40);
            const s = await state();
            if (s.broken || !s.ground || s.ids !== d.ids.length - 1) bad(`after Undo: ${s.broken} broken, ground ${s.ground}, ${s.ids} pieces`);
            await addFinish(); await adv(20);
            const now = await state(); if (now.ids !== d.ids.length || now.broken) bad(`after adding the Finish again: ${now.ids} pieces, ${now.broken} broken`);
            await tap('#reset'); await adv(10);              // the marbles still about from before
            continue;
          }
          if (await tap('#disaster-replay')) { const r = await until(s => s.card, 120); if (!r) bad('the replay never ended'); else { res.replay = r.t; if (r.s.which !== over.s.which) bad(`the replay broke other pieces: ${over.s.which} then ${r.s.which}`); } }
          else bad('no See replay');
          if (!(await tap('#disaster-rebuild'))) bad('no Rebuild');
          await adv(80);
          const after = await state();
          if (after.rewinding) bad('still rewinding 4 s after Rebuild'); if (after.broken) bad(`${after.broken} pieces still broken after Rebuild`); if (!after.ground) bad('the ground is still changed after Rebuild');
          if (AGAIN > 1) { const h = await page.evaluate(() => { window.gc?.(); window.__every = 1; window.__advance(2); window.__every = 200; const M = window.marblemoose, i = M.view.renderer.info; let o = 0; M.view.scene.traverse(() => o++); return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, objects: o, dom: document.querySelectorAll('*').length, heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), bodies: M.sim.world.bodies.len(), colliders: M.sim.world.colliders.len() }; }); res.held.push(h); console.log(skin, kind, k + 1, JSON.stringify(h)); }
        }
        if (!res.skip && AGAIN === 1) {
          await page.evaluate(() => window.marblemoose.go()); await adv(20);
          const n = (await state()).n;
          // Where each marble was last seen, so one that is lost says where.
          await page.evaluate(() => { const real = window.__advance, M = window.marblemoose, seen = window.__last = new Map(); window.__advance = (n, ms) => { for (let i = 0; i < n; i += 5) { real(Math.min(5, n - i), ms); for (const m of M.sim.marbles) { const p = m.body.translation(); seen.set(m.racer, { home: m.home, at: m.at, reach: m.reach, piece: M.run.ids[M.sim.pieceOf(m.at >= 0 ? m.at : m.reach)], rest: +m.rest.toFixed(1), down: +(m.down ?? 0).toFixed(1), age: +m.age.toFixed(1), held: !!m.held, riding: !!m.riding, p: [p.x, p.y, p.z].map(v => +v.toFixed(2)), above: +(p.y - M.sim.floor(p.x, p.z)).toFixed(2), water: !!M.sim.afloat(m) }); } } }; });
          const done = await until(s => !s.n, 420);
          const s = await state(); res.home = `${s.home}/${n}`;
          if (!done) bad('the race after never ended'); else if (s.home < n) bad(`only ${s.home} of ${n} home in the race after Rebuild; lost: ${JSON.stringify(await page.evaluate(() => [...window.__last.values()].filter(m => !m.home)))}`);
        }
        for (const e of await page.evaluate(() => window.__errors)) bad('error: ' + e.slice(0, 500));
      } catch (e) { bad('driver: ' + String(e.message).split('\n')[0]); }
      await ctx.close();
      if (res.skip) continue;
      out.push(res);
      console.log(`${res.bad.length ? 'BAD ' : 'ok  '} ${skin} ${kind} on ${d.map.id}: ${res.secs ?? '?'} s, "${res.card ?? ''}", after ${res.home ?? '-'} (${Math.round((Date.now() - t0) / 1000)} s)${res.bad.map(b => '\n       ' + b).join('')}`);
      fs.writeFileSync(path.join(OUT, `disasters-${skin}.json`), JSON.stringify(out, null, 1));
    }
  }
  await browser.close();
})();
