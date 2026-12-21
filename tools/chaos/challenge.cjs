// Plays every challenge level in a real browser, through the buttons a child taps, and checks that what the game says
// while building agrees with how the race is judged. Not part of `npm test`; run it after changing challenge mode.
//
//   npx vite --port 5199 &                       # the dev server (window.marblemoose only exists in dev)
//   node tools/chaos/challenge.cjs [--out /tmp/chaos] [--only 1-2] [--w 820 --h 1180]
//
// For each level: open it from the level map, build its reference solution by tapping tabs and piece cards, check that
// every main goal chip about the run is green, that Marblebot is not saying "not quite", press GO, and wait for the
// result card: three stars. Then wrong runs (the owner's 1-2 Left, Right, Long, Finish, and the solution without its
// last real piece plus a finish where that fits): Marblebot must say what is wrong (never cheer), a chip stays grey,
// and the race gives no stars. Last, Exit must give back the player's own run. The game's clock is driven by hand
// (as in monkey.cjs), so races run faster than real time. Writes <out>/challenge.json; exits 1 on any failure.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', '/tmp/chaos'), ONLY = arg('only', ''), W = +arg('w', 1180), H = +arg('h', 820);
const URL = arg('url', 'http://localhost:5199/marblemoose/');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let page;
const fail = (level, what, detail) => { results.push({ level, ok: false, what, detail }); console.log(`FAIL ${level}: ${what} ${detail ?? ''}`); };
const pass = (level, what) => { results.push({ level, ok: true, what }); console.log(`ok   ${level}: ${what}`); };

const INIT = () => {
  const queue = []; let t = 1000; window.__frames = 0;
  window.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  window.cancelAnimationFrame = () => {};
  window.__advance = (n, ms = 50) => { for (let i = 0; i < n; i++) { t += ms; window.__frames++; window.__draw = window.__frames % 8 === 0; for (const f of queue.splice(0)) f(t); } return t; };
  window.__errors = [];
  window.addEventListener('error', e => window.__errors.push(String(e.message)));
  // Every level open, sound off, plain graphics (software rendering is slow).
  if (!sessionStorage.getItem('ch-kept')) {
    localStorage.clear(); sessionStorage.setItem('ch-kept', '1');
    localStorage.setItem('marblemoose.settings', JSON.stringify({ v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: 'meadow', graphics: 'simple' }));
  }
};
const advance = n => page.evaluate(n => window.__advance(n), n);

async function main() {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts|googleapis|\/api\//.test(m.text())) errs.push(m.text()); });
  await page.addInitScript(INIT);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
  await page.evaluate(() => { const v = window.marblemoose.view, real = v.render.bind(v); v.render = (dt, c) => { if (window.__draw) real(dt, c); }; });
  const { LEVELS, ids } = await page.evaluate(async () => {
    const { PIECES } = await import('/marblemoose/src/core/pieces.ts');
    const { LEVELS } = await import('/marblemoose/src/core/challenge.ts');
    const ids = PIECES.filter(p => p.role !== 'start').map(p => p.id);
    document.querySelectorAll('#palette button.piece').forEach((b, i) => { b.dataset.id = ids[i]; });
    // Every level open.
    localStorage.setItem('marblemoose.challenge', JSON.stringify({ stars: Object.fromEntries(LEVELS.map(l => [l.id, 1])), runs: {} }));
    return { LEVELS: LEVELS.map(l => ({ id: l.id, solution: l.solution, guide: !!l.guide, goals: l.goals })), ids };
  });
  await advance(10);
  for (let k = 0; k < 20; k++) { const sp = await page.$('.splash-play'); if (!sp || !(await sp.isVisible())) break; if (await sp.isEnabled()) { await sp.click(); break; } await page.waitForTimeout(250); await advance(2); }
  await advance(5);
  // The player's own run, to check it comes back on Exit.
  const own = await page.evaluate(() => window.marblemoose.run.ids.join(' '));

  // Progress was set before the page read it? It reads on boot; reload once so every level is open.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
  await page.evaluate(ids => { const v = window.marblemoose.view, real = v.render.bind(v); v.render = (dt, c) => { if (window.__draw) real(dt, c); }; document.querySelectorAll('#palette button.piece').forEach((b, i) => { b.dataset.id = ids[i]; }); }, ids);
  await advance(10);
  for (let k = 0; k < 20; k++) { const sp = await page.$('.splash-play'); if (!sp || !(await sp.isVisible())) break; if (await sp.isEnabled()) { await sp.click(); break; } await page.waitForTimeout(250); await advance(2); }
  await advance(5);

  async function open(id) {
    await page.click('#menu-open'); await advance(1); await page.click('#challenges-open'); await advance(2);
    await page.click(`#ch-map .ch-level:has(b:text-is("${id}"))`); await advance(4);
    await page.click('#ch-card .done'); await advance(4);
  }
  async function tap(id) {
    const cat = await page.getAttribute(`#palette .piece[data-id="${id}"]`, 'data-cat');
    await page.click(`#tabs .tab[data-cat="${cat}"]`); await advance(2);
    const b = page.locator(`#palette .piece[data-id="${id}"]`);
    if (await b.getAttribute('aria-disabled') === 'true') return `"${id}" is greyed (${await b.locator('.why').textContent().catch(() => '')})`;
    const before = await page.evaluate(() => window.marblemoose.run.ids.length);
    await b.click(); await advance(6);
    const after = await page.evaluate(() => window.marblemoose.run.ids.length);
    return after === before + 1 ? null : `"${id}" did not go on`;
  }
  async function clear() {
    // Undo until only the start is left (Clear asks twice; Undo is simpler to drive).
    for (let k = 0; k < 30; k++) { const n = await page.evaluate(() => window.marblemoose.run.ids.length); if (n <= 1) return; await page.click('#back'); await advance(3); }
  }
  async function build(level, list) {
    await clear();
    for (const id of list.slice(1)) { const why = await tap(id); if (why) { fail(level, 'build', why); return false; } }
    await advance(10);
    return true;
  }
  /** What the screen says now: chips (met or not), the guide's words and whether they are a "not quite". */
  const screen = () => page.evaluate(() => ({
    chips: [...document.querySelectorAll('.ch-chip:not(.bonus)')].map(c => ({ text: c.textContent.trim(), met: c.classList.contains('met') })),
    guide: (() => { const b = document.querySelector('.guide-bubble'); if (!b || b.hidden) return null; const p = b.querySelector('p'); return { text: p.textContent, miss: p.classList.contains('miss'), cheer: p.classList.contains('done') }; })(),
  }));
  async function race() {
    await page.click('#go'); await advance(4);
    for (let k = 0; k < 400; k++) {
      await advance(20);
      const r = await page.evaluate(() => { const s = document.querySelector('#ch-result'); if (!s || s.hidden) return null; return { stars: s.querySelectorAll('.ch-bigstars .star.on').length, goals: [...s.querySelectorAll('.ch-goals li')].map(li => li.textContent.trim()) }; });
      if (r) { await page.click('#ch-result button:has-text("Keep building"), #ch-result button:has-text("Try again")'); await advance(3); return r; }
    }
    return null;
  }
  const buildGoal = g => g.kind !== 'home' && g.kind !== 'fast';

  for (const l of LEVELS) {
    if (ONLY && l.id !== ONLY) continue;
    await open(l.id);
    // Right: the reference solution.
    if (await build(l.id, l.solution)) {
      const s = await screen(), grey = s.chips.filter((c, i) => buildGoal(l.goals[i]) && !c.met);
      if (grey.length) fail(l.id, 'solution: a goal chip about the run is not green', JSON.stringify(grey)); else pass(l.id, 'solution: goal chips green');
      if (s.guide?.miss) fail(l.id, 'solution: Marblebot says something is wrong', s.guide.text);
      const r = await race();
      if (!r) fail(l.id, 'solution: no result card'); else if (r.stars !== 3) fail(l.id, `solution: ${r.stars} stars`, r.goals.join(' | ')); else pass(l.id, 'solution: 3 stars');
    }
    // Wrong: the owner's run on 1-2, and on every level the solution without its last piece before the finish.
    const wrong = [l.solution.slice(0, -2).concat('finish')];
    if (l.id === '1-2') wrong.unshift(['start', 'curve-l', 'curve-r', 'long', 'finish']);
    for (const ids of wrong) {
      if (ids.length < 2) continue;
      // Some of these may be refused by the rules (too low): that is fine, nothing to judge.
      await clear();
      let refused = false;
      for (const id of ids.slice(1)) if (await tap(id)) { refused = true; break; }
      if (refused) continue;
      await advance(10);
      const s = await screen(), allMet = s.chips.every((c, i) => !buildGoal(l.goals[i]) || c.met);
      if (allMet) continue;                    // this one happens to pass; nothing wrong to say
      if (l.guide && s.guide && s.guide.cheer) fail(l.id, `wrong run ${ids.join(' ')}: Marblebot cheers`, s.guide.text);
      if (l.guide && s.guide && !s.guide.miss) fail(l.id, `wrong run ${ids.join(' ')}: Marblebot does not say what is wrong`, s.guide.text);
      const r = await race();
      if (!r) fail(l.id, `wrong run ${ids.join(' ')}: no result card`);
      else if (r.stars !== 0) fail(l.id, `wrong run ${ids.join(' ')}: ${r.stars} stars with a grey goal`, r.goals.join(' | '));
      else pass(l.id, `wrong run ${ids.join(' ')}: told what is wrong, no stars`);
    }
    await page.click('#ch-exit'); await advance(6);
    const back = await page.evaluate(() => window.marblemoose.run.ids.join(' '));
    if (back !== own) fail(l.id, 'Exit did not give back the player\'s run', `${back} vs ${own}`);
  }
  const jsErr = [...errs, ...(await page.evaluate(() => window.__errors))];
  if (jsErr.length) fail('all', 'errors on the page', jsErr.slice(0, 5).join('\n'));
  fs.writeFileSync(path.join(OUT, 'challenge.json'), JSON.stringify(results, null, 1));
  const bad = results.filter(r => !r.ok).length;
  console.log(`${results.length - bad} passed, ${bad} failed. Details: ${path.join(OUT, 'challenge.json')}`);
  await browser.close();
  process.exit(bad ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
