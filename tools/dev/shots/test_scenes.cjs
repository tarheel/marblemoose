// Needs the dev server (npx vite --port 5199) and Playwright (NODE_PATH=$(npm root -g)). Plays the game's own test scenes
// (Settings, Graphics, Test scenes) in headless Chrome at a graphics level, prints the result screen's text, and checks
// that the saved run, the run shown and the camera are the same afterward. Software rendering: the numbers say nothing
// about an iPad. MIDSHOT=file.png (and MIDWAIT=ms) saves a picture while a scene plays. SOUND=1 turns sound on and
// MUSIC=<id> chooses the music (default off; 'land' is the game's default, Matches the land). LONGTASKS=1 also prints
// the page's long tasks (over 50 ms, Chrome only) with their time since the test began.
// COSTS=1 plays the "What costs what" test instead, STEADY=1 the steady test, CHIP=1 the chip timing test.
// Usage: node test_scenes.cjs <simple|nice|best|auto> [deviceScaleFactor] [out.png]
const { chromium } = require('playwright');
const level = process.argv[2] || 'simple', scale = +(process.argv[3] || 1), shot = process.argv[4];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: scale });
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const store = { v: 2, next: 1, current: { ids: ['start', 'curve-l', 'chute', 'uturn-r', 'finish'], colors: [null, 0xff0000, null, null, null], world: 'earth', count: 7 }, slots: [] };
  const sett = { v: 1, sound: !!process.env.SOUND, music: process.env.MUSIC || 'off', musicVol: 0.5, sfxVol: 1, skin: process.env.SKIN || 'snow', graphics: level, showFps: true };
  await pg.addInitScript(([s, t]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(store), JSON.stringify(sett)]);
  await pg.goto('http://localhost:5199/marblemoose/?debug', { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
  await pg.waitForTimeout(1500);
  const snap = () => pg.evaluate(() => { const v = window.marblemoose.view; return { saved: localStorage.getItem('marblemoose.v2'), ids: window.marblemoose.run.ids.join(' '), colors: JSON.stringify(window.marblemoose.run.colors), cam: JSON.stringify(v.cam), focus: v.focus.toArray().map(x => +x.toFixed(4)).join(','), skin: v.skin, undo: document.getElementById('back').getAttribute('aria-disabled') }; });
  const before = await snap();
  if (process.env.LONGTASKS) await pg.evaluate(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask' }); });
  // OUTLIERS=1: every frame's interval, to list frames far longer than their neighbours (software drawing makes every frame slow).
  if (process.env.OUTLIERS) await pg.evaluate(() => {
    window.__fr = []; let last = 0;
    const lab = () => document.querySelector('.testing span')?.textContent ?? '';
    const f = t => { if (last) window.__fr.push([t, t - last, lab()]); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  });
  if (process.env.CHIP) await pg.evaluate(() => { const t = window.marblemoose.tests; t.chipRounds = 2; t.chipRest = 2; });
  const tTest = await pg.evaluate(() => performance.now());
  await pg.evaluate(id => document.getElementById(id).click(), process.env.CHIP ? 'test-chip' : process.env.STEADY ? 'test-steady' : process.env.COSTS ? 'test-costs' : 'test-scenes');
  const t0 = Date.now();
  if (process.env.MIDSHOT) { await pg.waitForTimeout(+process.env.MIDWAIT || 30000); await pg.screenshot({ path: process.env.MIDSHOT }); }
  await pg.waitForSelector('.panel.results', { state: 'visible', timeout: 600000 });
  const text = await pg.textContent('.report');
  const after = await snap();
  console.log(text);
  if (process.env.LONGTASKS) console.log('long tasks [ms since test, ms]:', JSON.stringify((await pg.evaluate(() => window.__long)).filter(([t, d]) => d >= 150).map(([t, d]) => [Math.round(t - tTest), d])));
  if (process.env.OUTLIERS) {
    const fr = await pg.evaluate(() => window.__fr), out = [];
    for (let i = 0; i < fr.length; i++) {
      const near = fr.slice(Math.max(0, i - 15), i + 16).filter((_, k) => k !== Math.min(i, 15)).map(x => x[1]).sort((a, b) => a - b), med = near[near.length >> 1] || 1;
      if (fr[i][1] > 2.5 * med && fr[i][1] > 250) out.push(`${((fr[i][0] - tTest) / 1000).toFixed(1)}s ${Math.round(fr[i][1])}ms (median near ${Math.round(med)}) ${fr[i][2].replace('Test scene ', '').slice(0, 9)}`);
    }
    console.log('outlier frames:\n  ' + out.join('\n  '));
  }
  console.log(`(wall time ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const k of Object.keys(before)) console.log(k, before[k] === after[k] ? 'same' : `CHANGED: ${before[k]} -> ${after[k]}`);
  if (shot) await pg.screenshot({ path: shot });
  if (errs.length) console.log('errors:', errs.join(' | '));
  await b.close();
})();
