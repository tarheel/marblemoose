import { PieceGeom, pieceGeom, pieceDef, MeshData, Blob, FinishZone, MachineSpec, Vec } from './pieces';
import { PathData, Swept, sweep } from './sweep';
import { R, WALL, START_HEIGHT, GROUND_CLEAR, MAX_HEIGHT, PAINTS } from './constants';
import { Line, layTracks } from './rails';

export interface Pose { x: number; y: number; z: number; yaw: number }
/** `from`..`to` are the piece's marble track samples; `railFrom` is where its railway samples start (see Run.lines). */
export interface Placement { geom: PieceGeom; at: Pose; from: number; to: number; railFrom: number }
export type Verdict = { ok: true } | { ok: false; why: 'ended' | 'low' | 'high' | 'blocked' | 'slow' | 'rails' | 'short' | 'unknown' };

export const WHY: Record<string, string> = {
  ended: 'The run is finished.',
  low: 'Too low. Add a lift.',
  high: 'Too high.',
  blocked: 'No room. Try a turn.',
  slow: 'Too slow. Add a chute first.',
  rails: 'Finish the railway with a station.',
  short: 'Lay some rail first.',
  unknown: 'That piece is missing.',
};

/** A mechanism placed in the world: its spec in world coordinates, the piece it belongs to, and the way that piece faces. */
export type PlacedMachine = MachineSpec & { piece: number; yaw: number };

/** The run a first-time player sees: one of most things, already finished, so GO does something. */
export const DEMO_RUN = ['start', 'curve-l', 'chute', 'uturn-r', 'lift', 'spiral-l', 'straight', 'finish'];

/** Space a track sample takes up for the no-overlap rule. Two tracks need 1.5 between their centers. */
const TRACK_BLOB = 0.75;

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
  private sweptCache: Swept | null = null;
  startHeight: number;

  constructor(ids: string[] = ['start'], startHeight = START_HEIGHT, colors: (number | null)[] = []) {
    this.startHeight = startHeight;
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

  /** A railway line has been started and not yet finished: only rail pieces may go on. */
  get onRails(): boolean {
    for (let i = this.ids.length - 1; i >= 0; i--) {
      const role = pieceDef(this.ids[i])?.role;
      if (this.ids[i] === 'station-end') return false;
      if (role === 'station') return true;
      if (role !== 'rail') return false;
    }
    return false;
  }

  /** May this piece go on the end? Checks height, room, railways, and whether the run is already finished. */
  check(id: string): Verdict {
    const def = pieceDef(id);
    if (!def) return { ok: false, why: 'unknown' };
    if (def.role === 'start') return this.ids.length ? { ok: false, why: 'unknown' } : { ok: true };
    if (!this.ids.length) return { ok: false, why: 'unknown' };
    if (this.ended) return { ok: false, why: 'ended' };
    const rails = this.onRails;
    if (rails !== (def.role === 'rail')) return { ok: false, why: rails ? 'rails' : 'unknown' };
    if (id === 'station-end' && pieceDef(this.ids[this.ids.length - 1])?.role === 'station') return { ok: false, why: 'short' };
    const geom = pieceGeom(id), at = this.end;
    if (at.y + geom.lowest < GROUND_CLEAR) return { ok: false, why: 'low' };
    let top = -Infinity;
    for (const s of geom.samples) top = Math.max(top, at.y + s.y);
    if (top > MAX_HEIGHT) return { ok: false, why: 'high' };
    // Speed: some pieces (loops) only work if marbles arrive fast enough.
    if (geom.minQ > 0) { const sw = this.swept; if (sw.q[sw.n - 1] < geom.minQ) return { ok: false, why: 'slow' }; }
    // Room: compare against everything already built, except the stretch right behind the joint.
    // Railway takes up room through its blobs, not its samples. Two railway pieces in a row join up, so they may touch.
    const skipFrom = this.pts.length / 3 - 8, mine: Blob[] = [], railish = (r?: string) => r === 'rail' || r === 'station';
    const skipPiece = railish(def.role) && railish(this.placements[this.placements.length - 1].geom.def.role) ? this.placements.length - 1 : -1;
    geom.samples.forEach((s, i) => { if (!s.rail && i >= 8 && i % 2 === 0) mine.push({ ...place(s, at), r: TRACK_BLOB }); });
    for (const b of geom.blobs) mine.push({ ...place(b, at), r: b.r });
    for (const m of mine) {
      for (let i = 0; i < skipFrom; i += 2) {
        const dx = m.x - this.pts[3 * i], dy = m.y - this.pts[3 * i + 1], dz = m.z - this.pts[3 * i + 2], rr = m.r + TRACK_BLOB;
        if (dx * dx + dy * dy + dz * dz < rr * rr) return { ok: false, why: 'blocked' };
      }
      for (const b of this.blobs) {
        if (b.piece === skipPiece) continue;
        const dx = m.x - b.x, dy = m.y - b.y, dz = m.z - b.z, rr = m.r + b.r;
        if (dx * dx + dy * dy + dz * dz < rr * rr) return { ok: false, why: 'blocked' };
      }
    }
    return { ok: true };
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
      if (s.rail) { this.railPts.push(w.x, w.y, w.z); this.railPiece.push(ix); return; }
      this.pts.push(w.x, w.y, w.z); this.tube.push(s.tube ? 1 : 0); this.flow.push(s.flow); this.pieceIx.push(ix);
      this.brk.push(s.brk ? 1 : 0); this.roll.push(s.roll ? 1 : 0); this.qset.push(s.q);
    });
    for (const b of geom.blobs) this.blobs.push({ ...place(b, at), r: b.r, piece: ix });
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
    this.railPts.length = last.railFrom * 3; this.railPiece.length = last.railFrom;
    this.sweptCache = null;
    return true;
  }

  /** Every railway line, finished or not, with its middle in world coordinates. */
  get lines(): Line[] {
    const out: Line[] = [];
    let cur: Line | null = null;
    this.placements.forEach((p, ix) => {
      const role = p.geom.def.role;
      if (role !== 'station' && role !== 'rail') return;
      if (role === 'station') { cur = { from: ix, to: -1, center: [], piece: [] }; out.push(cur); }
      const end = ix + 1 < this.placements.length ? this.placements[ix + 1].railFrom : this.railPiece.length;
      for (let k = p.railFrom; k < end; k++) { cur!.center.push(this.railPts[3 * k], this.railPts[3 * k + 1], this.railPts[3 * k + 2]); cur!.piece.push(ix); }
      if (p.geom.def.id === 'station-end') { cur!.to = ix; cur = null; }
    });
    return out;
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
      else if (m.kind === 'wheel') out.push({ ...m, ...base, c: w(m.c), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'gate') out.push({ ...m, ...base, gate: w(m.gate), spots: m.spots.map(w) });
      else if (m.kind === 'susan') out.push({ ...m, ...base, c: w(m.c), wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
      else if (m.kind === 'tornado') out.push({ ...m, ...base, c: w(m.c) });
      else if (m.kind === 'frog') out.push({ ...m, ...base, c: w(m.c), gate: w(m.gate) });
      else if (m.kind === 'pileup') out.push({ ...m, ...base, gate: w(m.gate) });
      else if (m.kind === 'dominoes') out.push({ ...m, ...base, gate: w(m.gate), hinge: w(m.hinge), deck: w(m.deck), tiles: m.tiles.map(q => ({ ...w(q), a: q.a + p.at.yaw })) });
      else if (m.kind === 'pegs') out.push({ ...m, ...base, top: w(m.top), pegs: m.pegs.map(w) });
      else if (m.kind === 'bumpers') out.push({ ...m, ...base, at: m.at.map(w) });
      else if (m.kind === 'volcano') out.push({ ...m, ...base, c: w(m.c) });
      else if (m.kind === 'gumball') out.push({ ...m, ...base, globe: { ...w(m.globe), r: m.globe.r }, wait: w(m.wait), wall: w(m.wall), floorY: p.at.y + m.floorY });
    });
    for (const line of this.lines) {
      if (line.to < 0) continue;
      const { tracks, stops } = layTracks(line);
      const st = this.placements[line.from], l = st.geom.loader!;
      const loader = { gate: place(l.gate, st.at), yaw: st.at.yaw + l.yaw, c: place(l.c, st.at), rimR: l.rimR, queue: [Math.max(0, st.to - 80), st.to] as [number, number] };
      out.push({ kind: 'train', loop: tracks[0].pts, stops, loader, out: -1, piece: line.from, yaw: 0 });
    }
    return out;
  }

  /** Solid things besides the track that can hide a marble from the camera (the finish tub). */
  get occluders(): Blob[] { return this.blobs; }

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
