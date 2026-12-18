// Records each made-up sound effect once (tools/sfx/loudness.html), for tools/sfx/build.py to match the recordings' loudness to:
// run `npx vite --port 5199` first, then `node tools/sfx/loudness.cjs` (needs Playwright). Writes tools/sfx/.cache/now/*.wav.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage(), dir = path.join(__dirname, '.cache', 'now');
  page.on('pageerror', e => console.log('page error', e.message));
  await page.goto('http://localhost:5199/marblemoose/tools/sfx/loudness.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  fs.mkdirSync(dir, { recursive: true });
  for (const name of await page.evaluate(() => window.names))
    fs.writeFileSync(path.join(dir, name + '.wav'), Buffer.from(await page.evaluate(n => window.render(n), name), 'base64'));
  console.log('recorded the made-up sounds in', dir);
  await browser.close();
})();
