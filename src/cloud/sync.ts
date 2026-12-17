/**
 * Cloud saves. Local slots stay the default and work offline. A slot saved while a player is chosen
 * also goes up to the server; anything not up yet goes at the next chance. Slots are never edited
 * (only added and removed), and neither are cloud builds, so merging is a union by the device-made id.
 */
import { listSlots, patchSlot, Slot, SavedRun } from '../save';
import { gql, player, readStore, writeStore } from './api';
import { GAME_VERSION, SAVE_FORMAT } from './config';

export interface CloudBuild { id: string; clientId: string; data: SavedRun; name: string | null; published: boolean; createdAt: string; pieceCount: number }

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
}));

const SAVE = `mutation($p: ID!, $c: ID!, $d: JSON!, $f: Int!, $v: String!) {
  saveBuild(profileId: $p, clientId: $c, data: $d, format: $f, gameVersion: $v) { error build { id name published } }
}`;

/** Mark a slot just saved as belonging to the chosen player, and try to upload it. */
export async function claim(slot: Slot) {
  const me = player();
  if (!me) return;
  patchSlot(slot.savedAt, { cid: uuid(), pid: me.id });
  await pushPending();
  await pushPending();                              // in case a push already under way had passed this slot
}

let pushing: Promise<void> | null = null;
/** Upload every slot that belongs to a player of this family and is not up yet, and send queued deletes. */
export function pushPending(): Promise<void> {
  if (pushing) return pushing;
  pushing = (async () => {
    await Promise.resolve();                        // so the finally below always runs after `pushing` is set
    try {
      const store = readStore();
      if (!store.token) return;
      const mine = new Set(store.players.map(p => p.id));
      for (const s of listSlots()) {
        if (s.bid || !s.cid || !s.pid || !mine.has(s.pid)) continue;
        const data: SavedRun = { ids: s.ids, colors: s.ids.map((_, i) => s.colors?.[i] ?? null), world: s.world, count: s.count };
        const d = await gql<{ saveBuild: { error: string | null; build: { id: string } | null } }>(SAVE, { p: s.pid, c: s.cid, d: data, f: SAVE_FORMAT, v: GAME_VERSION });
        if (!d) return;                             // offline: try again later
        if (d.saveBuild.build) patchSlot(s.savedAt, { bid: d.saveBuild.build.id });
        else console.warn('cloud save refused', d.saveBuild.error);
      }
      const left: string[] = [];
      for (const id of readStore().deletes) {
        const d = await gql<{ deleteBuild: { error: string | null } }>(`mutation($b: ID!) { deleteBuild(buildId: $b) { error } }`, { b: id });
        if (!d) left.push(id);                      // keep it queued; NOT_FOUND means it is already gone
      }
      writeStore({ deletes: left });
    } finally {
      pushing = null;
    }
  })();
  return pushing;
}

/** A local slot was deleted: delete its cloud copy too, now or when next online. */
export function forgetSlot(slot: Slot) {
  if (!slot.bid) return;
  writeStore({ deletes: [...readStore().deletes, slot.bid] });
  void pushPending();
}

/** The chosen player's cloud builds that are not on this device. */
export async function cloudOnly(): Promise<CloudBuild[]> {
  const me = player();
  if (!me) return [];
  const d = await gql<{ myBuilds: { items: CloudBuild[] } }>(
    `query($p: ID!) { myBuilds(profileId: $p, first: 100) { items { id clientId data name published createdAt pieceCount } } }`, { p: me.id });
  if (!d) return [];
  const here = new Set(listSlots().flatMap(s => [s.bid, s.cid]).filter(Boolean));
  const deleting = new Set(readStore().deletes);
  return d.myBuilds.items.filter(b => !here.has(b.id) && !here.has(b.clientId) && !deleting.has(b.id));
}

export async function deleteCloud(id: string): Promise<boolean> {
  const d = await gql<{ deleteBuild: { error: string | null } }>(`mutation($b: ID!) { deleteBuild(buildId: $b) { error } }`, { b: id });
  return !!d && (!d.deleteBuild.error || d.deleteBuild.error === 'NOT_FOUND');
}
