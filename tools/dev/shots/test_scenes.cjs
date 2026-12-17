// Needs the dev server (npx vite --port 5199) and Playwright (NODE_PATH=$(npm root -g)). Plays the game's own test scenes
// (Settings, Graphics, Test scenes) in headless Chrome at a graphics level, prints the result screen's text, and checks
// that the saved run, the run shown and the camera are the same afterward. Software rendering: the numbers say nothing
// about an iPad. MIDSHOT=file.png (and MIDWAIT=ms) saves a picture while a scene plays. Usage: node test_scenes.cjs <simple|nice|best|auto> [deviceScaleFactor] [out.png]
const { chromium } = require('playwright');
const level = process.argv[2] || 'simple', scale = +(process.argv[3] || 1), shot = process.argv[4];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: scale });
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const store = { v: 2, next: 1, current: { ids: ['start', 'curve-l', 'chute', 'uturn-r', 'finish'], colors: [null, 0xff0000, null, null, null], world: 'earth', count: 7 }, slots: [] };
  const sett = { v: 1, sound: false, music: 'off', musicVol: 0.5, sfxVol: 1, skin: 'snow', graphics: level, showFps: true };
  await pg.addInitScript(([s, t]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('marblemoose.v2', s); localStorage.setItem('marblemoose.settings', t); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(store), JSON.stringify(sett)]);
  await pg.goto('http://localhost:5199/marblemoose/', { waitUntil: 'load' }); await pg.waitForFunction('window.marblemoose');
  await pg.waitForTimeout(1500);
  const snap = () => pg.evaluate(() => { const v = window.marblemoose.view; return { saved: localStorage.getItem('marblemoose.v2'), ids: window.marblemoose.run.ids.join(' '), colors: JSON.stringify(window.marblemoose.run.colors), cam: JSON.stringify(v.cam), focus: v.focus.toArray().map(x => +x.toFixed(4)).join(','), skin: v.skin, undo: document.getElementById('back').getAttribute('aria-disabled') }; });
  const before = await snap();
  await pg.click('#settings-open'); await pg.click('#test-scenes');
  const t0 = Date.now();
  if (process.env.MIDSHOT) { await pg.waitForTimeout(+process.env.MIDWAIT || 30000); await pg.screenshot({ path: process.env.MIDSHOT }); }
  await pg.waitForSelector('.panel.results', { state: 'visible', timeout: 600000 });
  const text = await pg.textContent('.report');
  const after = await snap();
  console.log(text);
  console.log(`(wall time ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const k of Object.keys(before)) console.log(k, before[k] === after[k] ? 'same' : `CHANGED: ${before[k]} -> ${after[k]}`);
  if (shot) await pg.screenshot({ path: shot });
  if (errs.length) console.log('errors:', errs.join(' | '));
  await b.close();
})();
