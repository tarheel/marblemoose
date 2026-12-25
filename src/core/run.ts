import { PieceGeom, pieceGeom, pieceDef, PIECES, MeshData, Blob, FinishZone, MachineSpec, Vec } from './pieces';
import { PathData, Swept, sweep } from './sweep';
import { R, WALL, START_HEIGHT, GROUND_CLEAR, MAX_HEIGHT, COASTER_CEILING, PAINTS } from './constants';
import { Line, layTracks } from './rails';
import { CoasterTrack, FLAG_CHAIN, FLAG_LOOP, coasterTrack } from './coaster';
import { Terrain, FLAT, surface, dry } from './terrain';
import { bores } from './tunnels';

export interface Pose { x: number; y: number; z: number; yaw: number }
/** `from`..`to` are the piece's marble track samples; `railFrom` is where its railway samples start (see Run.lines). */
export interface Placement { geom: PieceGeom; at: Pose; from: number; to: number; railFrom: number }
export type Verdict = { ok: true } | { ok: false; why: 'ended' | 'low' | 'high' | 'blocked' | 'slow' | 'rails' | 'coaster' | 'short' | 'unknown' | 'hill' | 'wet' };

export const WHY: Record<string, string> = {
  ended: 'Finished! To keep building, remove the finish.',
  low: 'Too low. Add a lift.',
  high: 'Too high.',
  blocked: 'No room. Try a turn.',
  slow: 'Too slow. Add a chute first.',
  rails: 'Finish the railway with a station.',
  coaster: 'Finish the coaster with an end station.',
  short: 'Lay some rail first.',
  unknown: 'That piece is missing.',
  hill: 'A hill is in the way. Turn, or lift over it.',
  wet: 'The finish needs dry land.',
};
/** An edit in the middle of a run: the new run, or the first piece that no longer fits (its index in the edited run) and why. */
export type EditResult = { ok: true; run: Run } | { ok: false; why: Exclude<Verdict, { ok: true }>['why']; at: number; id: string };
/** What a piece would be, for a refusal that names a later piece: "The next loop would be too slow." */
export const WOULD: Record<string, string> = {
  ended: 'would come after the finish', low: 'would be too low', high: 'would be too high', blocked: 'would have no room',
  slow: 'would be too slow', rails: 'would be inside a railway', coaster: 'would be inside a coaster', short: 'would need a piece before it', unknown: 'would not fit',
  hill: 'would run into a hill', wet: 'would be in the water',
};

/** "Too slow" on a coaster line: the cure is different. */
export const WHY_COASTER_SLOW = 'Too slow. Add a drop or a lift hill first.';

/** A mechanism placed in the world: its spec in world coordinates, the piece it belongs to, and the way that piece faces. */
export type PlacedMachine = MachineSpec & { piece: number; yaw: number };

/** The run a first-time player sees: one of most things, already finished, so GO does something. */
export const DEMO_RUN = ['start', 'curve-l', 'chute', 'uturn-r', 'lift', 'spiral-l', 'straight', 'finish'];

/** Space a track sample takes up for the no-overlap rule. Two tracks need 1.5 between their centers. */
const TRACK_BLOB = 0.75;
/** Ground this much higher under a piece than where it starts counts as a hill in the way (see check). */
const HILL_RISE = 0.5;

function place(p: { x: number; y: number; z: number }, at: Pose) {
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  return { x: at.x + p.x * c - p.z * s, y: at.y + p.y, z: at.z + p.x * s + p.z * c };
}

/** An ordered chain of pieces. Each new piece snaps onto the end of the last one. */
export class Run {
  ids: string[] = [];
  /** The paint on each piece, or null for the automatic rainbow. Same order as `ids`. */
  colors: (number | null)[] = [];
  placements: Placement[] = [];
  private pts: number[] = [];
  private tube: number[] = [];
  private flow: number[] = [];
  private pieceIx: number[] = [];
  private brk: number[] = [];
  private roll: number[] = [];
  private qset: number[] = [];
  private blobs: (Blob & { piece: number })[] = [];
  /** The middle of every railway line, sampled, and the piece each sample belongs to. */
  private railPts: number[] = [];
  private railPiece: number[] = [];
  /** FLAG_CHAIN and FLAG_LOOP for each of those samples (coaster lines use them). */
  private railFlags: number[] = [];
  private sweptCache: Swept | null = null;
  startHeight: number;
  /** The ground the run is built on (see terrain.ts). The height rule measures from it. */
  readonly terrain: Terrain;

  constructor(ids: string[] = ['start'], startHeight = START_HEIGHT, colors: (number | null)[] = [], terrain: Terrain = FLAT) {
    this.startHeight = startHeight;
    this.terrain = terrain;
    for (let i = 0; i < ids.length; i++) if (!this.append(ids[i], colors[i] ?? null).ok) break;
    if (!this.ids.length) this.append('start');
  }

  get end(): Pose {
    const last = this.placements[this.placements.length - 1];
    if (!last) return { x: 0, y: this.startHeight, z: 0, yaw: 0 };
    const e = place(last.geom.exit, last.at);
    return { ...e, yaw: last.at.yaw + last.geom.exit.yaw };
  }
  get ended() { const last = this.placements[this.placements.length - 1]; return !!last && last.geom.def.role === 'finish'; }
  get finish(): FinishZone | null {
    const last = this.placements[this.placements.length - 1];
    if (!last || !last.geom.finish) return null;
    const f = last.geom.finish, c = place(f, last.at);
    return { x: c.x, y: c.y, z: c.z, r: f.r, rim: last.at.y + f.rim };
  }

  /** The kind of line started and not yet finished, if any: only that line's pieces may go on. */
  get onLine(): 'rail' | 'coaster' | null {
    for (let i = this.ids.length - 1; i >= 0; i--) {
      const def = pieceDef(this.ids[i]);
      if (def?.ends) return null;
      if (def?.role === 'station') return def.line ?? 'rail';
      if (def?.role !== 'rail') return null;
    }
    return null;
  }
  /** A line (a railway or the coaster) has been started and not yet finished. */
  get onRails(): boolean { return this.onLine !== null; }

  /** May this piece go on the end? Checks height, room, railways, and whether the run is already finished. */
  check(id: string): Verdict {
    const def = pieceDef(id);
    if (!def) return { ok: false, why: 'unknown' };
    if (def.role === 'start') return this.ids.length ? { ok: false, why: 'unknown' } : { ok: true };
    if (!this.ids.length) return { ok: false, why: 'unknown' };
    if (this.ended) return { ok: false, why: 'ended' };
    const line = this.onLine;
    if (line && (def.role !== 'rail' || (def.line ?? 'rail') !== line)) return { ok: false, why: line === 'rail' ? 'rails' : 'coaster' };
    if (!line && def.role === 'rail') return { ok: false, why: 'unknown' };
    if (def.ends && pieceDef(this.ids[this.ids.length - 1])?.role === 'station') return { ok: false, why: 'short' };
    const geom = pieceGeom(id), at = this.end;
    // Height: the piece's lowest point must clear the highest ground (or water) anywhere under it. On shaped ground, if
    // that ground is higher than the ground where the piece starts, it is a hill in the way rather than a run that has
    // come down low.
    // Lifts stand on the ground, so they may come right down to it: the lowest a run can end is a trough just clearing
    // the ground, and an air lift (or Twister) must still fit there, or the run is stuck too low for anything.
    // Lifts on shaped ground are measured point by point (liftGround): they rise over ground that is higher ahead.
    const lift = def.cat === 'lifts' && !!this.terrain.grid;
    const floor = lift ? this.liftGround(geom, at) : this.groundUnder(geom, at), clear = def.cat === 'lifts' ? 0 : GROUND_CLEAR;
    if (at.y + geom.lowest < clear + floor) { const why = floor > surface(this.terrain, at.x, at.z) + HILL_RISE ? 'hill' : 'low'; if (!bores(this, id, geom, at, why)) return { ok: false, why }; }   // plain track may go through the ground (tunnels.ts)
    if (lift && this.buried(geom, at)) return { ok: false, why: 'hill' };
    // Everything may stand over water on legs, except the finish: its tub needs dry land under it.
    if (geom.finish) { const f = place(geom.finish, at); if (!dry(this.terrain, f.x, f.z, geom.finish.r)) return { ok: false, why: 'wet' }; }
    let top = -Infinity;
    for (const s of geom.samples) top = Math.max(top, at.y + s.y);
    // The coaster keeps its old ceiling of 40 (its forecast and lift hills were tuned under it); everything else may go far higher.
    if (top > (def.line === 'coaster' ? COASTER_CEILING : MAX_HEIGHT)) return { ok: false, why: 'high' };
    // Speed: some pieces (loops) only work if marbles arrive fast enough.
    if (geom.minQ > 0) { const sw = this.swept; if (sw.q[sw.n - 1] < geom.minQ) return { ok: false, why: 'slow' }; }
    // On a coaster line: the train must get over every crest and loop top, with the speed the forecast gives it.
    if (line === 'coaster' && !this.coasterWith(id).ok) return { ok: false, why: 'slow' };
    // Room: compare against everything already built, except the stretch right behind the joint.
    // Railway takes up room through its blobs, not its samples. Two railway pieces in a row join up, so they may touch.
    const skipFrom = this.pts.length / 3 - 8, mine: Blob[] = [], railish = (r?: string) => r === 'rail' || r === 'station';
    const skipPiece = railish(def.role) && railish(this.placements[this.placements.length - 1].geom.def.role) ? this.placements.length - 1 : -1;
    geom.samples.forEach((s, i) => { if (!s.rail && i >= 8 && i % 2 === 0) mine.push({ ...place(s, at), r: TRACK_BLOB }); });
    for (const b of geom.blobs) mine.push({ ...place(b, at), r: b.r, thin: b.thin });
    for (const m of mine) {
      for (let i = 0; i < skipFrom; i += 2) {
        const dx = m.x - this.pts[3 * i], dy = m.y - this.pts[3 * i + 1], dz = m.z - this.pts[3 * i + 2], rr = m.r + TRACK_BLOB;
        if (dx * dx + dy * dy + dz * dz < rr * rr) return { ok: false, why: 'blocked' };
      }
      for (const b of this.blobs) {
        if (b.piece === skipPiece || m.thin || b.thin) continue;
        const dx = m.x - b.x, dy = m.y - b.y, dz = m.z - b.z, rr = m.r + b.r;
        if (dx * dx + dy * dy + dz * dz < rr * rr) return { ok: false, why: 'blocked' };
      }
    }
    return { ok: true };
  }

  /** The highest ground (or water) under a piece placed at `at`: under its track, rails and the room it takes up. 0 on Flat. */
  /**
   * The ground a lift's lowest part must clear: the ground where it starts (with the water), as on flat ground. A lift
   * stands on the ground and climbs, so ground further along does not count here; buried() checks that every point of
   * it clears the ground under that point. Measuring its lowest point against the highest ground anywhere under it
   * refused every lift near a gentle rise, which left runs on hilly ground with nothing that fitted (tools/chaos, 2026-12-18).
   */
  liftGround(_geom: PieceGeom, at: Pose): number {
    const t = this.terrain;
    return Math.max(t.water, t.highest(at.x, at.z, R + WALL));
  }
  /** Does any of the lift's track, or the middle of anything it builds, go into the ground (or water) under it? */
  buried(geom: PieceGeom, at: Pose): boolean {
    const t = this.terrain;
    for (const s of geom.samples) { const w = place(s, at); if (w.y < Math.max(t.water, t.highest(w.x, w.z, R + WALL))) return true; }
    for (const b of geom.blobs) { const w = place(b, at); if (w.y < Math.max(t.water, t.highest(w.x, w.z, 0))) return true; }
    return false;
  }

  groundUnder(geom: PieceGeom, at: Pose): number {
    const t = this.terrain;
    if (!t.grid) return surface(t, at.x, at.z);
    let top = t.water;                   // the water's top counts; where any ground under the piece is above it, that is higher anyway
    for (const s of geom.samples) { const w = place(s, at); top = Math.max(top, t.highest(w.x, w.z, R + WALL)); }
    for (const b of geom.blobs) { const w = place(b, at); top = Math.max(top, t.highest(w.x, w.z, b.r)); }
    return top;
  }

  /** The color piece `ix` is drawn in. */
  colorOf(ix: number): number { return this.colors[ix] ?? PAINTS[ix % PAINTS.length]; }
  paint(ix: number, color: number | null): boolean {
    if (ix < 0 || ix >= this.ids.length || this.colors[ix] === color) return false;
    this.colors[ix] = color;
    return true;
  }

  /** `force` skips the rules. It exists for tests that need to study a piece outside its limits. */
  append(id: string, color: number | null = null, force = false): Verdict {
    const v: Verdict = force ? { ok: true } : this.check(id);
    if (!v.ok) return v;
    const geom = pieceGeom(id), at = this.end, ix = this.placements.length, from = this.pts.length / 3, railFrom = this.railPiece.length;
    geom.samples.forEach((s, i) => {
      if (i === 0 && ix > 0) return;                  // shares its first sample with the piece before
      const w = place(s, at);
      if (s.rail) { this.railPts.push(w.x, w.y, w.z); this.railPiece.push(ix); this.railFlags.push((s.chain ? FLAG_CHAIN : 0) | (s.roll ? FLAG_LOOP : 0)); return; }
      this.pts.push(w.x, w.y, w.z); this.tube.push(s.tube ? 1 : 0); this.flow.push(s.flow); this.pieceIx.push(ix);
      this.brk.push(s.brk ? 1 : 0); this.roll.push(s.roll ? 1 : 0); this.qset.push(s.q);
    });
    for (const b of geom.blobs) this.blobs.push({ ...place(b, at), r: b.r, thin: b.thin, piece: ix });
    this.placements.push({ geom, at, from, to: this.pts.length / 3 - 1, railFrom });
    this.ids.push(id); this.colors.push(typeof color === 'number' ? color : null);
    this.sweptCache = null;
    return v;
  }

  /** Takes the last piece off. The start piece stays. */
  undo(): boolean {
    if (this.placements.length <= 1) return false;
    const last = this.placements.pop()!, ix = this.placements.length;
    this.ids.pop(); this.colors.pop();
    this.pts.length = last.from * 3;
    for (const a of [this.tube, this.flow, this.pieceIx, this.brk, this.roll, this.qset]) a.length = last.from;
    this.blobs = this.blobs.filter(b => b.piece !== ix);
    this.railPts.length = last.railFrom * 3; this.railPiece.length = last.railFrom; this.railFlags.length = last.railFrom;
    this.sweptCache = null;
    return true;
  }

  /**
   * A copy of the first `n` pieces, sharing nothing that changes. Placements are shared: nothing changes them once made.
   * Cheaper than building those pieces again (no rule checks).
   */
  private upTo(n: number): Run {
    const r = Object.create(Run.prototype) as Run;
    const k = n < this.placements.length ? this.placements[n].from : this.pts.length / 3;
    const rk = n < this.placements.length ? this.placements[n].railFrom : this.railPiece.length;
    Object.assign(r, {
      ids: this.ids.slice(0, n), colors: this.colors.slice(0, n), placements: this.placements.slice(0, n),
      pts: this.pts.slice(0, 3 * k), tube: this.tube.slice(0, k), flow: this.flow.slice(0, k), pieceIx: this.pieceIx.slice(0, k),
      brk: this.brk.slice(0, k), roll: this.roll.slice(0, k), qset: this.qset.slice(0, k),
      blobs: this.blobs.filter(b => b.piece < n),
      railPts: this.railPts.slice(0, 3 * rk), railPiece: this.railPiece.slice(0, rk), railFlags: this.railFlags.slice(0, rk),
      sweptCache: null, startHeight: this.startHeight, terrain: this.terrain,
    });
    return r;
  }

  /**
   * The run with `del` pieces from `i` taken out and `put` in their place, and every piece after re-laid by the rules.
   * Never changes this run. Refused with the first piece that no longer fits. `prefix` is `upTo(i)`, when the caller
   * tries many edits at the same spot (the swap strip's verdicts).
   */
  edit(i: number, del: number, put: { id: string; color: number | null }[], prefix?: Run): EditResult {
    if (i < 1 || i > this.ids.length || i + del > this.ids.length) return { ok: false, why: 'unknown', at: i, id: this.ids[i] ?? '' };
    const r = prefix ? prefix.upTo(i) : this.upTo(i);
    const rest = this.ids.slice(i + del).map((id, k) => ({ id, color: this.colors[i + del + k] }));
    for (const p of [...put, ...rest]) {
      const v = r.append(p.id, p.color);
      if (!v.ok) return { ok: false, why: v.why, at: r.ids.length, id: p.id };
    }
    return { ok: true, run: r };
  }

  /**
   * Which pieces deleting piece `i` takes away, as [from, to) — or null if it cannot be deleted (the start).
   * A station at either end of a line takes the whole line with it (to the end of the run if the line is unfinished).
   */
  deleteSpan(i: number): [number, number] | null {
    if (i < 1 || i >= this.ids.length) return null;
    const def = pieceDef(this.ids[i]);
    if (def?.role !== 'station' && !def?.ends) return [i, i + 1];
    const line = this.lines.find(l => l.from === i || l.to === i);
    if (!line) return [i, i + 1];
    return [line.from, line.to >= 0 ? line.to + 1 : this.ids.length];
  }
  /** Deletes piece `i` (or its whole line, for a station) and re-lays the rest. */
  removeAt(i: number): EditResult {
    const span = this.deleteSpan(i);
    if (!span) return { ok: false, why: 'unknown', at: i, id: this.ids[i] ?? '' };
    return this.edit(span[0], span[1] - span[0], []);
  }

  /**
   * The pieces that may take the place of piece `i`, before checking whether they fit. None for the start or a
   * station. A piece on a line may only become another piece of that line; any other piece, any other ordinary piece.
   */
  swapChoices(i: number): string[] {
    if (i < 1 || i >= this.ids.length) return [];
    const def = pieceDef(this.ids[i]);
    if (!def || def.role === 'start' || def.role === 'station' || def.ends) return [];
    if (def.role === 'rail') return PIECES.filter(p => p.role === 'rail' && p.line === def.line && !p.ends && p.id !== def.id).map(p => p.id);
    return PIECES.filter(p => !p.role || p.role === 'finish').map(p => p.id).filter(id => id !== def.id);
  }
  /** Puts piece `id` in place of piece `i`, in the same paint, and re-lays the rest. */
  replaceAt(i: number, id: string, prefix?: Run): EditResult {
    if (!this.swapChoices(i).includes(id)) return { ok: false, why: 'unknown', at: i, id };
    return this.edit(i, 1, [{ id, color: this.colors[i] }], prefix);
  }

  /**
   * Where a piece inserted at piece `i` goes: straight after it, or, for the Finish, in front of it (the Finish then
   * moves along to stay last).
   */
  insertSpot(i: number): number { return this.ended && i === this.ids.length - 1 ? i : i + 1; }
  /**
   * The pieces that may be inserted at piece `i` (see insertSpot), before checking whether they fit. Inside a line,
   * that line's pieces (not its end); elsewhere, ordinary pieces (not stations, not the finish). After the last piece
   * of an unfinished run it is plain adding, so ends, stations and the finish may go there too.
   */
  insertChoices(i: number): string[] {
    if (i < 0 || i >= this.ids.length) return [];
    const at = this.insertSpot(i), line = this.upTo(at).onLine;
    if (at === this.ids.length) return PIECES.filter(p => line ? p.role === 'rail' && (p.line ?? 'rail') === line : p.role !== 'start' && p.role !== 'rail').map(p => p.id);
    if (line) return PIECES.filter(p => p.role === 'rail' && (p.line ?? 'rail') === line && !p.ends).map(p => p.id);
    return PIECES.filter(p => !p.role).map(p => p.id);
  }
  /** Puts piece `id` in at piece `i` (see insertSpot) and re-lays the rest. */
  insertAfter(i: number, id: string, color: number | null = null, prefix?: Run): EditResult {
    if (!this.insertChoices(i).includes(id)) return { ok: false, why: 'unknown', at: this.insertSpot(i), id };
    return this.edit(this.insertSpot(i), 0, [{ id, color }], prefix);
  }
  /**
   * Whether going from pieces `a` to pieces `b` changes something before the end of either: a swap, a delete or an
   * insert in the middle. Adding to the end or taking pieces off it is not; nothing that stays moves.
   */
  static midChange(a: string[], b: string[]): boolean {
    let k = 0;
    while (k < a.length && k < b.length && a[k] === b[k]) k++;
    return k < Math.min(a.length, b.length);
  }

  /** The middle of piece `ix` (its marble track and its rails, each a line of x, y, z in turn), for highlighting it. */
  centerOf(ix: number): number[][] {
    const p = this.placements[ix], out: number[][] = [];
    if (!p) return out;
    // The sample before is shared with the piece before, if that piece has marble track (rail pieces have none).
    if (p.to >= p.from) out.push(this.pts.slice(3 * (ix > 0 && this.pieceIx[p.from - 1] === ix - 1 ? p.from - 1 : p.from), 3 * (p.to + 1)));
    const rail: number[] = [];
    if (p.railFrom > 0 && this.railPiece[p.railFrom - 1] === ix - 1) rail.push(...this.railPts.slice(3 * (p.railFrom - 1), 3 * p.railFrom));
    for (let k = p.railFrom; k < this.railPiece.length && this.railPiece[k] === ix; k++) rail.push(this.railPts[3 * k], this.railPts[3 * k + 1], this.railPts[3 * k + 2]);
    if (rail.length >= 6) out.push(rail);
    return out;
  }

  /** A copy of the first `n` pieces, for trying many edits at one spot. */
  prefix(n: number): Run { return this.upTo(n); }

  /** Every line (railways and coasters), finished or not, with its middle in world coordinates. */
  get lines(): Line[] {
    const out: Line[] = [];
    let cur: Line | null = null;
    this.placements.forEach((p, ix) => {
      const def = p.geom.def, role = def.role;
      if (role !== 'station' && role !== 'rail') return;
      if (role === 'station') { cur = { kind: def.line ?? 'rail', from: ix, to: -1, center: [], piece: [], flags: [] }; out.push(cur); }
      const end = ix + 1 < this.placements.length ? this.placements[ix + 1].railFrom : this.railPiece.length;
      for (let k = p.railFrom; k < end; k++) { cur!.center.push(this.railPts[3 * k], this.railPts[3 * k + 1], this.railPts[3 * k + 2]); cur!.piece.push(ix); cur!.flags.push(this.railFlags[k]); }
      if (def.ends) { cur!.to = ix; cur = null; }
    });
    return out;
  }

  /** The coaster line being built, worked out as it would be with piece `id` added to its end. */
  coasterWith(id: string): CoasterTrack {
    const line = this.lines[this.lines.length - 1], geom = pieceGeom(id), at = this.end;
    const pts = [...line.center], flags = [...line.flags];
    geom.samples.forEach((s, i) => { if (i === 0 || !s.rail) return; const w = place(s, at); pts.push(w.x, w.y, w.z); flags.push((s.chain ? FLAG_CHAIN : 0) | (s.roll ? FLAG_LOOP : 0)); });
    return coasterTrack(pts, flags, !!geom.def.ends);
  }

  get path(): PathData {
    return { n: this.pts.length / 3, P: Float32Array.from(this.pts), tube: Uint8Array.from(this.tube), flow: Uint8Array.from(this.flow), piece: Uint16Array.from(this.pieceIx),
      brk: Uint8Array.from(this.brk), roll: Uint8Array.from(this.roll), qset: Float32Array.from(this.qset) };
  }
  get swept(): Swept { return (this.sweptCache ??= sweep(this.path)); }

  /** Solid extras (the finish tub) in world coordinates. */
  get extras(): (MeshData & { piece: number })[] {
    const out: (MeshData & { piece: number })[] = [];
    this.placements.forEach((p, piece) => { for (const m of p.geom.extras) {
      const verts: number[] = [];
      for (let i = 0; i < m.verts.length; i += 3) { const w = place({ x: m.verts[i], y: m.verts[i + 1], z: m.verts[i + 2] }, p.at); verts.push(w.x, w.y, w.z); }
      out.push({ ...m, verts, piece });
    } });
    return out;
  }

  /** Every mechanism in the run, moved into world coordinates. */
  get machines(): PlacedMachine[] {
    const out: PlacedMachine[] = [];
    this.placements.forEach((p, piece) => {
      const m = p.geom.machine;
      if (!m) return;
      const w = (v: Vec) => place(v, p.at), ix = p.from + m.out - (piece > 0 ? 1 : 0), base = { piece, yaw: p.at.yaw, out: ix };
      if (m.kind === 'toilet') out.push({ ...m, ...base, c: w(m.c), plugY: p.at.y + m.plugY });
      else if (m.kind === 'drums') out.push({ ...m, ...base, wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY, pads: m.pads.map(q => ({ ...q, ...w(q) })) });
      else if (m.kind === 'trampoline') out.push({ ...m, ...base, mat: w(m.mat), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'wheel') out.push({ ...m, ...base, c: w(m.c), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'gondola') out.push({ ...m, ...base, o: w(m.o), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'duck') out.push({ ...m, ...base, dock: w(m.dock), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'gate') out.push({ ...m, ...base, gate: w(m.gate), spots: m.spots.map(w) });
      else if (m.kind === 'susan') out.push({ ...m, ...base, c: w(m.c), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'tornado') out.push({ ...m, ...base, c: w(m.c) });
      else if (m.kind === 'frog') out.push({ ...m, ...base, c: w(m.c), gate: w(m.gate) });
      else if (m.kind === 'rocket') out.push({ ...m, ...base, pad: w(m.pad), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'claw') out.push({ ...m, ...base, hole: w(m.hole), prize: w(m.prize), top: p.at.y + m.top, wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'pileup') out.push({ ...m, ...base, gate: w(m.gate) });
      else if (m.kind === 'dominoes') out.push({ ...m, ...base, gate: w(m.gate), hinge: w(m.hinge), deck: w(m.deck), tiles: m.tiles.map(q => ({ ...w(q), a: q.a + p.at.yaw })) });
      else if (m.kind === 'pegs') out.push({ ...m, ...base, top: w(m.top), pegs: m.pegs.map(w) });
      else if (m.kind === 'pinball') out.push({ ...m, ...base, o: w(m.o) });
      else if (m.kind === 'volcano') out.push({ ...m, ...base, c: w(m.c) });
      else if (m.kind === 'well') out.push({ ...m, ...base, c: w(m.c), hole: w(m.hole) });
      else if (m.kind === 'hole') out.push({ ...m, ...base, c: w(m.c), exit: w(m.exit), ahead: w(m.ahead) });
      else if (m.kind === 'trebuchet') out.push({ ...m, ...base, pivot: w(m.pivot), funnel: w(m.funnel), gate: w(m.gate), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'jack') out.push({ ...m, ...base, hat: w(m.hat), gate: w(m.gate), tray: [w(m.tray[0]), w(m.tray[1])] });
      else if (m.kind === 'gumball') out.push({ ...m, ...base, globe: { ...w(m.globe), r: m.globe.r }, wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
    });
    for (const line of this.lines) {
      if (line.to < 0 || line.kind !== 'rail') continue;
      const { tracks, stops } = layTracks(line);
      const st = this.placements[line.from], l = st.geom.loader!;
      const loader = { gate: place(l.gate, st.at), yaw: st.at.yaw + l.yaw, c: place(l.c, st.at), rimR: l.rimR, queue: [Math.max(0, st.to - 80), st.to] as [number, number] };
      out.push({ kind: 'train', loop: tracks[0].pts, pieces: tracks[0].piece, stops, loader, out: -1, piece: line.from, yaw: 0 });
    }
    for (const line of this.lines) {
      if (line.kind !== 'coaster') continue;
      const st = this.placements[line.from], g = st.geom.coasterGate!;
      out.push({ kind: 'coaster', pts: line.center, pieces: line.piece, flags: line.flags, finished: line.to >= 0, gate: place(g, st.at), chute: place(g.chute, st.at),
        queue: [Math.max(0, st.to - 80), st.to], out: -1, piece: line.from, yaw: st.at.yaw });
    }
    return out;
  }

  /** Every piece's room (its blobs), thin ones too: what Marblebot keeps clear of (core/botSpot.ts). */
  get room(): readonly Blob[] { return this.blobs; }

  /** Solid things besides the track that can hide a marble from the camera (the finish tub). */
  get occluders(): Blob[] { return this.blobs.filter(b => !b.thin); }

  /** Is there something built in the way of a support post at this spot, below this height? */
  postBlocked(x: number, z: number, below: number, ownIndex: number): boolean {
    for (let i = 0; i < this.pts.length / 3; i += 2) {
      if (Math.abs(i - ownIndex) < 6) continue;
      const y = this.pts[3 * i + 1];
      if (y > below - 0.3) continue;
      const dx = x - this.pts[3 * i], dz = z - this.pts[3 * i + 2];
      if (dx * dx + dz * dz < (R + WALL + 0.12) ** 2) return true;
    }
    for (const b of this.blobs) { const dx = x - b.x, dz = z - b.z; if (b.y < below && dx * dx + dz * dz < b.r * b.r) return true; }
    return false;
  }
}
