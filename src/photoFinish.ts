/**
 * The finish-line photo (race drama, owner 2026-12-20): when the first two marbles get home within a fifth of a second,
 * a snapshot taken the moment the winner got home pops up like a print from a photo-finish camera, with the winner,
 * the runner-up and the margin. It goes away by itself, on a tap, or when the next race starts.
 *
 * `snap` copies a crop of the 3D picture; it must be called straight after the picture is drawn (the canvas is not kept
 * once shown). Cheap: one small copy, only when a close finish is on.
 */
import { RACERS } from './core/constants';

const W = 320, H = 240;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export class PhotoFinish {
  private shot: HTMLCanvasElement | null = null;
  private card: HTMLElement | null = null;
  private timer = 0;

  /** Takes the picture: a 4:3 crop of `canvas` around the point (cx, cy) in canvas pixels, `size` pixels tall. */
  snap(canvas: HTMLCanvasElement, cx: number, cy: number, size: number) {
    const h = Math.max(60, Math.min(canvas.height, size)), w = Math.min(canvas.width, h * W / H);
    const x = Math.max(0, Math.min(canvas.width - w, cx - w / 2)), y = Math.max(0, Math.min(canvas.height - h, cy - h / 2));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    try { c.getContext('2d')?.drawImage(canvas, x, y, w, h, 0, 0, W, H); this.shot = c; } catch { this.shot = null; }
  }

  /** Forgets the picture taken (a new race). */
  drop() { this.shot = null; }

  /** Shows the photo card: `a` won, `b` came second, `gap` seconds apart. */
  show(a: number, b: number, gap: number, secs = 6) {
    this.hide();
    const card = document.createElement('figure');
    card.className = 'toy photo-finish'; card.setAttribute('role', 'status');
    const head = document.createElement('p'); head.className = 'pf-head'; head.textContent = 'Photo finish!';
    card.appendChild(head);
    if (this.shot) {
      const frame = document.createElement('div'); frame.className = 'pf-frame';
      this.shot.className = 'pf-shot'; frame.appendChild(this.shot);
      const line = document.createElement('i'); line.className = 'pf-line'; frame.appendChild(line);
      card.appendChild(frame);
    }
    const cap = document.createElement('figcaption');
    const who = (r: number, place: string) => {
      const s = document.createElement('span'), dot = document.createElement('i'), t = document.createElement('b');
      dot.style.background = hex(RACERS[r % RACERS.length].color); t.textContent = place;
      s.append(t, dot, document.createTextNode(RACERS[r % RACERS.length].name)); return s;
    };
    const by = document.createElement('small'); by.textContent = `by ${gap < 0.01 ? 'less than 0.01' : gap.toFixed(2)} seconds`;
    cap.append(who(a, '1st'), who(b, '2nd'), by);
    card.appendChild(cap);
    card.addEventListener('click', () => this.hide());
    document.body.appendChild(card);
    this.card = card; this.shot = null;
    this.timer = window.setTimeout(() => this.hide(), secs * 1000);
  }

  hide() {
    clearTimeout(this.timer);
    this.card?.remove(); this.card = null;
  }
}
