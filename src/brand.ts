/*
 * The game's name, and its logo, kept in one place. The owner chose (2026-12-18) a robot guide whose
 * head is a marble that looks like the Earth ("A2"), Marblebot, and the game's name Marblebot 3000 (his choice); the game's world is its home planet. Its face in speech
 * bubbles and cards is botFace.ts.
 */

/** The game's name as players see it. */
export const GAME_NAME = 'Marblebot 3000';

/**
 * The logo: Marblebot waving beside the name (a picture of the 3D robot itself; owner, 2026-12-21: the drawn one looked
 * goofy; made by tools/dev/shots/bot_portrait.cjs), "Marblebot" over a yellow "3000".
 */
export function logoSvg(): string {
  const bot = `${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}bot/marblebot.webp`;
  const word = (t: string, y: number, size: number, fill: string) =>
    `<text x="370" y="${y}" text-anchor="middle" font-size="${size}" fill="#fff" stroke="#1b2238" stroke-width="15" stroke-linejoin="round" paint-order="stroke">${t}</text>` +
    `<text x="370" y="${y}" text-anchor="middle" font-size="${size}" fill="${fill}">${t}</text>`;
  return `<svg class="logo" viewBox="0 0 560 250" role="img" aria-label="${GAME_NAME}">` +
    `<image href="${bot}" x="2" y="2" width="186" height="246"/>` +
    word('Marblebot', 110, 76, '#2f9bff') + word('3000', 190, 72, '#ffd23f') + `</svg>`;
}

/** A shiny marble, as an SVG fragment in a 100 by 100 box. `id` keeps gradient ids apart when several are drawn. */
export function marbleSvg(id: string, color = '#2f9bff', dark = '#1257a8'): string {
  return `<defs><radialGradient id="${id}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".2" stop-color="${color}" stop-opacity=".75"/>` +
    `<stop offset=".7" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>` +
    `<circle cx="50" cy="50" r="44" fill="url(#${id})" stroke="#1b2238" stroke-width="6"/>`;
}
