import * as THREE from 'three';

/**
 * Marblebot's face: a glowing screen inside its Earth-marble head, drawn on a small canvas like a robot's display.
 * The 3D robot (bot3d.ts) wears it, and the same face shows in the speech bubbles (guide, level card): `botFaceHtml()`
 * makes a little Earth marble with a screen in it, and every such screen on the page copies the 3D face whenever it
 * changes, so the bubble blinks, talks and reacts with the robot (owner, 2026-12-20: "one face").
 *
 * Moods (the character bible's scene table): plain eyes and a smile; `happy` (arcs and a grin); `wow` (round eyes, an O
 * mouth); `ask` (a question mark); `idea` (a light bulb); `sleepy` (half-shut eyes); `dizzy` (spirals); `heart`;
 * `tear` (a tear, then a heart); `peek` (eyes peeking between "fingers"); `ohno` (worried brows, wobbly mouth);
 * `grin` (a tiny sly grin); `look` (a magnifying-glass squint, one eye big); `count` (a digit, for 3, 2, 1);
 * `color` (the winner's color fills the screen behind happy eyes).
 */
export type Mood = 'plain' | 'happy' | 'wow' | 'ask' | 'idea' | 'sleepy' | 'dizzy' | 'heart' | 'tear' | 'peek' | 'ohno' | 'grin' | 'look' | 'count' | 'color';

export interface FaceState {
  mood: Mood;
  blink: boolean;
  /** 0 shut to 1 open while talking; -1 not talking. */
  talk: number;
  /** -1 to 1: where the eyes look, left to right. */
  look: number;
  /** For `count`: the digit. For `color`: a CSS color. */
  digit?: number;
  color?: string;
  /** 0 to 1: a phase for moods that move (dizzy spirals turn). */
  phase?: number;
  /** Always a clear smile, whatever the mood (the level cards; owner, 2026-12-21). It still blinks, looks about and talks. */
  smile?: boolean;
}

const W = 256, H = 160;
const GLOW = '#a8fbff', HALO = '#5ff2ff';

export class FaceScreen {
  readonly texture: THREE.CanvasTexture;
  readonly canvas = document.createElement('canvas');
  private x: CanvasRenderingContext2D;
  private last = '';
  private mirrors = 0;
  /** The same face, always smiling, for the level cards (`botFaceHtml(true)`). */
  private smiling: CanvasRenderingContext2D | null = null;

  constructor() {
    this.canvas.width = W; this.canvas.height = H;
    this.x = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw({ mood: 'plain', blink: false, talk: -1, look: 0 });
  }

  draw(f: FaceState) {
    const talk = f.talk < 0 ? -1 : Math.round(f.talk * 4) / 4, look = Math.round(f.look * 6) / 6, phase = Math.round((f.phase ?? 0) * 8) / 8;
    const key = `${f.mood}${f.blink}${talk}${look}${f.digit ?? ''}${f.color ?? ''}${f.mood === 'dizzy' ? phase : ''}`;
    const screens = document.querySelectorAll<HTMLCanvasElement>('canvas.bot-screen');
    if (key === this.last && screens.length === this.mirrors) return;
    this.mirrors = screens.length;
    if (key !== this.last) { this.last = key; paint(this.x, { ...f, talk, look, phase }); this.texture.needsUpdate = true; }
    let smiled = false;
    for (const c of screens) {
      const g = c.getContext('2d'); if (!g) continue;
      const smile = c.classList.contains('smile');
      if (smile && !smiled) {
        smiled = true;
        if (!this.smiling) { const k = document.createElement('canvas'); k.width = W; k.height = H; this.smiling = k.getContext('2d')!; }
        paint(this.smiling, { ...f, talk, look, phase, mood: GLAD.has(f.mood) ? f.mood : 'plain', smile: true });
      }
      g.clearRect(0, 0, c.width, c.height); g.drawImage(smile ? this.smiling!.canvas : this.canvas, 0, 0, c.width, c.height);
    }
  }
}

/** Moods that already grin. */
const GLAD = new Set<Mood>(['happy', 'color', 'heart']);

/** Draws a face on a 256 by 160 canvas. */
export function paint(x: CanvasRenderingContext2D, f: FaceState) {
  x.clearRect(0, 0, W, H);
  if (f.mood === 'color' && f.color) {
    x.save(); x.globalAlpha = 0.55; x.fillStyle = f.color; x.beginPath(); x.ellipse(W / 2, H / 2, 118, 74, 0, 0, Math.PI * 2); x.fill(); x.restore();
  }
  x.strokeStyle = x.fillStyle = GLOW;
  x.shadowColor = HALO; x.shadowBlur = 14;
  x.lineCap = 'round'; x.lineJoin = 'round';
  const cx = W / 2 + f.look * 10, ey = 62, my = 112;
  const eye = (ex: number, kind: 'open' | 'shut' | 'arc' | 'round' | 'half' | 'big' | 'small') => {
    if (kind === 'arc') { x.lineWidth = 9; x.beginPath(); x.arc(ex, ey + 8, 16, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }
    else if (kind === 'shut') { x.lineWidth = 7; x.beginPath(); x.moveTo(ex - 15, ey); x.lineTo(ex + 15, ey); x.stroke(); }
    else if (kind === 'round') { x.beginPath(); x.arc(ex, ey, 17, 0, Math.PI * 2); x.fill(); }
    else if (kind === 'half') { x.beginPath(); x.roundRect(ex - 14, ey + 2, 28, 12, 6); x.fill(); x.lineWidth = 6; x.beginPath(); x.moveTo(ex - 16, ey); x.lineTo(ex + 16, ey); x.stroke(); }
    else if (kind === 'big') { x.lineWidth = 6; x.beginPath(); x.arc(ex, ey, 24, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(ex, ey, 10, 0, Math.PI * 2); x.fill(); }
    else if (kind === 'small') { x.beginPath(); x.roundRect(ex - 10, ey - 6, 20, 12, 6); x.fill(); }
    else { x.beginPath(); x.roundRect(ex - 13, ey - 20, 26, 40, 12); x.fill(); }
  };
  const mouth = (kind: 'smile' | 'grin' | 'o' | 'flat' | 'wobble' | 'sly') => {
    x.lineWidth = 7; x.beginPath();
    if (f.smile) {
      // A broad smile; talking opens it downward and shut again, so it smiles all the while.
      const open = f.talk < 0 ? 0 : 6 + f.talk * 24;
      x.moveTo(cx - 32, my - 8); x.quadraticCurveTo(cx, my + 22 + open, cx + 32, my - 8);
      if (open) { x.quadraticCurveTo(cx, my + 14, cx - 32, my - 8); x.fill(); }
      x.stroke(); return;
    }
    if (f.talk >= 0 && kind !== 'grin') { const h = 4 + f.talk * 20; x.roundRect(cx - 22, my - h / 2, 44, h, Math.min(10, h / 2)); x.fill(); return; }
    if (kind === 'grin') { x.moveTo(cx - 34, my - 8); x.quadraticCurveTo(cx, my + 26, cx + 34, my - 8); x.closePath(); x.fill(); }
    else if (kind === 'o') { x.arc(cx, my, 11, 0, Math.PI * 2); x.stroke(); }
    else if (kind === 'flat') { x.moveTo(cx - 16, my); x.lineTo(cx + 16, my); x.stroke(); }
    else if (kind === 'wobble') { x.moveTo(cx - 24, my + 4); for (let i = 1; i <= 6; i++) x.lineTo(cx - 24 + i * 8, my + (i % 2 ? -4 : 4)); x.stroke(); }
    else if (kind === 'sly') { x.moveTo(cx - 12, my + 2); x.quadraticCurveTo(cx + 2, my + 10, cx + 16, my - 4); x.stroke(); }
    else { x.moveTo(cx - 22, my); x.quadraticCurveTo(cx, my + 9, cx + 22, my); x.stroke(); }
  };
  const both = (k: Parameters<typeof eye>[1]) => { eye(cx - 42, f.blink && k === 'open' ? 'shut' : k); eye(cx + 42, f.blink && k === 'open' ? 'shut' : k); };
  switch (f.mood) {
    case 'happy': case 'color': both('arc'); mouth('grin'); break;
    case 'wow': both('round'); mouth('o'); break;
    case 'sleepy': both('half'); mouth('flat'); break;
    case 'grin': both('open'); mouth('sly'); break;
    case 'ohno': {
      both('round');
      x.lineWidth = 6;
      for (const s of [-1, 1]) { x.beginPath(); x.moveTo(cx + s * 26, ey - 26); x.lineTo(cx + s * 58, ey - 34); x.stroke(); }
      mouth('wobble'); break;
    }
    case 'ask': {
      eye(cx - 42, 'open'); eye(cx + 42, 'small');
      x.font = 'bold 78px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', cx + 90, 50);
      mouth('flat'); break;
    }
    case 'idea': {
      both('round');
      const bx = cx + 92, by = 46;
      x.beginPath(); x.arc(bx, by, 18, Math.PI * 0.8, Math.PI * 2.2); x.lineTo(bx + 8, by + 26); x.lineTo(bx - 8, by + 26); x.closePath(); x.fill();
      x.lineWidth = 4; x.beginPath(); x.moveTo(bx - 7, by + 33); x.lineTo(bx + 7, by + 33); x.stroke();
      mouth('smile'); break;
    }
    case 'dizzy': {
      x.lineWidth = 5;
      for (const s of [-1, 1]) {
        const ex = cx + s * 42; x.beginPath();
        for (let a = 0; a < Math.PI * 5; a += 0.2) { const r = 2 + a * 1.4, t = a + (f.phase ?? 0) * Math.PI * 2 * s; x.lineTo(ex + Math.cos(t) * r, ey + Math.sin(t) * r); }
        x.stroke();
      }
      mouth('wobble'); break;
    }
    case 'heart': {
      for (const s of [-1, 1]) heart(x, cx + s * 42, ey, 20);
      mouth('grin'); break;
    }
    case 'tear': {
      both('arc');
      x.beginPath(); const tx = cx + 50, ty = ey + 30; x.moveTo(tx, ty - 14); x.quadraticCurveTo(tx + 10, ty + 2, tx, ty + 8); x.quadraticCurveTo(tx - 10, ty + 2, tx, ty - 14); x.fill();
      mouth('smile'); break;
    }
    case 'peek': {
      // Eyes peeking between the "fingers": bars across the screen with the eyes showing in the gaps.
      eye(cx - 42, 'small'); eye(cx + 42, 'small');
      x.save(); x.shadowBlur = 0; x.fillStyle = 'rgba(30,40,60,0.9)';
      for (const fx of [-96, -66, 20, 50]) x.fillRect(cx + fx, 18, 22, 124);
      x.restore();
      mouth('o'); break;
    }
    case 'look': eye(cx - 42, 'big'); eye(cx + 42, 'small'); mouth('flat'); break;
    case 'count': {
      x.font = 'bold 120px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(f.digit ?? ''), W / 2, H / 2 + 6); break;
    }
    default: both('open'); mouth('smile');
  }
}

function heart(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.beginPath();
  x.moveTo(cx, cy + s * 0.9);
  x.bezierCurveTo(cx - s * 1.4, cy, cx - s * 0.9, cy - s * 1.1, cx, cy - s * 0.4);
  x.bezierCurveTo(cx + s * 0.9, cy - s * 1.1, cx + s * 1.4, cy, cx, cy + s * 0.9);
  x.fill();
}

/**
 * Marblebot's face for a speech bubble: a little see-through Earth marble with the robot's screen glowing in it. The
 * screen copies the 3D robot's face (see FaceScreen.draw). `class="face"` keeps the bubbles' sizes. `smile`: always smiling.
 */
export function botFaceHtml(smile = false): string {
  const earth = `${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}bot/earth.jpg`;
  return `<span class="face bot-face" aria-hidden="true" style="background-image:url('${earth}')"><canvas class="bot-screen${smile ? ' smile' : ''}" width="128" height="80"></canvas></span>`;
}
