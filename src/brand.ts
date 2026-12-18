/*
 * The game's name and logo, kept in one place. Both are placeholders: the owner is still choosing a name
 * (2026-12-18), and the logo waits for it. Change them here and the splash screen follows.
 */

/** The game's name as players see it. */
export const GAME_NAME = 'Marble Run';

/** A shiny marble, as an SVG fragment in a 100 by 100 box. `id` keeps gradient ids apart when several are drawn. */
export function marbleSvg(id: string, color = '#2f9bff', dark = '#1257a8'): string {
  return `<defs><radialGradient id="${id}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".2" stop-color="${color}" stop-opacity=".75"/>` +
    `<stop offset=".7" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>` +
    `<circle cx="50" cy="50" r="44" fill="url(#${id})" stroke="#1b2238" stroke-width="6"/>`;
}

/** The logo: for now, three marbles on a bit of track over the name. */
export function logoSvg(): string {
  const m = (x: number, y: number, c: string, d: string, k: string) => `<g transform="translate(${x} ${y}) scale(.5)">${marbleSvg('logo-' + k, c, d)}</g>`;
  return `<svg class="logo" viewBox="0 0 560 230" role="img" aria-label="${GAME_NAME}">` +
    `<path d="M70 120 C170 40 260 150 360 90 S480 60 500 70" fill="none" stroke="#1b2238" stroke-width="30" stroke-linecap="round"/>` +
    `<path d="M70 120 C170 40 260 150 360 90 S480 60 500 70" fill="none" stroke="#ff9a3c" stroke-width="20" stroke-linecap="round"/>` +
    `<path d="M70 120 C170 40 260 150 360 90 S480 60 500 70" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5" transform="translate(0 -4)"/>` +
    m(110, 38, '#ff4d2e', '#b02a12', 'a') + m(230, 66, '#ffc21a', '#b58100', 'b') + m(400, 30, '#2ecc71', '#14814a', 'c') +
    `<text x="280" y="208" text-anchor="middle" font-size="84" fill="#fff" stroke="#1b2238" stroke-width="16" stroke-linejoin="round" paint-order="stroke">${GAME_NAME}</text>` +
    `<text x="280" y="208" text-anchor="middle" font-size="84" fill="#ffd23f">${GAME_NAME}</text></svg>`;
}
