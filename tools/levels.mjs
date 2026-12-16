#!/usr/bin/env node
/**
 * npm run levels: sets the loudness trim (`level`) of each song made from a MIDI file, so every tune
 * plays at about the same loudness as the game's own four.
 *
 * It starts the dev server, opens a headless Chrome (or Chromium, or Edge) on it, plays each tune
 * offline with the game's own voices (src/loudness.ts), and writes `level` and `measured` into
 * src/songs.imported.json. Only new or changed songs are measured; `npm run levels -- --all` redoes all.
 * Set CHROME=/path/to/chrome if it cannot find the browser.
 */
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'songs.imported.json');
const all = process.argv.includes('--all');

const CHROMES = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

/** The songs file, in the layout tools/midi2song.py writes: one song per name, one part per line. */
const KEYS = ['bpm', 'vol', 'swing', 'lp', 'level', 'measured', 'parts', 'drums'];
const j = x => Array.isArray(x) ? '[' + x.map(j).join(', ') + ']'
  : x && typeof x === 'object' ? '{' + Object.entries(x).map(([k, v]) => JSON.stringify(k) + ': ' + j(v)).join(', ') + '}' : JSON.stringify(x);
function dumps(songs) {
  const out = Object.entries(songs).map(([name, sg]) => {
    const keys = [...KEYS.filter(k => k in sg), ...Object.keys(sg).filter(k => !KEYS.includes(k))];
    const lines = keys.map(k => k === 'parts' ? '    "parts": [\n' + sg.parts.map(p => '      ' + j(p)).join(',\n') + '\n    ]' : `    ${JSON.stringify(k)}: ${j(sg[k])}`);
    return `  ${JSON.stringify(name)}: {\n${lines.join(',\n')}\n  }`;
  });
  return out.length ? '{\n' + out.join(',\n') + '\n}\n' : '{}\n';
}

async function main() {
  const songs = JSON.parse(readFileSync(FILE, 'utf8'));
  if (!Object.keys(songs).length) { console.log('No songs in src/songs.imported.json; nothing to measure.'); return; }
  const chrome = CHROMES.find(p => existsSync(p));
  if (!chrome) throw new Error('Could not find Chrome, Chromium or Edge. Set CHROME=/path/to/the/browser and run again.');

  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, strictPort: false } });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const profile = mkdtempSync(join(tmpdir(), 'marblemoose-levels-'));
  const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-component-update', '--disable-background-networking', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const wsUrl = await new Promise((ok, fail) => {
      let err = '';
      const timer = setTimeout(() => fail(new Error('The browser did not start:\n' + err)), 30000);
      browser.stderr.on('data', d => { err += d; const m = /DevTools listening on (ws:\S+)/.exec(err); if (m) { clearTimeout(timer); ok(m[1]); } });
      browser.on('exit', () => fail(new Error('The browser quit:\n' + err)));
    });
    const ws = new WebSocket(wsUrl); let id = 0; const waiting = new Map();
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    ws.onmessage = e => { const m = JSON.parse(e.data); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
    const send = (method, params = {}, sessionId) => new Promise((ok, fail) => { const n = ++id; waiting.set(n, [ok, fail]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

    const { targetId } = await send('Target.createTarget', { url: base + 'tools/levels.html' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    for (let k = 0; k < 100 && (await evaluate('document.readyState')) !== 'complete'; k++) await new Promise(r => setTimeout(r, 100));
    console.log('Measuring (this plays every tune offline; long songs take a while)...');
    const { tunes, imported } = await evaluate(`import(${JSON.stringify(new URL(base).pathname + 'src/loudness.ts')}).then(m => m.measureAll())`);

    const target = tunes.reduce((s, t) => s + t.rmsADb, 0) / tunes.length;
    console.log(`The game's own tunes (A-weighted, default settings): ${tunes.map(t => `${t.name} ${t.rmsADb.toFixed(1)} dB`).join(', ')}; target ${target.toFixed(1)} dB.`);
    for (const t of tunes) if (Math.abs(t.rmsADb - target) > 1.5) console.log(`  Note: ${t.name} is ${(t.rmsADb - target).toFixed(1)} dB off the others; its level is set by hand in src/music.ts.`);
    let changed = 0;
    for (const m of imported) {
      const sg = songs[m.name];
      if (!sg) continue;
      if (!all && sg.measured?.hash === m.hash && typeof sg.level === 'number') { console.log(`  ${m.name}: unchanged, level ${sg.level}`); continue; }
      const level = Number((10 ** ((target - m.rmsADb) / 20)).toPrecision(4)), gain = 20 * Math.log10(level);
      sg.level = level;
      sg.measured = { hash: m.hash, peakDb: +(m.peakDb + gain).toFixed(1), rmsADb: +(m.rmsADb + gain).toFixed(1), mostOsc: m.mostOsc, dropped: m.dropped };
      changed++;
      console.log(`  ${m.name}: ${m.seconds.toFixed(1)} s a time round, ${m.rmsADb.toFixed(1)} dB at level 1, so level ${level}; peak ${sg.measured.peakDb} dB; at most ${m.mostOsc} oscillators, ${m.dropped} notes dropped by the cap.`);
      if (sg.measured.peakDb > -1) console.log(`  Warning: ${m.name} peaks at ${sg.measured.peakDb} dB, close to clipping.`);
    }
    if (changed) { writeFileSync(FILE, dumps(songs)); console.log(`Wrote ${changed} level(s) into src/songs.imported.json.`); }
    else console.log('Nothing changed.');
    ws.close();
  } finally {
    browser.kill(); await server.close();
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* a locked profile folder is harmless */ }
  }
}

main().catch(e => { console.error(e.message ?? e); process.exit(1); });
