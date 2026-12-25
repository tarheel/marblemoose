// Finds orphaned words: text that wraps and leaves its last word alone on the last line (owner, 2026-12-25).
// Not part of `npm test`; run it after adding text or a new place that shows text.
//
//   npx vite --port 5199 &
//   node tools/dev/orphans.cjs [--shots /tmp/orphans]
//
// 1. Every line in tools/voice/lines.json is put in every kind of message box, at each screen size.
// 2. The game's own sheets are opened and scanned as they are.
// Labels of up to three words (a piece card's "Black hole") are left out: they have to break somewhere.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('url', 'http://localhost:5199/marblemoose/'), SHOTS = arg('shots', '');
const SIZES = [[1080, 810], [1180, 820], [1366, 1024], [820, 1180], [744, 1133]];      // iPads; a phone's boxes are too narrow for this to be a fair check
const LINES = JSON.parse(fs.readFileSync(path.join(__dirname, '../voice/lines.json'), 'utf8'));
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

/** In the page: the text's lines as drawn, each a list of words. */
const HELPERS = () => {
  window.__rows = node => {
    const rows = [], walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let t; (t = walk.nextNode()); ) for (const m of t.data.matchAll(/[^\s]+/g)) {
      r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
      const b = r.getClientRects()[0]; if (!b || !b.width) continue;
      const last = rows.at(-1);
      if (last && Math.abs(last.y - (b.top + b.height / 2)) < b.height * 0.6) last.words.push(m[0]); else rows.push({ y: b.top + b.height / 2, words: [m[0]] });
    }
    return rows.map(r => r.words);
  };
  window.__orphan = node => { const rows = window.__rows(node); return rows.length > 1 && rows.flat().length > 3 && rows.at(-1).length === 1 && rows.map(r => r.join(' ')).join(' / '); };
  // Boxes as the game makes them: outer HTML with one [data-t] for the text.
  window.__boxes = {
    hint: '<p class="toy hint" data-t></p>',
    aim: '<div class="toy aim-bar"><span data-t></span><button class="toy">Anywhere</button><button class="toy">Cancel</button></div>',
    guide: '<div class="toy guide-bubble"><span class="face"></span><div class="words"><p data-t></p></div></div>',
    remark: '<div class="bot-bubble" data-t></div>',
    end: '<div class="toy disaster-end"><h3>Done</h3><p data-t></p></div>',
    ask: '<dialog open class="toy ask-box"><p data-t></p></dialog>',
    note: '<div class="sheet"><div class="toy panel settings"><p class="set-note" data-t></p></div></div>',
    blurb: '<div class="sheet challenge-sheet"><div class="toy panel"><p class="ch-blurb" data-t></p></div></div>',
  };
  window.__try = lines => {
    const out = {};
    for (const [k, html] of Object.entries(window.__boxes)) {
      const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d);
      const t = d.querySelector('[data-t]'); out[k] = [];
      for (const l of lines) { t.textContent = l; const o = window.__orphan(t); if (o) out[k].push(o); }
      d.remove();
    }
    return out;
  };
  /** Every block of text now on the screen. */
  window.__scan = () => [...document.querySelectorAll('body *')].filter(e => !e.closest('svg') && e.checkVisibility() && getComputedStyle(e).display !== 'inline'
    && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(window.__orphan).filter(Boolean);
};

async function check(browser, w, h) {
  const out = new Map(), add = (x, where) => out.set(x, (out.get(x) ?? []).concat(where));
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  // The 3D picture is not needed: frames stop once the game is up.
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => window.__still ? 0 : raf(f); });
  await page.goto(URL); await page.evaluate(HELPERS);
  await page.waitForFunction(() => window.marblemoose, null, { timeout: 120000 });
  await page.evaluate(() => { window.__still = true; return Promise.all([document.fonts.load('18px Andika'), document.fonts.load('700 18px Andika'), document.fonts.load('18px "Lilita One"')]); });
  const found = await page.evaluate(l => window.__try(l), LINES);
  for (const [k, v] of Object.entries(found)) for (const x of v) add(x, k);
  const see = async name => {
    for (const x of await page.evaluate(() => window.__scan())) add(x, name);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${w}-${name}.jpg`), type: 'jpeg', quality: 80 });
  };
  const tap = async s => { if (!await page.evaluate(s => { const b = document.querySelector(s); b?.click(); return !!b; }, s)) throw new Error('no ' + s); };
  await see('splash');
  await tap('.splash-gestures'); await see('gestures'); await tap('.gestures-sheet button');
  await tap('.splash-play'); await see('game');
  for (const [name, open, close] of [['runs', '#saves-open', '#saves-close'], ['settings', '#settings-open', '#settings-done'], ['disasters', '#disasters', '#disaster-close'], ['menu', '#menu-open', '#menu-close']]) {
    await tap(open); await see(name); await tap(close);
  }
  await tap('#challenges-open'); await see('challenges');
  await tap('.ch-level:not(.locked)'); await see('goal');
  await page.close();
  return out;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let total = 0;
  for (const [w, h] of SIZES) {
    const out = await check(browser, w, h);
    total += out.size; console.log(`${w}x${h}: ${out.size}`);
    for (const [x, where] of [...out].slice(0, +arg('show', 12))) console.log(`  ${where.join(', ')}: ${x}`);
  }
  await browser.close();
  console.log(total ? `${total} orphaned words` : 'No orphaned words');
  process.exit(total ? 1 : 0);
})();
