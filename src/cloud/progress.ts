/**
 * The player's progress in their account (owner, 2026-12-21: "Yes, build it now"): challenge stars, prizes won and the
 * marble lineup follow the chosen player to another iPad. This device sends what it has; the server answers with both
 * sides merged (server/gallery/progress.py: best stars, every prize, the newer lineup), which is written back here.
 * Offline or signed out, everything carries on from this device alone.
 */
import { gql, player } from './api';

const STARS = 'marblemoose.challenge', UNLOCKS = 'marblemoose.unlocks', LINEUP = 'marblemoose.lineup', LINEUP_AT = 'marblemoose.lineupAt';

type Spec = { design: string; color: string; material: string };
export interface Progress { stars: Record<string, number>; unlocks: string[]; lineup?: Spec[]; lineupAt: number }

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const quietly = (f: () => void) => { try { f(); } catch { /* storage full or blocked: not kept */ } };

/** What this device has. */
export function local(): Progress {
  const ch = read(STARS) as { stars?: Record<string, number> } | null, u = read(UNLOCKS), l = read(LINEUP);
  const stars = Object.fromEntries(Object.entries(ch?.stars ?? {}).filter(([, v]) => Number.isInteger(v) && v >= 1 && v <= 3));
  const out: Progress = { stars, unlocks: Array.isArray(u) ? u.filter(x => typeof x === 'string') : [], lineupAt: Number(read(LINEUP_AT)) || 0 };
  if (Array.isArray(l)) out.lineup = l.slice(0, 10).map(s => ({ design: String(s?.design), color: String(s?.color), material: String(s?.material) }));
  return out;
}

/** Writes the merge back here. Returns what it changed: the stars or prizes, the lineup. */
export function apply(m: Progress): { stars: boolean; lineup: boolean } {
  const here = local();
  const ch = (read(STARS) as { stars?: Record<string, number>; runs?: unknown } | null) ?? {};
  const stars = { ...here.stars };
  let more = false;
  for (const [k, v] of Object.entries(m.stars ?? {})) if (v > (stars[k] ?? 0)) { stars[k] = v; more = true; }
  if (more) quietly(() => localStorage.setItem(STARS, JSON.stringify({ ...ch, stars, runs: ch.runs ?? {} })));
  const unlocks = new Set(here.unlocks);
  for (const u of m.unlocks ?? []) if (!unlocks.has(u)) { unlocks.add(u); more = true; }
  if (unlocks.size > here.unlocks.length) quietly(() => localStorage.setItem(UNLOCKS, JSON.stringify([...unlocks])));
  const newer = !!m.lineup && m.lineupAt > here.lineupAt;
  if (newer) quietly(() => { localStorage.setItem(LINEUP, JSON.stringify(m.lineup)); localStorage.setItem(LINEUP_AT, String(m.lineupAt)); });
  return { stars: more, lineup: newer };
}

const SAVE = `mutation($p: ID!, $g: JSON!) { saveProgress(profileId: $p, progress: $g) { error progress } }`;

/**
 * Keeps the account copy up to date: soon after anything changes here, when the player is chosen or changed, and when
 * the device comes back online. `changed` is called after something arrived from another device.
 */
export function startProgressSync(changed: (what: { stars: boolean; lineup: boolean }) => void) {
  let timer = 0, busy = false, again = false;
  async function sync() {
    const me = player(); if (!me) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const d = await gql<{ saveProgress: { error: string | null; progress: Progress | null } }>(SAVE, { p: me.id, g: local() });
      const m = d?.saveProgress.progress;
      if (m && player()?.id === me.id) { const what = apply(m); if (what.stars || what.lineup) changed(what); }
    } finally { busy = false; }
    if (again) { again = false; void sync(); }
  }
  const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => void sync(), 2000); };
  window.addEventListener('marblemoose:progress', soon);
  window.addEventListener('online', soon);
  return { now: () => void sync() };
}
