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
import { MOUNTAIN_KING } from './mountainking';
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

export const STUDIO_SONGS: StudioSong[] = [
  PSYCH, STARFIELD, DESERT, SOUTHERN, REGGAE, SURF, YACHT, BOSSA, SKA, DANCE, SYNTHPOP, SNOW, SNOWDAY,
  LOFI, FUNK, GFUNK, GRUNGE, MOUNTAIN_KING, ...RACE_SONGS,
];

/** The music choice that plays the land's playlist. */
export const LAND_SONG = 'land';

/** Songs that suit each land, played in turn. Keys are scenery skins, and 'island' for the Island map in the meadow look. */
export const PLAYLISTS: Record<string, string[]> = {
  moon: ['psych', 'starfield'],
  desert: ['desert', 'southern'],
  island: ['reggae', 'surf', 'yacht', 'bossa'],
  candy: ['ska', 'dance', 'synthpop'],
  snow: ['snow', 'snowday'],
  meadow: ['lofi', 'funk', 'gfunk', 'grunge', 'bossa', 'mountainking', 'yacht'],
};

/** The playlist for a scenery skin on a map: the skin decides, except the plain meadow look on the Island map, which gets the island songs. */
export function landPlaylist(skin: string, map: string): string[] {
  if (skin === 'meadow' && map === 'island') return PLAYLISTS.island;
  return PLAYLISTS[skin] ?? PLAYLISTS.meadow;
}
