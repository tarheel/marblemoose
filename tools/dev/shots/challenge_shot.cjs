// Pictures of challenge levels part-built, from a fixed camera: node tools/dev/shots/challenge_shot.cjs 3-4 lift,long,long out.jpg [reset]
// Uses stepped frames (no waiting in real time), as tools/chaos/challenge.cjs does.
const { chromium } = require('playwright');
const [,, LEVEL, LIST, OUT, CAM] = process.argv;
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
const advance = (page, n) => page.evaluate(n => window.__advance(n), n);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 })).newPage();
  page.on('pageerror', e => console.log('error', e.message));
  await page.addInitScript(INIT);
  const boot = async () => {
    await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
    await advance(page, 10);
    for (let k = 0; k < 20; k++) { const sp = await page.$('.splash-play'); if (!sp || !(await sp.isVisible())) break; if (await sp.isEnabled()) { await sp.click(); break; } await page.waitForTimeout(250); await advance(page, 2); }
    await advance(page, 5);
  };
  await page.goto('http://localhost:5199/marblemoose/', { waitUntil: 'load' });
  await page.waitForFunction('window.marblemoose && window.marblemoose.run', null, { timeout: 60000 });
  const ids = await page.evaluate(async () => {
    const { PIECES } = await import('/marblemoose/src/core/pieces.ts');
    const { LEVELS } = await import('/marblemoose/src/core/challenge.ts');
    localStorage.setItem('marblemoose.challenge', JSON.stringify({ stars: Object.fromEntries(LEVELS.map(l => [l.id, 1])), runs: {} }));
    return PIECES.filter(p => p.role !== 'start').map(p => p.id);
  });
  await page.reload({ waitUntil: 'load' });
  await boot();
  await page.evaluate(ids => document.querySelectorAll('#palette button.piece').forEach((b, i) => { b.dataset.id = ids[i]; }), ids);
  await page.click('#menu-open'); await advance(page, 1); await page.click('#challenges-open'); await advance(page, 2);
  await page.click(`#ch-map .ch-level:has(b:text-is("${LEVEL}"))`); await advance(page, 4);
  await page.click('#ch-card .done'); await advance(page, 4);
  for (const id of (LIST || '').split(',').filter(Boolean)) {
    const cat = await page.getAttribute(`#palette .piece[data-id="${id}"]`, 'data-cat');
    await page.click(`#tabs .tab[data-cat="${cat}"]`); await advance(page, 2);
    await page.click(`#palette .piece[data-id="${id}"]`); await advance(page, 6);
  }
  if (CAM === 'reset') { await page.click('#view-all'); }
  await advance(page, 80);
  await page.evaluate(() => { window.__draw = true; window.__advance(1); window.__draw = true; });
  await page.evaluate(() => { const q = window.__frames; });
  await advance(page, 8);
  await page.screenshot({ path: OUT, type: 'jpeg', quality: 85 });
  await browser.close();
})();
