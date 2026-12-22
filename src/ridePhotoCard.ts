/**
 * The ride photo card (toys' secrets, src/secrets3d.ts): a photo taken on a Big drop or the coaster is kept until the race
 * is over, then shown as a print for a few seconds (tap to put it away). Louis dropped the Secrets book (2026-12-22): the
 * secrets are quiet surprises, with no list and no "found" notes; the photo is the one thing a secret leaves behind.
 */
export class RidePhotoCard {
  private card: HTMLElement | null = null;
  private timer = 0;
  private pending: HTMLCanvasElement | null = null;

  /** A ride photo was taken. */
  photo(shot: HTMLCanvasElement) { this.pending = shot; }
  /** The race is over: show the ride photo, if one was taken. */
  show() {
    const shot = this.pending; if (!shot) return; this.pending = null;
    this.hide();
    const card = document.createElement('figure'); card.className = 'toy ride-photo'; card.setAttribute('role', 'status');
    const head = document.createElement('p'); head.className = 'rp-head'; head.textContent = 'Ride photo!';
    shot.className = 'rp-shot';
    card.append(head, shot);
    card.addEventListener('click', () => this.hide());
    document.body.appendChild(card); this.card = card;
    this.timer = window.setTimeout(() => this.hide(), 7000);
  }
  private hide() { clearTimeout(this.timer); this.card?.remove(); this.card = null; }
}
