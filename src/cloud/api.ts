/** Talking to the server, and what this device remembers about the family that linked it. */
import { API_URL } from './config';

export interface Player { id: string; username: string; canPublish: boolean }
interface Store { token: string | null; playerId: string | null; players: Player[]; email: string | null; deletes: string[] }

const KEY = 'marblemoose.cloud';

export function readStore(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') return { token: null, playerId: null, players: [], email: null, deletes: [], ...raw };
  } catch { /* storage may be blocked; then nothing is remembered */ }
  return { token: null, playerId: null, players: [], email: null, deletes: [] };
}
export function writeStore(patch: Partial<Store>) {
  const s = { ...readStore(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* same */ }
  return s;
}
export const signedIn = () => !!readStore().token;
export function player(): Player | null {
  const s = readStore();
  return s.players.find(p => p.id === s.playerId) ?? null;
}

/**
 * One GraphQL call. Resolves to the data, or null if the network or the server failed: every cloud
 * feature treats null as "not now" and carries on.
 */
export async function gql<T = Record<string, any>>(query: string, variables: Record<string, unknown> = {}): Promise<T | null> {
  if (!API_URL) return null;
  const { token } = readStore();
  try {
    const r = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ query, variables }),
    });
    if (!r.ok) return null;
    const body = await r.json();
    if (body.errors) { console.warn('server said', body.errors); return null; }
    return body.data as T;
  } catch {
    return null;
  }
}

const ME = `{ me { email profiles { id username canPublish } } }`;

/** Refresh the family's players from the server. Forgets the link if the server no longer knows this device. */
export async function refreshMe(): Promise<boolean> {
  if (!signedIn()) return false;
  const d = await gql<{ me: { email: string; profiles: Player[] } | null }>(ME);
  if (!d) return true;                          // offline: keep what we have
  if (!d.me) { forget(); return false; }        // removed by a grown-up, or expired
  const s = readStore();
  const keep = d.me.profiles.some(p => p.id === s.playerId) ? s.playerId : (d.me.profiles[0]?.id ?? null);
  writeStore({ email: d.me.email, players: d.me.profiles, playerId: keep });
  return true;
}

export function forget() { writeStore({ token: null, playerId: null, players: [], email: null }); }

export interface WordLists { usernameAdjectives: string[]; usernameAnimals: string[]; buildName1: string[]; buildName2: string[]; buildName3: string[] }
let words: Promise<WordLists | null> | null = null;
export function wordLists(): Promise<WordLists | null> {
  words ??= gql<{ wordLists: WordLists }>(`{ wordLists { usernameAdjectives usernameAnimals buildName1 buildName2 buildName3 } }`)
    .then(d => d?.wordLists ?? null)
    .then(w => { if (!w) words = null; return w; });
  return words;
}
