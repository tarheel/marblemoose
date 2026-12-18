#!/usr/bin/env node
/**
 * Renders studio songs offline in headless Chromium: loudness, peaks, notes dropped by the cap, and a
 * WAV (and MP3, if ffmpeg is there) to listen to.
 *   node tools/dev/studio.mjs [ids...] [--out dir] [--loops n] [--tempo k] [--level]   (--tempo: play k times as fast; --level: print the trim to reach -38 dB A)
 */
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const out = opt('--out', '/tmp/studio'), loops = +opt('--loops', 1), tempo = +opt('--tempo', 1), mp3 = !args.includes('--no-mp3');
const stemsOnly = args.includes('--stems');
const ids = args.filter(a => !a.startsWith('--'));
const TARGET = -38;
mkdirSync(out, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('console', m => { if (m.type() === 'error') console.log('page:', m.text()); });
  await page.goto(base + 'tools/levels.html');
  const all = await page.evaluate(p => import(p).then(m => m.STUDIO_SONGS.map(s => s.id)), new URL(base).pathname + 'src/studio/songs/index.ts');
  for (const id of ids.length ? ids : all) {
    if (stemsOnly) { console.log(id, await page.evaluate(([p, id]) => import(p).then(m => m.stems(id)), [new URL(base).pathname + 'src/studio/render.ts', id])); continue; }
    const r = await page.evaluate(([p, id, loops, tempo]) => import(p).then(m => m.render(id, loops, undefined, undefined, tempo)), [new URL(base).pathname + 'src/studio/render.ts', id, Math.max(loops, 2), tempo]);
    const level = await page.evaluate(([p, id]) => import(p).then(m => [...m.STUDIO_SONGS, ...m.FX_SONGS].find(s => s.id === id).level), [new URL(base).pathname + 'src/studio/songs/index.ts', id]);
    const want = level * 10 ** ((TARGET - r.rmsADb) / 20);
    console.log(`${id}: ${r.seconds.toFixed(1)} s, ${r.rmsADb.toFixed(1)} dB A (level ${level}; for ${TARGET}: ${want.toPrecision(3)}), peak ${r.peakDb.toFixed(1)} dB, clipped ${r.clipped}, most ${r.most}, dropped ${r.dropped}, render ${(r.ms / 1000).toFixed(1)} s`);
    // A listening copy: one time round plus the tail, normalized to -1 dB peak.
    const pcm = Buffer.from(r.pcm, 'base64'), s16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const frames = s16.length / 2, keep = Math.min(frames, Math.round((r.seconds * loops + 2) * 44100));
    let pk = 1; for (let i = 0; i < keep * 2; i++) pk = Math.max(pk, Math.abs(s16[i]));
    const g = (32767 * 0.89) / pk, outPcm = new Int16Array(keep * 2);
    for (let i = 0; i < keep * 2; i++) outPcm[i] = Math.round(s16[i] * g);
    const hdr = Buffer.alloc(44), dataLen = outPcm.length * 2;
    hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + dataLen, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22);
    hdr.writeUInt32LE(44100, 24); hdr.writeUInt32LE(44100 * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(dataLen, 40);
    const wav = join(out, id + '.wav');
    writeFileSync(wav, Buffer.concat([hdr, Buffer.from(outPcm.buffer)]));
    if (mp3) try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '192k', join(out, id + '.mp3')]); } catch (e) { console.log('ffmpeg failed: ' + e.message); }
  }
} finally { await browser.close(); await server.close(); }
