// Pictures of the bodies as baked: npx vite --port 5199, then node tools/creatures/preview.cjs '[["cat","nice",0.6,1.3,30,6,0]]' (name, level, angle round, tilt, distance, height and x looked at) [out]
// The cat posed: [[coat number,"nice",{"sit":1,"stare":true},2 (seconds),angle round,tilt,distance,height,x]]
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 900, height: 700 } }); pg.on('console', m => { if (m.type() !== 'debug') console.log(m.text().slice(0, 900)); }); pg.on('pageerror', e => console.log(String(e)));
  await pg.goto('http://localhost:5199/marblemoose/tools/creatures/preview.html'); await pg.waitForFunction('window.ready', null, { timeout: 12000 });
  const out = process.argv[3] || '/tmp/cr'; fs.mkdirSync(out, { recursive: true });
  for (const [i, j] of JSON.parse(process.argv[2]).entries()) { const n = await pg.evaluate(a => typeof a[0] === 'number' ? window.cat(...a) : window.show(...a), j); const u = await pg.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', 0.9)); fs.writeFileSync(`${out}/${i}-${j[0]}.jpg`, Buffer.from(u.split(',')[1], 'base64')); console.log(i, j[0], n); }
  await b.close();
})();
