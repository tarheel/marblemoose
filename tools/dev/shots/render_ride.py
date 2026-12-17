# Renders a typical coaster ride's sounds offline with the game's own voices: runs the real sim (no drawing) in headless
# Chrome for one race of ten through a coaster line, records what CoasterSounds asks for (with sim times), replays it into
# an OfflineAudioContext through Sound (at the game's defaults: out 0.6, effects volume 1), writes /tmp/coaster_ride.wav
# and measures levels, beside a few of the game's other effects rendered the same way.
import sys, json, base64, wave, numpy as np
from playwright.sync_api import sync_playwright
SR = 44100
IDS = json.loads(sys.argv[1]) if len(sys.argv) > 1 else ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-track', 'cst-r', 'cst-end', 'straight', 'finish']
JS = """async ([ids, sr]) => {
  const RAPIER = (await import('/marblemoose/node_modules/.vite/deps/@dimforge_rapier3d-compat.js')).default;
  await RAPIER.init();
  const { Run } = await import('/marblemoose/src/core/run.ts'), { Sim, STEP } = await import('/marblemoose/src/core/sim.ts');
  const M = await import('/marblemoose/src/core/machines.ts'), C = await import('/marblemoose/src/core/constants.ts');
  const { CoasterSounds } = await import('/marblemoose/src/coasterRide.ts'), audio = await import('/marblemoose/src/audio.ts');
  const run = new Run(ids), sim = new Sim(RAPIER); sim.setGravity(C.WORLDS.jupiter.g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const gate = sim.machines.find(m => m instanceof M.Gate), co = sim.machines.find(m => m instanceof M.Coaster);
  gate.race(sim, 10);
  const rec = [], ears = new CoasterSounds(), scale = Math.sqrt(sim.g / C.G0);
  const voice = {}; for (const k of ['chain', 'scream', 'hiss', 'ratchet', 'clunk', 'puff', 'bell']) voice[k] = (...a) => rec.push([sim.clock, k, a]);
  voice.roar = () => {};
  let phases = [], last = '', rode = false, end = 0;
  for (let i = 0; i < 120 * 90; i++) {
    sim.step();
    if (i % 2) continue;                                             // 60 frames a second
    const level = ears.update(co, sim.clock, scale, voice);
    rec.push([sim.clock, 'roar', [level]]);
    if (co.phase !== last) { phases.push([+sim.clock.toFixed(2), co.phase, co.riders]); last = co.phase; }
    if (co.phase === 'out') rode = true;
    if (rode && co.phase === 'wait' && !end) end = sim.clock + 1.5;
    if (end && sim.clock > end) break;
  }
  const first = rec.find(r => r[1] !== 'roar' || r[2][0] > 0), t0 = Math.max(0, (first ? first[0] : 0) - 0.5), dur = sim.clock - t0 + 1.5;
  const ctx = new OfflineAudioContext(1, Math.ceil(sr * dur), sr), s = new audio.Sound(); s.attach(ctx);
  const counts = {};
  for (const [t, k, a] of rec) { if (t < t0) continue; s.at = t - t0; s[k](...a); if (k !== 'roar') counts[k] = (counts[k] || 0) + 1; }
  const buf = await ctx.startRendering(), d = buf.getChannelData(0);
  const enc = f => { const b = new Uint8Array(f.buffer); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(x); };
  const events = rec.filter(r => r[1] !== 'roar' && r[0] >= t0).map(r => [+(r[0] - t0).toFixed(3), r[1]]);
  return { t0, dur, phases, counts, events, home: sim.home, data: enc(d) };
}"""
SFX = """async ([what, sr]) => {
  const audio = await import('/marblemoose/src/audio.ts');
  const ctx = new OfflineAudioContext(1, sr * 2.5, sr), s = new audio.Sound(); s.attach(ctx); s.at = 0.05;
  const go = { ding: () => s.ding(), clack: () => s.clack(0.6), drum: () => s.drum(0, 1), snare: () => s.drum(1, 1), bumper: () => s.bumper(0), fanfare: () => s.fanfare(), release: () => s.release(), whistle: () => s.whistle(0),
    chain: () => s.chain(), scream0: () => s.scream(0, 0, 1), scream1: () => s.scream(1, 0, 1), scream2: () => s.scream(2, 0, 1), scream3: () => s.scream(3, 0, 1), hiss: () => s.hiss(1), clunk: () => s.clunk(), ratchet: () => s.ratchet(), puff: () => s.puff(), bell: () => s.bell(), roarFull: () => s.roar(1) };
  go[what]();
  const buf = await ctx.startRendering(), d = buf.getChannelData(0);
  const enc = f => { const b = new Uint8Array(f.buffer); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(x); };
  return enc(d);
}"""
def aw(x):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); f2 = f ** 2
    ra = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2) + 1e-30)
    return np.fft.irfft(X * ra * 10 ** (2.0 / 20), len(x))
db = lambda v: round(20 * np.log10(max(v, 1e-9)), 1)
dec = lambda b: np.frombuffer(base64.b64decode(b), dtype='<f4').astype(np.float64)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:5199/marblemoose/', wait_until='load'); pg.wait_for_timeout(1500)
    r = pg.evaluate(JS, [IDS, SR]); x = dec(r['data'])
    print('phases', r['phases']); print('counts', r['counts'], 'home', r['home'], 'length s', round(len(x) / SR, 1))
    win = int(0.05 * SR); env = np.sqrt(np.convolve(x ** 2, np.ones(win) / win, 'same'))
    print('ride: peak', db(np.abs(x).max()), 'dB, clipped samples', int((np.abs(x) >= 0.999).sum()), ', rms', db(np.sqrt((x ** 2).mean())), ', rmsA', db(np.sqrt((aw(x) ** 2).mean())), ', loudest 50ms', db(env.max()))
    # Loudness around each kind of event: the loudest 50 ms window within 0.6 s after it.
    by = {}
    for t, k in r['events']:
        i = int(t * SR); by.setdefault(k, []).append(env[i:i + int(0.6 * SR)].max() if i < len(env) else 0)
    print('loudest 50 ms after each kind:', {k: db(max(v)) for k, v in by.items()})
    sec = np.sqrt((x[: len(x) // SR * SR].reshape(-1, SR) ** 2).mean(axis=1))
    print('rms per second:', [db(v) for v in sec])
    with wave.open('/tmp/coaster_ride.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    print('\neffects, one each (peak dB, loudest 50 ms dB, rmsA over 0.5 s dB):')
    for k in ['ding', 'clack', 'drum', 'snare', 'bumper', 'release', 'fanfare', 'whistle', 'chain', 'scream0', 'scream1', 'scream2', 'scream3', 'hiss', 'clunk', 'ratchet', 'puff', 'bell', 'roarFull']:
        y = dec(pg.evaluate(SFX, [k, SR])); e = np.sqrt(np.convolve(y ** 2, np.ones(win) / win, 'same'))
        a = y[int(0.05 * SR): int(0.55 * SR)] if k != 'roarFull' else y[int(1.5 * SR): int(2.0 * SR)]
        print(f'  {k:9s} {db(np.abs(y).max()):7} {db(e.max()):7} {db(np.sqrt((aw(a) ** 2).mean())):7}')
    print('console errors:', errs); b.close()
