import { SONGS, DEFAULT_SONG } from './music';
import { STUDIO_SONGS } from './studio/songs';
import { DEFAULT_SKIN, isSkinId, type SkinId } from './core/scenery';

/**
 * The player's settings, kept on the device under their own key, apart from the saved runs.
 * `v` lets a later version read old settings. Anything missing or broken falls back to the default.
 */
export interface Settings {
  v: 1;
  /** Sound on or off altogether. */
  sound: boolean;
  /** The ambient tune's id (see SONGS in music.ts, STUDIO_SONGS in studio/songs), or 'off'. */
  music: string;
  /** Loudness of the music and of the sound effects, 0..1. */
  musicVol: number;
  sfxVol: number;
  /** The scenery skin (see core/scenery.ts): a look for the world, kept on the device, not with the run. */
  skin: SkinId;
}

export const SETTINGS_KEY = 'marblemoose.settings';
/** Before there were settings, the sound switch was kept on its own under this key ('on' or 'off'). */
const OLD_SOUND_KEY = 'marblemoose.sound';

export const DEFAULT_SETTINGS: Settings = { v: 1, sound: true, music: DEFAULT_SONG, musicVol: 0.5, sfxVol: 1, skin: DEFAULT_SKIN };

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const unit = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : d);

export function loadSettings(store: Store | null = storage()): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  if (!store) return s;
  try {
    if (store.getItem(OLD_SOUND_KEY) === 'off') s.sound = false;
    const raw = JSON.parse(store.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      if (typeof raw.sound === 'boolean') s.sound = raw.sound;
      if (raw.music === 'off' || SONGS.some(t => t.id === raw.music) || STUDIO_SONGS.some(t => t.id === raw.music)) s.music = raw.music;
      s.musicVol = unit(raw.musicVol, s.musicVol); s.sfxVol = unit(raw.sfxVol, s.sfxVol);
      if (isSkinId(raw.skin)) s.skin = raw.skin;
    }
  } catch { /* storage may be blocked or hold junk; the defaults do */ }
  return s;
}

export function saveSettings(s: Settings, store: Store | null = storage()) {
  try { store?.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage is optional */ }
}
