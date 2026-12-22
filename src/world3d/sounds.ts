/** The world disasters' own sounds: the recordings the other disasters use where one fits, and the UFO's made-up ones. */
import type { Sound } from '../audio';
import { UFO } from '../core/world/ufo';
import type { WorldEvent } from '../core/world/list';

/** A wavering electronic note, like a theremin: from one pitch to another over `secs`. */
function theremin(sound: Sound, from: number, to: number, secs: number, vol: number, wobble = 6, depth = 0.03, end = 0.3) {
  const f = sound.fx();
  if (!f) return;
  const t = f.ctx.currentTime, o = f.ctx.createOscillator(), o2 = f.ctx.createOscillator(), lfo = f.ctx.createOscillator(), dep = f.ctx.createGain(), g = f.ctx.createGain(), low = f.ctx.createGain();
  o.type = 'sine'; o2.type = 'triangle'; lfo.frequency.value = wobble; dep.gain.value = (from + to) / 2 * depth; low.gain.value = 0.35;
  for (const [x, k] of [[o, 1], [o2, 0.5]] as const) { x.frequency.setValueAtTime(from * k, t); x.frequency.exponentialRampToValueAtTime(to * k, t + secs); lfo.connect(dep).connect(x.frequency); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.5, secs / 3)); g.gain.setValueAtTime(vol, t + Math.max(secs / 3, secs - end)); g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  o.connect(g); o2.connect(low).connect(g); g.connect(f.out);
  for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + secs + 0.05); }
}

/** Wind for `secs`, swelling over `up` and dying over `down`. */
function wind(sound: Sound, secs: number, up: number, down: number, vol: number, rate = 1) {
  sound.fx()?.rec('wind', { loop: true, exact: true, dur: secs, fadeIn: up, fadeOut: down, vol, rate });
}

export function worldSound(sound: Sound, e: WorldEvent) {
  switch (e.what) {
    case 'arrive': theremin(sound, 1250, 420, e.secs, 0.12, 7, 0.06); break;
    case 'beam': theremin(sound, 300, 330, e.secs, 0.07, 9, 0.05); theremin(sound, 603, 655, e.secs, 0.03, 5.3, 0.03); break;
    case 'caught': sound.pop(); break;
    case 'dump': theremin(sound, 520, 130, 0.7, 0.13, 14, 0.08, 0.2); break;
    case 'depart': theremin(sound, 330, 2100, (UFO.gone - UFO.leave) * 0.7, 0.13, 10, 0.05, 0.8); break;
    case 'slab': sound.boom(); sound.crumble(); sound.rumble(e.secs + 0.8, 1.2, 2.4); wind(sound, e.secs + 1.2, 2, 1.6, 0.7, 0.8); break;
    case 'settle': break;
    case 'dust': wind(sound, e.secs, 4.5, 4, 1.1, 0.9); sound.rumble(5, 2.5, 0.8); break;
    case 'gust': wind(sound, 1.8, 0.3, 1.2, 0.9, 1.35); break;
    case 'spin': wind(sound, e.secs, 2.5, 2.5, 1, 0.75); sound.rumble(e.secs, 2, 0.8); break;
    case 'ring': sound.rumble(e.secs + 0.4, 0.6, 1.4); sound.crumble(); break;
    case 'sink': sound.boom(); sound.crumble(); sound.rumble(1.6, 0.05, 2.2); break;
  }
}
