/**
 * Marblebot's home planet on the level map (owner, 2026-12-20: "the level map as Marblebot's planet coming back to
 * life"). The planet starts grey and cracked; each chapter is one land on it, and as the chapter's levels are passed its
 * land gets its color, plants and life back. Lands for chapters not made yet stay grey, so there is more to bring back.
 * Drawing only (an SVG string); challengePanel.ts decides how alive each land is.
 */

/** One land per chapter, in chapter order: its name and look. The lands match the game's sceneries. */
export interface Land { name: string; ground: string; dark: string; deco: 'trees' | 'cacti' | 'firs' | 'sweets' | 'craters' | 'stripes' }
export const LANDS: Land[] = [
  { name: 'Meadow', ground: '#6cc04a', dark: '#3f8f2c', deco: 'trees' },
  { name: 'Desert', ground: '#efc77b', dark: '#c48a3a', deco: 'cacti' },
  { name: 'Snow', ground: '#eef6ff', dark: '#9cc3e6', deco: 'firs' },
  { name: 'Candy', ground: '#ffa8d6', dark: '#e05a9e', deco: 'sweets' },
  { name: 'Moon base', ground: '#c9ccd6', dark: '#8a8f9e', deco: 'craters' },
  { name: 'Jupiter', ground: '#e2b07a', dark: '#b06f3a', deco: 'stripes' },
  { name: 'Fairground', ground: '#ffd166', dark: '#d19a1c', deco: 'sweets' },
  { name: 'Far side', ground: '#9aa0b4', dark: '#5e6478', deco: 'craters' },
  { name: 'Storm coast', ground: '#7fb8a6', dark: '#3f7a68', deco: 'firs' },
];

const GREY = '#8d919b', GREY_DARK = '#5f636d';
const R = 100, C = 110;

function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const pt = (ang: number, r: number) => [C + Math.cos(ang) * r, C + Math.sin(ang) * r] as const;
const f = (n: number) => n.toFixed(1);

/** A little picture of the land's life at (x, y), about `s` across. */
function deco(d: Land['deco'], x: number, y: number, s: number): string {
  switch (d) {
    case 'trees': return `<circle cx="${f(x)}" cy="${f(y - s * 0.3)}" r="${f(s * 0.32)}" fill="#2f8f3a"/><rect x="${f(x - s * 0.06)}" y="${f(y - s * 0.05)}" width="${f(s * 0.12)}" height="${f(s * 0.3)}" fill="#7a4b25"/>`;
    case 'cacti': return `<path d="M${f(x)} ${f(y + s * 0.25)}V${f(y - s * 0.35)}M${f(x)} ${f(y)}h${f(-s * 0.2)}v${f(-s * 0.2)}M${f(x)} ${f(y - s * 0.08)}h${f(s * 0.2)}v${f(-s * 0.18)}" stroke="#3f8f3a" stroke-width="${f(s * 0.12)}" stroke-linecap="round" fill="none"/>`;
    case 'firs': return `<path d="M${f(x)} ${f(y - s * 0.45)}l${f(s * 0.25)} ${f(s * 0.6)}h${f(-s * 0.5)}z" fill="#2f6f4a"/><path d="M${f(x - s * 0.12)} ${f(y - s * 0.12)}h${f(s * 0.24)}" stroke="#fff" stroke-width="${f(s * 0.06)}"/>`;
    case 'sweets': return `<circle cx="${f(x)}" cy="${f(y - s * 0.2)}" r="${f(s * 0.22)}" fill="#fff" stroke="#e05a9e" stroke-width="${f(s * 0.08)}"/><path d="M${f(x)} ${f(y)}v${f(s * 0.32)}" stroke="#fff" stroke-width="${f(s * 0.07)}"/>`;
    case 'craters': return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * 0.3)}" ry="${f(s * 0.17)}" fill="#8a8f9e"/><path d="M${f(x + s * 0.3)} ${f(y - s * 0.4)}v${f(s * 0.3)}M${f(x + s * 0.3)} ${f(y - s * 0.4)}l${f(s * 0.15)} ${f(s * 0.08)}" stroke="#ff4a3d" stroke-width="${f(s * 0.06)}"/>`;
    case 'stripes': return `<path d="M${f(x - s * 0.4)} ${f(y - s * 0.1)}q${f(s * 0.4)} ${f(-s * 0.2)} ${f(s * 0.8)} 0M${f(x - s * 0.4)} ${f(y + s * 0.12)}q${f(s * 0.4)} ${f(-s * 0.2)} ${f(s * 0.8)} 0" stroke="#b06f3a" stroke-width="${f(s * 0.09)}" fill="none"/>`;
  }
}

/**
 * The planet. `alive[k]` is how far land k has come back, 0 (grey and cracked) to 1 (alive); `fresh` is a land that has
 * just come fully back, drawn with a burst of sparkles. Marblebot's launch pad sits in the middle.
 */
export function planetSvg(alive: number[], fresh = -1): string {
  const n = LANDS.length, parts: string[] = [];
  parts.push(`<defs><clipPath id="planet-clip"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>
    <radialGradient id="planet-shade" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>`);
  parts.push(`<circle cx="${C}" cy="${C}" r="${R + 9}" fill="#7fd0ff" opacity=".25"/>`);              // a thin sky
  parts.push(`<g clip-path="url(#planet-clip)">`);
  for (let k = 0; k < n; k++) {
    const t = Math.max(0, Math.min(1, alive[k] ?? 0)), L = LANDS[k];
    const a0 = -Math.PI / 2 + (k / n) * 2 * Math.PI, a1 = a0 + (2 * Math.PI) / n, am = (a0 + a1) / 2;
    // A wedge from the middle with a wavy edge on each side, out past the rim (the planet's circle clips it).
    const [x0, y0] = pt(a0, R * 1.3), [x1, y1] = pt(a1, R * 1.3), [w0x, w0y] = pt(a0 + 0.18, R * 0.55), [w1x, w1y] = pt(a1 + 0.18, R * 0.55);
    parts.push(`<path d="M${C} ${C}Q${f(w0x)} ${f(w0y)} ${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}Q${f(w1x)} ${f(w1y)} ${C} ${C}z" fill="${mix(GREY, L.ground, t)}" stroke="${mix(GREY_DARK, L.dark, t)}" stroke-width="2"/>`);
    // Life comes back: plants and things, more of them as the land comes back.
    const spots: [number, number][] = [[am, 0.62], [am - 0.28, 0.82], [am + 0.25, 0.42], [am + 0.3, 0.8], [am - 0.2, 0.45]];
    const show = Math.round(t * spots.length);
    spots.slice(0, show).forEach(([ang, rr]) => { const [x, y] = pt(ang, R * rr); parts.push(deco(L.deco, x, y, 20)); });
    // Cracks fade as it heals.
    if (t < 1) {
      const [cx, cy] = pt(am, R * 0.7);
      parts.push(`<path d="M${f(cx - 12)} ${f(cy - 6)}l7 5-3 6 9 4M${f(cx + 4)} ${f(cy - 12)}l-2 8 6 3" stroke="#3b3e46" stroke-width="2" fill="none" stroke-linecap="round" opacity="${f(1 - t)}"/>`);
    }
  }
  parts.push(`</g>`);
  parts.push(`<circle cx="${C}" cy="${C}" r="${R}" fill="url(#planet-shade)" stroke="#1b2238" stroke-width="4"/>`);
  // Marblebot's launch pad in the middle.
  parts.push(`<circle cx="${C}" cy="${C}" r="15" fill="#ffd23f" stroke="#1b2238" stroke-width="3"/><circle cx="${C}" cy="${C}" r="6" fill="#3d8bff" stroke="#1b2238" stroke-width="2"/>`);
  if (fresh >= 0) {
    const a = -Math.PI / 2 + ((fresh + 0.5) / n) * 2 * Math.PI;
    for (let i = 0; i < 6; i++) {
      const [x, y] = pt(a + (i - 2.5) * 0.18, R * (0.5 + (i % 3) * 0.18));
      parts.push(`<path class="spark" style="animation-delay:${i * 0.15}s" d="M${f(x)} ${f(y - 7)}L${f(x + 2)} ${f(y - 2)} ${f(x + 7)} ${f(y)} ${f(x + 2)} ${f(y + 2)} ${f(x)} ${f(y + 7)} ${f(x - 2)} ${f(y + 2)} ${f(x - 7)} ${f(y)} ${f(x - 2)} ${f(y - 2)}z" fill="#fff6a8" stroke="#1b2238" stroke-width="1"/>`);
    }
  }
  return `<svg class="planet-map" viewBox="0 0 220 220" role="img" aria-label="Marblebot's planet">${parts.join('')}</svg>`;
}
