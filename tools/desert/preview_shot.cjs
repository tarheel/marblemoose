// Dev only: a picture of tools/desert/preview.html (needs npx vite --port 5199). Usage: node preview_shot.cjs '?cam=near|far|low|close&i=0' out.png
const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:5199/marblemoose/tools/desert/preview.html' + (process.argv[2] || '')); await p.waitForFunction('window.done', null, { timeout: 120000 }).catch(() => {});
  const url = await p.evaluate(() => document.getElementById('c').toDataURL('image/png')); fs.writeFileSync(process.argv[3] || '/tmp/dz/prev.png', Buffer.from(url.split(',')[1], 'base64'));
  console.log(await p.evaluate('window.tris'), errs.join(' | ')); await b.close(); })();
