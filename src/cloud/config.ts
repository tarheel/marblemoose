/**
 * Where the server is. With no API address, none of the cloud features show and the game is exactly
 * as it was. Set VITE_API_URL / VITE_GOOGLE_CLIENT_ID for local work (see server/README.md); the
 * deployed game uses the constants below once the server is up.
 */
const DEPLOYED_API = 'https://marblemoose-server-954750555953.us-central1.run.app/graphql';
const DEPLOYED_GOOGLE_CLIENT_ID = '954750555953-58bq9heigdqjibsv08gsr4dhgat5mfad.apps.googleusercontent.com';

export const API_URL: string = import.meta.env.VITE_API_URL || DEPLOYED_API;
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEPLOYED_GOOGLE_CLIENT_ID;

declare const __GAME_VERSION__: string;
/** Date and commit of this build of the game, stamped in by vite.config.ts. Stored with each cloud build. */
export const GAME_VERSION: string = typeof __GAME_VERSION__ === 'string' ? __GAME_VERSION__ : 'dev';
/** The save format number (src/save.ts stores `v: 2`). */
export const SAVE_FORMAT = 2;

/**
 * The online side (players, sign-in, cloud saves, sharing, the gallery) is switched off for now (owner,
 * 2026-12-24) and shows only with `?online` in the page address (or `?grownups` / `?debug`). A link to one
 * shared run (`?build=<id>`) still opens it. Without these, the game and its saves on the device are unchanged.
 */
export function onlineOn(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  return ['online', 'grownups', 'debug', 'build'].some(k => q.has(k));
}
