# Renders each ambient tune with the game's own voices (OfflineAudioContext in headless Chrome, via the vite dev server),
# writes /tmp/music_<id>.wav (one loop, taken from the second time round so the loop joins seamlessly), and measures levels.
import sys, json, base64, wave, numpy as np
from playwright.sync_api import sync_playwright
SR = 44100
JS = """async ([id, sr]) => {
  const music = await import('/marblemoose/src/music.ts'), audio = await import('/marblemoose/src/audio.ts');
  const enc = f => { const b = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  if (id.startsWith('sfx:')) {
    const ctx = new OfflineAudioContext(1, sr * 2, sr), s = new audio.Sound(); s.attach(ctx);
    const what = id.slice(4); ({ ding: () => s.ding(), clack: () => s.clack(0.6), drum: () => s.drum(0, 1), snare: () => s.drum(1, 1), bumper: () => s.bumper(0), beep: () => s.beep(true), fanfare: () => s.fanfare(), plop: () => s.plop(), roll: () => s.roll(0.5), boing: () => s.boing(0, 1) })[what]();
    const buf = await ctx.startRendering(); return { data: enc(buf.getChannelData(0)) };
  }
  const song = [...music.SONGS, music.WALTZ].find(x => x.id === id), loop = music.songSeconds(song);
  const ctx = new OfflineAudioContext(1, Math.ceil(sr * (loop * 2 + 0.1)), sr);
  // The game's defaults: everything at 0.6 (Sound.out), music at 0.5 (the default music volume).
  const bus = ctx.createGain(); bus.gain.value = 0.6 * 0.5; bus.connect(ctx.destination);
  const use = audio.renderSong(ctx, bus, song, 0, 2);
  const buf = await ctx.startRendering(), d = buf.getChannelData(0);
  const n = Math.round(loop * sr); return { loop, ...use, data: enc(d.slice(n, 2 * n)) };
}"""
def wav(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
def aw(x):
    # A-weighting applied in the frequency domain: a rough stand-in for how loud it sounds.
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); f2 = f ** 2
    ra = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2) + 1e-30)
    return np.fft.irfft(X * ra * 10 ** (2.0 / 20), len(x))
db = lambda v: 20 * np.log10(max(v, 1e-9))
ids = sys.argv[1:] or ['meadow', 'bounce', 'starlight', 'parade']
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:5199/marblemoose/', wait_until='load'); pg.wait_for_timeout(1500)
    for id in ids:
        r = pg.evaluate(JS, [id, SR]); x = np.frombuffer(base64.b64decode(r['data']), dtype='<f4').astype(np.float64)
        peak = np.abs(x).max(); rms = np.sqrt((x ** 2).mean())
        if id.startswith('sfx:'):
            act = x[: int(0.4 * SR)]; out[id] = dict(peak_db=round(db(peak), 1), rms400ms_db=round(db(np.sqrt((act ** 2).mean())), 1), rmsA400ms_db=round(db(np.sqrt((aw(act) ** 2).mean())), 1)); print(id, {k: float(v) for k, v in out[id].items()}); continue
        win = int(0.05 * SR); env = np.sqrt(np.convolve(x ** 2, np.ones(win) / win, 'same'))
        quiet = env < 10 ** (-60 / 20); longest = run = 0
        for q in quiet[::win // 5]:
            run = run + 1 if q else 0; longest = max(longest, run)
        sec = np.sqrt((x[: len(x) // SR * SR].reshape(-1, SR) ** 2).mean(axis=1))
        out[id] = dict(loop_s=round(r['loop'], 2), peak_db=round(db(peak), 1), rms_db=round(db(rms), 1), rmsA_db=round(db(np.sqrt((aw(x) ** 2).mean())), 1), crest_db=round(db(peak) - db(rms), 1),
                       clipped=int((np.abs(x) >= 0.999).sum()), longest_silence_s=round(longest * (win // 5) / SR, 2),
                       loudest_1s_db=round(db(sec.max()), 1), dropped=r['dropped'], most_osc=r['most'], quietest_1s_db=round(db(sec.min()), 1))
        print(id, {k: float(v) for k, v in out[id].items()}); wav(f'/tmp/music_{id}.wav', x * 10 ** (12 / 20))   # +12 dB for listening, the same for every tune
    print('console errors:', errs); b.close()
json.dump(out, open('/tmp/music_levels.json', 'w'), indent=1)
