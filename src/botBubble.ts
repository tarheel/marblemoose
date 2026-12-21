import * as THREE from 'three';

/**
 * A small speech bubble over the 3D Marblebot's head for its own remarks (botMind.ts) and tap lines, so players who
 * cannot hear it (sound off) still see what it said. It follows the robot on screen and fades after a few seconds.
 * Tapping it says it again, asked for (heard even with the sound off: the read-aloud rule).
 */
export class BotBubble {
  readonly el = document.createElement('div');
  private until = 0;
  private v = new THREE.Vector3();

  constructor(onTap: (text: string) => void) {
    this.el.className = 'bot-bubble'; this.el.hidden = true; this.el.setAttribute('role', 'status');
    this.el.addEventListener('click', () => { if (this.el.textContent) onTap(this.el.textContent); });
    document.body.appendChild(this.el);
  }

  show(text: string, secs = 3.5) { this.el.textContent = text; this.until = performance.now() + secs * 1000; this.el.hidden = false; }
  hide() { this.until = 0; this.el.hidden = true; }

  /** Places the bubble over `top` (the robot's head, in the world) as `camera` sees it; hides it when off screen or done. */
  update(camera: THREE.Camera, top: THREE.Vector3) {
    if (this.el.hidden) return;
    const v = this.v.copy(top).project(camera);
    if (performance.now() > this.until || v.z > 1 || Math.abs(v.x) > 1.3 || v.y < -1.1) { this.el.hidden = true; return; }
    // Kept on screen: over its head, or at the top edge when its head is above the picture.
    const x = Math.max(140, Math.min(innerWidth - 140, (v.x + 1) / 2 * innerWidth)), y = Math.max(150, (1 - v.y) / 2 * innerHeight);
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }
}
