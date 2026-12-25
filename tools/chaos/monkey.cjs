// Chaos monkey for the game in a real browser: taps its way through random sequences of everything a child could do
// (add, delete, swap and insert pieces, undo, clear, paint, races, disasters, rebuild, terrains, scenery, graphics,
// saves, camera gestures, reloads) and checks after every step that nothing went wrong. Not part of `npm test`.
//
//   npx vite --port 5199 &                       # the dev server (window.marblemoose only exists in dev)
//   node tools/chaos/monkey.cjs --seed 7 --steps 400 [--out /tmp/chaos] [--render 4]
//
// Everything it finds goes to <out>/report-<seed>.json (and a line per finding on stdout), with the last actions before
// it, so a finding can be replayed: the same seed takes the same actions while the game behaves the same.
// The game's clock is driven by hand (requestAnimationFrame is replaced), 50 ms of game time a frame, and the picture is
// drawn only every --render frames, so races play much faster than real time even with software rendering.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = +arg('seed', 1), STEPS = +arg('steps', 300), OUT = arg('out', '/tmp/chaos'), RENDER = +arg('render', 30), PLAIN = process.argv.includes('--plain');
const URL = arg('url', 'http://localhost:5199/marblemoose/'), W = +arg('w', 1180), H = +arg('h', 820);
fs.mkdirSync(OUT, { recursive: true });

// A small seeded random (mulberry32), so a seed replays.
let s = SEED >>> 0 || 1;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;

const findings = [], trail = [], seen = new Map();
let page, step = 0, consoleErrs = [], selfReload = false;
function note(kind, detail, extra = {}) {
  const key = kind + ':' + String(detail).slice(0, 120);
  const n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
  if (n > 3) return;                                       // the same thing again: count it, don't repeat it
  const f = { kind, detail, step, seed: SEED, last: trail.slice(-12), ...extra };
  findings.push(f);
  console.log(`[${SEED}:${step}] ${kind}: ${String(detail).slice(0, 300)}`);
  return f;
}

// --- Driving the page -------------------------------------------------------------------------------------------
const INIT = (render) => {
  // Hand-driven frames: the game asks for a frame, we decide when it comes and what time it says.
  const queue = []; let t = 1000; window.__frames = 0; window.__slow = [];
  window.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  window.cancelAnimationFrame = () => {};
  window.__advance = (n, ms = 50) => {
    for (let i = 0; i < n; i++) {
      t += ms; window.__frames++;
      window.__draw = window.__frames % render === 0;
      const now = queue.splice(0);
      const t0 = performance.now();
      for (const f of now) f(t);
      const spent = performance.now() - t0;
      if (spent > 400 && !window.__draw) window.__slow.push({ ms: Math.round(spent), frame: window.__frames });
    }
    return t;
  };
  window.__errors = [];
  window.addEventListener('error', e => window.__errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', e => window.__errors.push('unhandled: ' + String(e.reason && e.reason.stack || e.reason)));
};

let context;
async function boot(fresh) {
  // One browser context throughout, so a reload keeps the page's storage as an iPad would.
  if (page) await page.close();
  context ??= await browser.newContext({ viewport: { width: W, height: H } });
  page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_INTERNET/.test(m.text())) consoleErrs.push(m.text()); });
  page.on('pageerror', e => consoleErrs.push('pageerror: ' + (e.stack || e)));
  page.on('requestfailed', r => { if (!/fonts\.g|googleapis|cloud|marblemoose-server|\/api\//.test(r.url())) consoleErrs.push('request failed: ' + r.url()); });
  page.on('response', r => { if (r.status() >= 400 && !/fonts\.g|googleapis|\/api\//.test(r.url())) consoleErrs.push(`HTTP ${r.status()}: ${r.url()}`); });
  if (fresh) await page.addInitScript(sound => { if (!sessionStorage.getItem('chaos-kept')) { localStorage.clear(); sessionStorage.setItem('chaos-kept', '1'); localStorage.setItem('marblemoose.settings', JSON.stringify({ v: 1, sound, music: sound ? undefined : 'off', musicVol: 0.5, sfxVol: 1, skin: 'meadow', graphics: 'simple' })); } }, process.argv.includes('--sound'));
  await page.addInitScript(INIT, RENDER);
  await page.goto(URL, { waitUntil: 'load' });
  // The game reloads itself after half a second of failing frames (main.ts, frame): that is a finding, with its error.
  page.on('framenavigated', f => { if (f === page.mainFrame()) selfReload = true; });
  await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
  await page.evaluate(() => {
    // Draw only some frames: software rendering is slow, and most checks do not need the picture.
    const v = window.marblemoose.view, real = v.render.bind(v);
    v.render = (dt, clock) => { if (window.__draw) real(dt, clock); };
  });
  // Piece cards carry no id; tag them (they are made in PIECES order, without the start).
  await page.evaluate(async () => {
    const { PIECES } = await import('/marblemoose/src/core/pieces.ts');
    const ids = PIECES.filter(p => p.role !== 'start').map(p => p.id);
    document.querySelectorAll('#palette button.piece').forEach((b, i) => { b.dataset.id = ids[i]; });
  });
  await advance(10);
  // The welcome splash (splash.ts) shows on every open: Play, or now and then the tutorial ("Show me how").
  await dismissSplash();
}
async function dismissSplash() {
  for (let k = 0; k < 20; k++) {
    const sp = await page.$('.splash-play');
    if (!sp || !(await sp.isVisible())) return;
    if (await sp.isEnabled()) { await sp.click(); await advance(5); return; }
    await page.waitForTimeout(250); await advance(2);
  }
}
async function advance(n, ms = 50) {
  try { return await page.evaluate(([n, ms]) => window.__advance(n, ms), [n, ms]); }
  catch (e) {
    if (!/context was destroyed|navigation|reading '(run|view)'/.test(e.message)) throw e;
    await recover();
  }
}
/** The page reloaded under us: say so, with whatever the console said first, and carry on from a fresh page. */
async function recover() {
  note('game reloaded itself', consoleErrs.slice(0, 3).join(' || ') || '(no console error caught)', { console: consoleErrs.slice(0, 10) });
  consoleErrs = []; selfReload = false;
  await boot(false);
}

// --- Looking at the page ----------------------------------------------------------------------------------------
/** Everything the checks need, in one trip. */
const look = () => page.evaluate(async () => {
  const M = window.marblemoose, run = M.run, sim = M.sim;
  const vis = el => el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const hint = document.getElementById('hint');
  const cards = [...document.querySelectorAll('#palette button')].filter(vis).map(b => ({ id: b.dataset.id ?? (b.dataset.id = 'helper ' + b.textContent.trim().slice(0, 24)), no: b.getAttribute('aria-disabled') === 'true', why: b.querySelector('.why')?.textContent ?? '' }));
  const sheets = ['saves', 'disaster-pick', 'settings'].filter(id => !document.getElementById(id).hidden);
  let bad = 0, maxSpeed = 0;
  const marbles = sim.marbles.map(m => { const p = m.body.translation(), v = m.body.linvel(); const sp = Math.hypot(v.x, v.y, v.z); if (!(sp === sp) || !(p.x === p.x)) bad++; maxSpeed = Math.max(maxSpeed, sp || 0); return { at: m.at, reach: m.reach, home: m.home, lost: m.lost, rest: m.rest, held: m.held, riding: m.riding, y: p.y, floor: sim.floor(p.x, p.z), piece: sim.pieceOf(m.at >= 0 ? m.at : m.reach), water: sim.afloat(m) }; });
  let saved = null; try { saved = JSON.parse(localStorage.getItem('marblemoose.v2'))?.current ?? null; } catch { saved = 'unreadable'; }
  return {
    ids: run.ids.slice(), colors: run.colors.slice(), terrain: run.terrain.id, seed: run.terrain.seed, ended: run.ended, onLine: run.onLine,
    hint: vis(hint) ? hint.textContent : '', cards, sheets, bar: !document.getElementById('edit').hidden,
    edit: [...document.querySelectorAll('#edit button')].map(b => b.id),
    marbles, bad, maxSpeed, home: sim.home, clock: sim.clock, broken: [...sim.broken], frames: window.__frames,
    errors: window.__errors.splice(0), slow: window.__slow.splice(0), saved: saved && saved.ids, savedMap: saved && saved.map,
    rebuild: !document.getElementById('rebuild').hidden, go: vis(document.getElementById('go')),
    machines: sim.machines.length,
  };
});

/** The edited run must be exactly the run built from scratch with the same pieces, colors and ground. */
const consistent = () => page.evaluate(async () => {
  const { Run } = await import('/marblemoose/src/core/run.ts');
  const r = window.marblemoose.run;
  const snap = x => JSON.stringify({ ids: x.ids, colors: x.colors, P: Array.from(x.path.P).map(v => +v.toFixed(4)), at: x.placements.map(p => [p.at, p.from, p.to]), m: x.machines.length });
  const fresh = new Run(r.ids, r.startHeight, r.colors, r.terrain);
  return snap(fresh) === snap(r) ? null : { ids: r.ids, fresh: fresh.ids };
});

/** Buttons a finger can see but not press (something on top of them, or off the screen). */
const covered = () => page.evaluate(() => {
  const out = [];
  // With a sheet open, only its own buttons count (the rest is meant to be out of reach).
  const sheet = [...document.querySelectorAll('.sheet, .testing')].find(e => !e.hidden && e.getClientRects().length);
  for (const b of (sheet ?? document).querySelectorAll('button')) {
    if (b.hidden || !b.getClientRects().length || b.closest('[hidden]') || getComputedStyle(b).visibility === 'hidden') continue;
    const r = b.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const name = b.id || b.dataset.id || b.textContent.trim().slice(0, 20);
    if (b.closest('#palette, #tabs')) { if (cy < 0 || cy > innerHeight) out.push({ name, why: 'off screen' }); continue; }   // the strip scrolls sideways
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) { out.push({ name, why: 'off screen', r: [r.left, r.top, r.width, r.height].map(Math.round) }); continue; }
    if (b.closest('.sheet .panel')) { const p = b.closest('.panel').getBoundingClientRect(); if (r.bottom > p.bottom + 1 || r.top < p.top - 1) continue; }   // scrolled inside a panel
    const top = document.elementFromPoint(cx, cy);
    if (top && top !== b && !b.contains(top)) out.push({ name, why: 'covered by ' + (top.id || top.className || top.tagName) });
    if (r.width < 36 || r.height < 36) out.push({ name, why: `small (${Math.round(r.width)}x${Math.round(r.height)})` });
  }
  return out;
});

// --- Actions ----------------------------------------------------------------------------------------------------
async function click(sel) {
  const el = await page.$(sel);
  if (!el || !(await el.isVisible())) return false;
  try { await el.click({ timeout: 2000, force: true }); } catch (e) { note('could not tap', `${sel}: ${String(e.message).split('\n')[0]}`); return false; }
  await advance(2);
  return true;
}
async function clickIn(scope) {
  const els = (await page.$$(scope)).filter(Boolean);
  const vis = []; for (const e of els) if (await e.isVisible()) vis.push(e);
  if (!vis.length) return null;
  const e = pick(vis);
  const label = await e.evaluate(b => b.id || b.dataset.id || b.textContent.trim().slice(0, 24));
  try { await e.click({ timeout: 2000, force: true }); } catch (err) { note('could not tap', `${scope} ${label}: ${String(err.message).split('\n')[0]}`); return null; }
  await advance(2);
  return label;
}
/** Taps a tab, then a card. With `fits`, prefers cards that are not marked refused (most children would). */
async function addPiece(fits) {
  if (chance(0.5)) await clickIn('#tabs button:not([aria-disabled="true"])');
  const cards = await page.$$eval('#palette button', bs => bs.filter(b => !b.hidden && b.getClientRects().length).map(b => ({ id: b.dataset.id, no: b.getAttribute('aria-disabled') === 'true' })));
  if (!cards.length) {
    // The strip steps aside in a race: a child waits for the end, or stops it.
    if (chance(0.4)) { await click('#reset'); return 'no cards, stopped the race'; }
    for (let k = 0; k < 6 && await page.evaluate(() => document.body.classList.contains('racing')); k++) { await advance(200); await check('waiting for the race', 0); }
    return 'no cards, waited';
  }
  const pool = fits ? cards.filter(c => !c.no) : cards;
  // Once a run is a fair length, children like to finish it and race.
  const len = await page.evaluate(() => window.marblemoose.run.ids.length);
  let c = pick(pool.length ? pool : cards);
  const fin = cards.find(x => x.id === 'finish' && !x.no);
  if (fin && len >= 6 && chance(0.35)) c = fin;
  else if (!fin && len >= 6 && chance(0.3)) { await clickIn('#tabs button[data-cat="track"]'); return addPiece(fits && chance(0.5)); }
  const el = await page.$(`#palette button[data-id="${c.id}"]`);
  await el.scrollIntoViewIfNeeded();
  await el.click({ timeout: 2000, force: true });
  await advance(3);
  return `${c.id}${c.no ? ' (marked no)' : ''}`;
}
/** Taps somewhere on a piece in the 3D view, found by asking the view what is under a grid of points. */
async function tapPiece() {
  const at = await page.evaluate(([W, H]) => {
    const v = window.marblemoose.view, hits = [];
    for (let y = 90; y < H - 200; y += 23) for (let x = 20; x < W - 20; x += 23) { const p = v.pick(x, y); if (p >= 0) hits.push([x, y, p]); }
    return hits;
  }, [W, H]);
  if (!at.length) return null;
  const [x, y, p] = pick(at);
  await page.mouse.click(x, y);
  await advance(3);
  return p;
}
async function gesture() {
  const x = 200 + rnd() * (W - 400), y = 150 + rnd() * (H - 400);
  const k = rnd();
  if (k < 0.4) { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 5; i++) { await page.mouse.move(x + i * (rnd() * 60 - 30), y + i * (rnd() * 40 - 20)); await advance(1); } await page.mouse.up(); return 'drag'; }
  await page.mouse.move(x, y);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, (k < 0.7 ? 1 : -1) * 240); await advance(1); }
  return k < 0.7 ? 'zoom out' : 'zoom in';
}

/** A yes-or-no dialog (src/ask.ts) is open: answer it, yes most of the time. Returns whether one was open. */
async function answerAsk() {
  if (!(await page.$('dialog.ask-box[open]'))) return false;
  await page.click(chance(0.8) ? 'dialog.ask-box .ask-yes' : 'dialog.ask-box .ask-row button:not(.ask-yes)');
  await advance(3);
  return true;
}

/** Weighted choices of what to do next. Each returns a short label for the trail. */
const ACTIONS = [
  [30, 'add', () => addPiece(chance(0.8))],
  [11, 'undo', () => click('#back')],
  [2, 'new run', async () => { await click('#menu-open'); await click('#saves-open'); await click('#clear'); await answerAsk(); if (await page.$eval('#saves', e => !e.hidden)) await click('#saves-close'); }],
  [12, 'tap piece', tapPiece],
  [14, 'edit bar', async () => {
    if (!(await page.$eval('#edit', e => !e.hidden))) { const p = await tapPiece(); if (p == null || p < 0) return 'nothing to tap'; }
    const b = await clickIn('#edit button, .on-piece');
    if (chance(0.6) && await page.$('.plus')) { await advance(20); return b + ' > ' + await addPiece(chance(0.7)); }
    return b;
  }],
  [10, 'go', async () => { await click('#go'); await advance(2); if (await page.$('.mp-sheet:not([hidden])')) { if (chance(0.3)) await clickIn('.mp-sheet button'); while (await page.$('dialog[open]')) await click('dialog[open] .mp-ok'); if (await page.$('.mp-sheet:not([hidden])')) await click(chance(0.9) ? '.mp-start' : '.mp-top button:not(.mp-start):last-of-type'); } await advance(30); }],
  [16, 'play on', () => advance(40 + Math.floor(rnd() * 200))],
  [3, 'pause/stop/follow', () => clickIn('#go, #reset, #follow')],
  [6, 'disaster', async () => {
    await click('#menu-open');
    if (!(await click('#disasters'))) { await click('#menu-close'); return 'no button'; }
    const d = await clickIn('#disaster-list button:not([hidden])');
    if (!d && chance(0.5)) await click('#disaster-close');
    // Most disasters then ask for a piece to hit: Anywhere, a tap on a piece, or wander off with the question still up.
    let how = '';
    if (await page.$('#aim-bar:not([hidden])')) {
      const k = rnd();
      if (k < 0.5) { await click('#aim-random'); how = ' anywhere'; }
      else if (k < 0.85) how = ` at ${await tapPiece()}`;
      else if (k < 0.9) { await click('#aim-cancel'); how = ' cancelled'; }
      else how = ' left aiming';
    }
    await advance(20 + Math.floor(rnd() * 300));
    return d + how;
  }],
  [6, 'disaster card', async () => (await clickIn('#disaster-end:not([hidden]) button')) ?? 'none up'],
  [1, 'watch', async () => {
    await click('#menu-open'); if (!(await click('#watch-open'))) { await click('#menu-close'); return 'no button'; }
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) { await advance(100 + Math.floor(rnd() * 900)); await check('watching', 0); if (chance(0.3)) { await click('#demo-pause'); await advance(20); } if (chance(0.6)) await click('#demo-next'); }
    await click('#demo-stop'); await advance(5);
    return n + ' looks';
  }],
  [1.5, 'challenge', async () => {
    const own = (await look()).ids.join(' ');
    await click('#menu-open'); if (!(await click('#challenges-open'))) { await click('#menu-close'); return 'no button'; }
    const l = await clickIn('.ch-level:not(.locked)');
    await clickIn('.challenge-sheet:not([hidden]) button');
    for (let i = 0, n = 3 + Math.floor(rnd() * 8); i < n; i++) {
      if (chance(0.3)) await clickIn('.challenge-sheet:not([hidden]) button, #ch-hint, #ch-goal');
      else await addPiece(true);
      if (chance(0.2)) { await click('#go'); await advance(400); }
    }
    // Out again: the level map's Exit, whatever it is called now.
    for (let k = 0; k < 6 && await page.evaluate(() => document.body.classList.contains('challenge')); k++) {
      await page.$$eval('.challenge-sheet', es => es.forEach(e => { e.hidden = true; }));
      if (await click('#ch-skip')) continue;
      await click('#ch-levels');
      const ex = page.locator('.challenge-sheet:not([hidden]) button', { hasText: /exit|own run|leave|free play/i }).first();
      if (await ex.count()) { await ex.click({ force: true }); await advance(5); }
    }
    await page.$$eval('.challenge-sheet', es => es.forEach(e => { e.hidden = true; }));
    if (await page.evaluate(() => document.body.classList.contains('challenge'))) { note('stuck in a challenge', String(l)); await boot(false); }
    const back = (await look()).ids.join(' ');
    if (back !== own) note('own run lost by a challenge', `before ${own} after ${back}`);
    return l;
  }],
  [3, 'rebuild', async () => { await click('#rebuild'); await click('#rebuild'); }],
  [5, 'settings', async () => {
    await click('#menu-open'); await click('#settings-open');
    // Not the test scenes (each takes minutes) or signing in (a Google window).
    await page.$$eval('#settings-body button', (bs, plain) => bs.forEach(b => { if (/test|costs|parts|sign|google|account|grown|parent/i.test(b.id + ' ' + b.textContent) || (plain && /^(auto|nice|best|simple)$/i.test(b.textContent.trim()))) b.dataset.chaosSkip = '1'; }), PLAIN);
    const out = [];
    for (let i = 0, n = 1 + Math.floor(rnd() * 3); i < n; i++) {
      // Everything in Settings except the test scenes (each takes minutes).
      const l = await clickIn('#settings-body button:not([data-chaos-skip]), #settings-body input[type=checkbox]');
      out.push(l);
      if (l && await answerAsk()) out.push('answered');
    }
    if (await page.$eval('#settings', e => !e.hidden)) await click('#settings-done');
    await advance(10);
    return out.join(', ');
  }],
  [3, 'saves', async () => {
    await click('#menu-open'); await click('#saves-open');
    const l = await clickIn('#saves button');
    await answerAsk();
    if (await page.$eval('#saves', e => !e.hidden)) await click('#saves-close');
    return l;
  }],
  [3, 'paint', async () => { if (!(await page.$eval('#paints', e => e.offsetParent !== null))) await click('#paint-toggle'); return clickIn('#paints button'); }],
  [6, 'camera', gesture],
  [1, 'reload', async () => { const before = (await look()).ids; await boot(false); const after = (await look()).ids; if (before.join() !== after.join()) note('reload lost the run', `before ${before.join(' ')} after ${after.join(' ')}`); }],
];
const TOTAL = ACTIONS.reduce((a, [w]) => a + w, 0);
function chooseAction() { let r = rnd() * TOTAL; for (const a of ACTIONS) { r -= a[0]; if (r < 0) return a; } return ACTIONS[0]; }

// --- Checks after every step ------------------------------------------------------------------------------------
let race = null;              // the race under way: when it started and how far its marbles had got, for spotting stalls
const stats = { taps: 0, refusedCards: 0, refusedMarked: 0, offeredNo: 0, hints: {}, races: 0, raceHome: 0, disasters: 0, deadEnds: 0, longest: 0 };
async function check(label, ms) {
  if (selfReload) await recover();
  const st = await look();
  for (const e of [...consoleErrs.splice(0), ...st.errors]) note('error', e, { ids: st.ids, terrain: st.terrain });
  if (st.bad) note('marble NaN', `${st.bad} marbles with no position`, { ids: st.ids });
  if (st.maxSpeed > 80) note('marble very fast', `${st.maxSpeed.toFixed(0)} m/s`, { ids: st.ids, terrain: st.terrain });
  for (const s of st.slow) note('slow frame', `${s.ms} ms without drawing`, { ids: st.ids, terrain: st.terrain, action: label });
  if (ms > 4000 && !/play on|go|reload|settings|edit bar/.test(label)) note('slow action', `${label} took ${ms} ms`, { ids: st.ids, terrain: st.terrain });
  if (st.hint) stats.hints[st.hint] = (stats.hints[st.hint] ?? 0) + 1;
  // What was built must be what is saved, and what a fresh build of the same pieces gives.
  if (!/^watching/.test(label) && st.saved && st.saved.join() !== st.ids.join()) note('save out of step', `saved ${st.saved.join(' ')} vs run ${st.ids.join(' ')}`);
  if (!/^watching/.test(label) && st.savedMap?.id && st.savedMap.id !== st.terrain) note('save out of step', `saved map ${st.savedMap.id} vs ${st.terrain}`);
  const inc = await consistent();
  if (inc) note('run differs from a fresh build', JSON.stringify(inc), { ids: st.ids, terrain: st.terrain });
  // Dead ends: an unfinished run where nothing in any tab can go on.
  if (!st.ended && !st.bar && st.ids.length > 1) {
    const ok = await page.evaluate(async () => {
      const { PIECES } = await import('/marblemoose/src/core/pieces.ts');
      return PIECES.filter(p => window.marblemoose.run.check(p.id).ok).map(p => p.id);
    });
    if (!ok.length) { stats.deadEnds++; note('dead end', 'nothing can be added and the run has no finish', { ids: st.ids, terrain: st.terrain, seed: st.seed }); }
  }
  // Races: a race where nobody gets further for a long time, with no disaster about, is stuck.
  const active = st.marbles.filter(m => !m.home);
  // Marbles waiting at the end of an unfinished run (or in an unfinished line's station) are not stuck.
  if (active.length && st.ended) {
    const progress = active.reduce((a, m) => a + Math.max(0, m.reach), 0) + st.home * 1000;
    if (!race) race = { since: st.clock, progress, best: progress, ids: st.ids.join(' '), flagged: false };
    if (race.ids !== st.ids.join(' ') || st.broken.length) race = { since: st.clock, progress, best: progress, ids: st.ids.join(' '), flagged: false };
    else if (progress > race.best + 1) { race.best = progress; race.since = st.clock; }
    else if (st.clock - race.since > 60 && !race.flagged) {
      race.flagged = true;
      const where = {}; for (const m of active) where[m.piece] = (where[m.piece] ?? 0) + 1;
      const pieceNames = Object.entries(where).map(([p, n]) => `${n} at ${st.ids[p] ?? 'off track'} (#${p})`).join(', ');
      note('race stuck', `no progress for 60 s of game time: ${pieceNames}`, { ids: st.ids, terrain: st.terrain, marbles: active });
    }
    const off = active.filter(m => m.at < 0 && m.lost > 3 && !m.water && m.y < m.floor + 0.5);
    if (off.length && !st.broken.length) note('marble fell off', off.map(m => `${st.ids[m.piece] ?? '?'} (#${m.piece})`).join(', '), { ids: st.ids, terrain: st.terrain });
  } else race = null;
  const cov = await covered();
  for (const c of cov) note('button hard to press', `${c.name}: ${c.why}`, { sheets: st.sheets, bar: st.bar });
  stats.longest = Math.max(stats.longest, st.ids.length);
  return st;
}

/** What the page holds, now and then: anything that only ever grows would in the end make an iPad reload the page. */
const weights = [];
async function weigh() {
  const w = await page.evaluate(() => {
    const M = window.marblemoose, i = M.view.renderer.info; let objects = 0; M.view.scene.traverse(() => objects++);
    return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, objects, dom: document.querySelectorAll('*').length, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), bodies: M.sim.world?.bodies?.len?.() ?? -1, colliders: M.sim.world?.colliders?.len?.() ?? -1, pieces: M.run.ids.length };
  }).catch(() => null);
  if (w) weights.push({ step, ...w });
}

let browser;
(async () => {
  browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const t0 = Date.now();
  await boot(true);
  await check('boot', 0);
  for (step = 1; step <= STEPS; step++) {
    // A sheet left open (a refused disaster keeps the picker up): most children close it first.
    const open = await page.evaluate(() => ['saves', 'disaster-pick', 'settings'].find(id => !document.getElementById(id).hidden));
    if (open && chance(0.8)) { await click({ saves: '#saves-close', 'disaster-pick': '#disaster-close', settings: '#settings-done' }[open]); trail.push(`${step} close ${open}`); }
    const [, name, fn] = chooseAction();
    const before = Date.now();
    let label = name;
    try {
      const r = await fn();
      label = r == null ? name : `${name}: ${r}`;
    } catch (e) { note('driver error', `${name}: ${String(e.message).split('\n')[0]}`); }
    const ms = Date.now() - before;
    trail.push(`${step} ${label}`); if (process.argv.includes('--verbose')) console.log(`  ${step} ${label} (${ms} ms)`);
    if (name === 'add') {
      stats.taps++;
      if (/marked no/.test(label)) stats.refusedMarked++;
    }
    if (/anywhere|at \d/.test(label) && name === 'disaster') stats.disasters++;
    if (name === 'go') stats.races++;
    const c0 = Date.now();
    try { await check(label, ms); } catch (e) { note('driver error', `check: ${String(e.message).split('\n')[0]}`); if (/closed|crash|Target|destroyed|navigation|reading/.test(e.message)) await recover(); }
    if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(OUT, `shot-${SEED}-${String(step).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 60 }).catch(() => {});
    if (process.argv.includes('--verbose')) console.log(`    check ${Date.now() - c0} ms`);
    if (step % 25 === 0) await weigh();
    // A race left to itself until it ends, now and then, to see where marbles get stuck.
    if (step % 50 === 0) {
      const st = await look();
      if (st.marbles.length) { for (let k = 0; k < 12 && (await look()).marbles.some(m => !m.home); k++) { await advance(200); await check('long play', 0); } }
    }
  }
  const final = await look();
  const report = { seed: SEED, steps: STEPS, minutes: +((Date.now() - t0) / 60000).toFixed(1), finalRun: final.ids, terrain: final.terrain, stats, weights, findings, repeats: Object.fromEntries([...seen].filter(([, n]) => n > 1)), trail };
  fs.writeFileSync(path.join(OUT, `report-${SEED}.json`), JSON.stringify(report, null, 1));
  console.log(`seed ${SEED}: ${STEPS} steps in ${report.minutes} min, ${findings.length} findings, longest run ${stats.longest} pieces`);
  await browser.close();
})().catch(async e => { console.error('monkey crashed:', e); try { fs.writeFileSync(path.join(OUT, `report-${SEED}.json`), JSON.stringify({ seed: SEED, crashed: String(e.stack), findings, trail }, null, 1)); } catch {} process.exit(1); });
