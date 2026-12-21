/**
 * A marble drawn in the page (the picker, the pick dots): a shaded ball in the racer's color, its design on top
 * (public/marbles/<design>.svg), what it is made of over that (public/marbles/m_<material>.svg), then a highlight and an
 * edge shadow. The same drawings become the marbles' textures in the race (step 3 of the marbles plan).
 */
import { COLORS, DESIGNS, type Spec } from './core/marbles';

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'marbles/';
/** Materials with a drawing of their own laid over the design. */
const OVERLAID = new Set(['wood', 'stone', 'diamond', 'ice', 'cheese', 'slime', 'mud']);
/** How bright each material's highlight is: shiny ones bright, matte ones faint. */
const SHINE: Record<string, number> = { glass: 0.75, steel: 0.95, bubble: 0.9, wood: 0.25, stone: 0.12, diamond: 0.95, ice: 0.85, cheese: 0.3, slime: 0.8, mud: 0.15 };

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
/** Mixes a color toward white (t > 0) or black (t < 0). */
function mixN(c: number, t: number): number {
  let r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  const to = t > 0 ? 255 : 0, k = Math.abs(t);
  r = Math.round(r + (to - r) * k); g = Math.round(g + (to - g) * k); b = Math.round(b + (to - b) * k);
  return (r << 16) | (g << 8) | b;
}
const mix = (c: number, t: number) => hex(mixN(c, t));

export const designUrl = (design: string) => (design === 'solid' ? null : base() + design + '.svg');
export const materialUrl = (material: string) => (OVERLAID.has(material) ? base() + 'm_' + material + '.svg' : null);

/** Fills `el` (made round by the .mball class) with the look of `s`. `dark` draws a locked prize as a dark shape. */
export function drawBall(el: HTMLElement, s: Spec, dark = false) {
  const d = DESIGNS.find(x => x.id === s.design), own = d?.own !== undefined;
  let c = own ? 0xcccccc : (COLORS.find(x => x.id === s.color)?.hex ?? 0xffffff);
  if (s.material === 'steel' && !own) c = mixN(c, 0.25);
  el.className = 'mball' + (dark ? ' dark' : '');
  el.style.background = `radial-gradient(circle at 35% 30%,${mix(c, 0.45)},${hex(c)} 55%,${mix(c, -0.45)})`;
  el.style.opacity = s.material === 'bubble' ? '0.72' : s.design === 'ghost' ? '0.75' : s.material === 'ice' ? '0.88' : '';
  el.dataset.mat = s.material;
  const parts: HTMLElement[] = [];
  const art = designUrl(s.design), over = materialUrl(s.material);
  for (const src of [art, over]) if (src) { const i = document.createElement('img'); i.src = src; i.alt = ''; i.draggable = false; parts.push(i); }
  const sh = document.createElement('span'); sh.className = 'sh';
  const hi = SHINE[s.material] ?? 0.7;
  sh.style.background = `radial-gradient(circle at 34% 28%,rgba(255,255,255,${hi}) 0,rgba(255,255,255,0) 24%),radial-gradient(circle at 50% 45%,rgba(0,0,0,0) 52%,rgba(0,0,0,.38) 100%)`
    + (s.material === 'steel' ? ',linear-gradient(160deg,rgba(255,255,255,.45),rgba(110,120,135,.35) 45%,rgba(255,255,255,.35) 70%,rgba(60,65,75,.3))' : '');
  parts.push(sh);
  el.replaceChildren(...parts);
}

/** A new ball element for `s`. */
export function ballFor(s: Spec, dark = false): HTMLSpanElement {
  const el = document.createElement('span'); drawBall(el, s, dark); return el;
}
