/** The studio songs, in the order Settings lists them, and the playlists that match each land. */
import type { StudioSong } from '../engine';
import { BOSSA } from './bossa';
import { SYNTHPOP } from './synthpop';
import { LOFI } from './lofi';
import { GFUNK } from './gfunk';
import { FUNK } from './funk';
import { YACHT } from './yacht';
import { PSYCH } from './psych';
import { GRUNGE } from './grunge';
import { MOUNTAIN_KING, RACE_MOUNTAIN_KING } from './mountainking';
import { DESERT } from './desert';
import { SOUTHERN } from './southern';
import { REGGAE } from './reggae';
import { SURF } from './surf';
import { SKA } from './ska';
import { DANCE } from './dance';
import { SNOW } from './snow';
import { SNOWDAY } from './snowday';
import { STARFIELD } from './starfield';
import { RACE_SONGS } from './race';
import { CAROUSEL } from './carousel';
import { JUPITER } from './jupiter';
import { DRIFT } from './drift';
import { GYMNOPEDIE } from './gymnopedie';
import { WINTER } from './winter';
import { CLAIR } from './clair';
import { SNOWFALL } from './snowfall';
import { LUNAR } from './lunar';
import { MIRAGE } from './mirage';
import { ENTERTAINER } from './entertainer';
import { REDSPOT } from './redspot';
import { IO } from './io';
import { LAGOON } from './lagoon';
import { FIREFLIES } from './fireflies';
import { CAMPFIRE } from './campfire';
import { GUMDROPS } from './gumdrops';
import { SLACKKEY } from './slackkey';
import { RACE_TURCA } from './raceturca';
import { RACE_CHASE } from './racechase';
import { RACE_LIQUID, SLIPSTREAM } from './raceliquid';
import { RACE_IDEAS } from './raceideas';
import { jackSong } from './jack';
export { CAROUSEL, jackSong };

/** Short pieces for the machines (rendered by the dev tools, never in a playlist). */
export const FX_SONGS: StudioSong[] = [jackSong()];

export const STUDIO_SONGS: StudioSong[] = [
  PSYCH, STARFIELD, DESERT, SOUTHERN, REGGAE, SURF, YACHT, BOSSA, SKA, DANCE, SYNTHPOP, SNOW, SNOWDAY,
  LOFI, FUNK, GFUNK, GRUNGE, MOUNTAIN_KING, RACE_MOUNTAIN_KING, ...RACE_SONGS, CAROUSEL, JUPITER, DRIFT, GYMNOPEDIE, WINTER, CLAIR, SNOWFALL, LUNAR, MIRAGE, ENTERTAINER, REDSPOT, IO, LAGOON, FIREFLIES, CAMPFIRE, GUMDROPS, SLACKKEY, RACE_TURCA, RACE_CHASE, RACE_LIQUID, SLIPSTREAM, ...RACE_IDEAS,
];

/** The music choice that plays the land's playlist. */
export const LAND_SONG = 'land';

/**
 * The songs each scenery plays while you build, best first. The music follows rules, not a choice: the scenery's
 * own songs, and on the Island terrain the island songs first, whatever the scenery.
 */
export const PLAYLISTS: Record<string, string[]> = {
  meadow: ['lofi', 'gymnopedie', 'grunge', 'fireflies', 'gfunk', 'funk'],
  desert: ['desert', 'mirage', 'southern', 'campfire'],
  snow: ['snow', 'winter', 'snowday', 'snowfall'],
  moon: ['psych', 'clair', 'starfield', 'lunar'],
  jupiter: ['jupiter', 'redspot', 'drift', 'io', 'slipstream'],
  candy: ['dance', 'entertainer', 'ska', 'gumdrops', 'synthpop'],
};
export const ISLAND_SONGS = ['bossa', 'lagoon', 'yacht', 'reggae', 'slackkey', 'surf'];
/** The race themes in each scenery's style; the Island terrain gets the island versions. Races take them in turn:
 *  the original Marble Run theme, Mozart's Rondo alla Turca, Comet Chase, then Grieg's Mountain King (one
 *  orchestral version for every scenery). */
const RACE_STYLES = ['meadow', 'desert', 'snow', 'moon', 'jupiter', 'candy', 'island'];
export const RACE_THEMES: Record<string, string[]> = Object.fromEntries(RACE_STYLES.map(k => [k, [`race-${k}`, `turca-${k}`, `chase-${k}`, 'race-mountainking']]));

/** The building playlist for a scenery skin on a terrain (map id). */
export function landPlaylist(skin: string, map: string): string[] {
  const core = PLAYLISTS[skin] ?? PLAYLISTS.meadow;
  return map === 'island' ? [...ISLAND_SONGS, ...core] : core;
}
/** The race themes for a scenery skin on a terrain, in the order races play them. */
export function raceThemes(skin: string, map: string): string[] {
  return map === 'island' ? RACE_THEMES.island : RACE_THEMES[skin] ?? RACE_THEMES.meadow;
}
