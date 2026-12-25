// What the page holds after doing the same thing over and over: anything that keeps growing would in the end slow an iPad
// down or make it reload the page. Not part of `npm test`.
//   node tools/chaos/leaks.cjs [--only race,edit] [--times 12] [--skin meadow] [--graphics simple] [--url ...]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('url', 'http://localhost:5199/marblemoose/'), TIMES = +arg('times', 12), ONLY = arg('only', 'edit,race,scenery,land,watch,select,picker,level,disaster').split(',');
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/demoRuns.json'), 'utf8'));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  for (const what of ONLY) {
    const ctx = await browser.newContext({ viewport: { width: 590, height: 410 } }), page = await ctx.newPage(), d = LIB[+arg('pick', 0)];
    page.on('pageerror', e => console.log('pageerror', String(e.stack).slice(0, 400)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) console.log('console', m.text().slice(0, 400)); });
    await page.addInitScript(({ run, skin, graphics }) => {
      const queue = []; let t = 1000;
      window.requestAnimationFrame = f => { queue.push(f); return queue.length; }; window.cancelAnimationFrame = () => {};
      window.__advance = (n, ms = 50) => { for (let i = 0; i < n; i++) { t += ms; window.__draw = i === n - 1 || i % 100 === 0; for (const f of queue.splice(0)) f(t); } };
      if (!localStorage.getItem('marblemoose.v2')) { localStorage.setItem('marblemoose.settings', JSON.stringify({ v: 1, sound: false, music: 'off', skin, graphics })); localStorage.setItem('marblemoose.v2', JSON.stringify({ v: 2, current: run, slots: [], next: 1 })); }
    }, { run: { ids: d.ids, colors: [], world: 'jupiter', count: 10, map: d.map, start: d.start }, skin: arg('skin', 'meadow'), graphics: arg('graphics', 'simple') });
    await page.goto(URL); await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
    await page.evaluate(() => { const v = window.marblemoose.view, real = v.render.bind(v); v.render = (dt, c) => { if (window.__draw) real(dt, c); }; document.querySelector('.splash')?.remove(); window.__advance(5); });
    const rows = [];
    for (let k = 0; k <= TIMES; k++) {
      if (k) await page.evaluate(async ({ what, k }) => {
        const M = window.marblemoose, adv = window.__advance, tap = s => { const b = typeof s === 'string' ? document.querySelector(s) : s; b?.click(); return !!b; };
        const cards = () => [...document.querySelectorAll('#palette button.piece')];
        if (what === 'edit') { M.select(3); adv(3); tap('.on-piece.danger, .remove, .on-piece:not(.plus)'); adv(3); tap('#back'); adv(3); }
        if (what === 'select') { M.select(1 + k % (M.run.ids.length - 1)); adv(5); M.select(-1); adv(5); }
        if (what === 'race') { M.go(); adv(600); tap('#reset'); adv(5); }
        if (what === 'scenery') { const b = [...document.querySelectorAll('#settings-body button')].filter(b => /^(Meadow|Desert|Snow|Moon|Jupiter|Candy)$/.test(b.textContent.trim())); for (const x of b) { tap(x); for (let i = 0; i < 8; i++) { adv(6); await new Promise(r => setTimeout(r, 120)); } } }
        if (what === 'land') { tap('#saves-open'); if (k === 1) tap('#save-now'); const { listSlots } = await import('/marblemoose/src/save.ts'); void listSlots; tap('#slots button'); adv(10); }
        if (what === 'watch') { if (k === 1) tap('#watch-open'); else tap('#demo-next'); adv(500); }
        if (what === 'picker') { tap('#go'); adv(5); tap('.mp-top button:not(.mp-start)'); adv(5); document.querySelectorAll('dialog[open]').forEach(x => x.close()); }
        if (what === 'level') { tap('#challenges-open'); tap('.ch-level:not(.locked)'); adv(20); document.querySelectorAll('.challenge-sheet').forEach(e => { e.hidden = true; }); tap('#ch-levels'); [...document.querySelectorAll('.challenge-sheet button')].find(b => /free play/i.test(b.textContent))?.click(); adv(20); }
        if (what === 'disaster') { M.go(); adv(100); const { DISASTERS } = await import('/marblemoose/src/core/disasters.ts'); tap('#disasters'); const all = [...document.querySelectorAll('#disaster-list button')], up = all.filter(b => !b.hidden); tap(up[0]); void DISASTERS; tap('#aim-random'); for (let i = 0; i < 60 && document.querySelector('#disaster-end').hidden; i++) adv(20); tap('#disaster-rebuild'); adv(80); }
      }, { what, k });
      rows.push(await page.evaluate(() => { window.gc?.(); const M = window.marblemoose, i = M.view.renderer.info; let o = 0; M.view.scene.traverse(() => o++); return [i.memory.geometries, i.memory.textures, i.programs.length, o, document.querySelectorAll('*').length, +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), M.sim.world.bodies.len(), M.sim.world.colliders.len()]; }));
    }
    console.log(what + '  [geometries, textures, programs, objects, dom, heap MB, bodies, colliders]\n  ' + rows.filter((_, i) => i < 3 || i === rows.length - 1 || i % 4 === 0).map(r => r.join(' ')).join('\n  '));
    await ctx.close();
  }
  await browser.close();
})();
