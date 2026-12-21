/**
 * A racer's picture wrapped round its ball in the race: the same drawings as the picker (public/marbles/*.svg), painted
 * into a 512 x 256 canvas laid out the way three.js wraps a sphere (left to right is once round, top to bottom pole to
 * pole). A face, animal or silly design is drawn once, on one side, so it shows as the marble rolls toward the camera and
 * away again; a pattern is drawn twice, so it covers the ball. The material's own drawing (wood grain, stone specks) is
 * laid over everything. Drawings load on first use; until then the ball shows its plain color.
 */
import * as THREE from 'three';
import { DESIGNS, COLORS } from './core/marbles';
import { designUrl, materialUrl } from './marbleBall';
import type { Racer } from './core/constants';

const images = new Map<string, HTMLImageElement>();
/** An SVG as an image, loaded once and shared. */
function image(url: string): HTMLImageElement {
  let i = images.get(url);
  if (!i) { i = new Image(); i.decoding = 'async'; i.src = url; images.set(url, i); }
  return i;
}
const ready = (i: HTMLImageElement) => new Promise<void>(ok => { if (i.complete && i.naturalWidth) ok(); else { i.addEventListener('load', () => ok(), { once: true }); i.addEventListener('error', () => ok(), { once: true }); } });

const cache = new Map<string, THREE.CanvasTexture>();

/** Whether this racer needs a texture of its own (anything but today's plain swirl). */
export const hasPicture = (r: Racer) => !!r.design && r.design !== 'swirl';

/** The texture for a racer's design, color and material. Shared between racers that look the same. */
export function marbleTexture(r: Racer): THREE.CanvasTexture {
  const key = `${r.design}/${r.colorId}/${r.kind}`;
  const hit = cache.get(key); if (hit) return hit;
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  cache.set(key, tex);
  const d = DESIGNS.find(x => x.id === r.design), own = d?.own;
  const c = own ?? COLORS.find(x => x.id === r.colorId)?.hex ?? r.color;
  const g = cv.getContext('2d')!;
  const paint = (imgs: (HTMLImageElement | null)[]) => {
    g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect(0, 0, W, H);
    const [art, over] = imgs;
    const once = !!d && (d.group === 'faces' || d.group === 'animals' || d.group === 'silly' || d.group === 'prizes');
    if (art && art.naturalWidth) {
      if (once) g.drawImage(art, W * 0.25, H * 0.1, W * 0.5, H * 0.8);    // one side: half way round, most of the way down
      else for (let k = 0; k < 2; k++) g.drawImage(art, k * W / 2, 0, W / 2, H);
    }
    if (over && over.naturalWidth) for (let k = 0; k < 4; k++) g.drawImage(over, k * W / 4, 0, W / 4, H);
    tex.needsUpdate = true;
  };
  paint([null, null]);
  const urls = [d ? designUrl(d.id) : null, materialUrl(r.kind)].map(u => (u ? image(u) : null));
  Promise.all(urls.map(i => (i ? ready(i) : Promise.resolve()))).then(() => paint(urls));
  return tex;
}
