/*
 * The game's name, its logo and its guide's face, kept in one place. The owner chose (2026-12-18) a robot guide whose
 * head is a marble that looks like the Earth ("A2"), Marblebot, and the game's name Marblebot 3000 (his choice); the game's world is its home planet.
 * Challenge mode's guide (guide.ts) and the splash screen both draw from here.
 */

/** The game's name as players see it. */
export const GAME_NAME = 'Marblebot 3000';

/** Gradient, clip and drawing ids are prefixed so several copies on one page do not clash. */
function earthHead(k: string): string {
  return `<defs>
    <radialGradient id="${k}-sea" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#7fd0ff"/><stop offset=".6" stop-color="#2f8fe8"/><stop offset="1" stop-color="#14508f"/></radialGradient>
    <radialGradient id="${k}-shine" cx=".5" cy=".5" r=".5"><stop offset=".75" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#bfe6ff" stop-opacity=".55"/></radialGradient>
    <clipPath id="${k}-clip"><circle cx="100" cy="62" r="49"/></clipPath></defs>
  <g clip-path="url(#${k}-clip)"><circle cx="100" cy="62" r="52" fill="url(#${k}-sea)"/>
    <path d="M48 30C62 18 84 22 88 36C92 48 78 50 80 62C82 74 68 84 58 78C50 70 56 60 48 54C40 48 40 38 48 30Z" fill="#4cc46a" stroke="#2c8a45" stroke-width="2"/>
    <path d="M60 38C66 34 72 38 70 44C66 48 60 46 60 38Z" fill="#c9a66b"/>
    <path d="M112 50C122 40 140 44 146 56C150 66 144 78 136 84C128 92 132 104 122 108C114 110 116 96 110 88C104 80 104 60 112 50Z" fill="#4cc46a" stroke="#2c8a45" stroke-width="2"/>
    <path d="M120 62C126 58 132 62 130 70C126 74 120 70 120 62Z" fill="#c9a66b"/>
    <path d="M78 100C88 96 98 102 96 112C90 118 80 116 78 100Z" fill="#4cc46a" stroke="#2c8a45" stroke-width="2"/>
    <path d="M84 12C96 8 112 10 118 16C104 20 92 18 84 12Z" fill="#fff"/>
    <path d="M54 92C70 84 86 90 100 86M104 30C118 24 134 30 142 38" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/></g>
  <ellipse cx="82" cy="64" rx="13" ry="16" fill="#fff" stroke="#1b2238" stroke-width="4"/><ellipse cx="118" cy="64" rx="13" ry="16" fill="#fff" stroke="#1b2238" stroke-width="4"/>
  <circle cx="85" cy="68" r="7" fill="#1b2238"/><circle cx="121" cy="68" r="7" fill="#1b2238"/><circle cx="87" cy="65" r="2.5" fill="#fff"/><circle cx="123" cy="65" r="2.5" fill="#fff"/>
  <path d="M86 90Q100 101 114 90" fill="#ff6b6b" stroke="#1b2238" stroke-width="4.5" stroke-linejoin="round"/>
  <circle cx="100" cy="62" r="52" fill="url(#${k}-shine)" stroke="#1b2238" stroke-width="6"/>
  <ellipse cx="74" cy="28" rx="18" ry="8" fill="#fff" opacity=".85" transform="rotate(-30 74 28)"/>`;
}

/** Marblebot's body (yellow, a marble track on its chest, wheels), under a head drawn at (100, 62). */
function botBody(k: string): string {
  return `<defs><radialGradient id="${k}-red" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".18" stop-color="#ff8a70"/><stop offset=".7" stop-color="#ff4d2e"/><stop offset="1" stop-color="#b02a12"/></radialGradient>
    <radialGradient id="${k}-green" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".18" stop-color="#8ff0b4"/><stop offset=".7" stop-color="#2ecc71"/><stop offset="1" stop-color="#14814a"/></radialGradient></defs>
  <ellipse cx="100" cy="226" rx="58" ry="8" fill="#1b2238" opacity=".15"/>
  <rect x="86" y="104" width="28" height="16" rx="4" fill="#566078" stroke="#1b2238" stroke-width="5"/>
  <path d="M58 136Q30 130 24 104" fill="none" stroke="#1b2238" stroke-width="9" stroke-linecap="round"/>
  <path d="M24 104l-8-10M24 104l10-10" stroke="#1b2238" stroke-width="7" stroke-linecap="round"/>
  <path d="M142 140Q168 150 172 172" fill="none" stroke="#1b2238" stroke-width="9" stroke-linecap="round"/>
  <circle cx="173" cy="178" r="11" fill="url(#${k}-red)" stroke="#1b2238" stroke-width="3.5"/>
  <rect x="54" y="116" width="92" height="84" rx="22" fill="#ffd23f" stroke="#1b2238" stroke-width="6"/>
  <path d="M70 136C90 136 96 160 110 160S128 176 132 184" fill="none" stroke="#1b2238" stroke-width="12" stroke-linecap="round"/>
  <path d="M70 136C90 136 96 160 110 160S128 176 132 184" fill="none" stroke="#ff9a3c" stroke-width="6" stroke-linecap="round"/>
  <circle cx="76" cy="134" r="6" fill="url(#${k}-green)" stroke="#1b2238" stroke-width="2.5"/>
  <text x="100" y="196" text-anchor="middle" font-size="13" fill="#1b2238" style="font-family:var(--display)">3000</text>
  <rect x="62" y="198" width="76" height="18" rx="9" fill="#566078" stroke="#1b2238" stroke-width="5"/>
  <circle cx="76" cy="217" r="9" fill="#2a3358" stroke="#1b2238" stroke-width="4"/><circle cx="100" cy="217" r="9" fill="#2a3358" stroke="#1b2238" stroke-width="4"/><circle cx="124" cy="217" r="9" fill="#2a3358" stroke="#1b2238" stroke-width="4"/>`;
}

let made = 0;
/** Marblebot's face alone (its Earth marble head), as a whole SVG with class `face`. */
export function botFaceSvg(): string {
  return `<svg class="face" viewBox="46 8 108 108" aria-hidden="true">${earthHead('bf' + made++)}</svg>`;
}
/** Marblebot, head to wheels, waving. */
export function botSvg(cls = 'bot'): string {
  const k = 'bb' + made++;
  return `<svg class="${cls}" viewBox="0 0 200 236" aria-hidden="true">${botBody(k)}${earthHead(k)}</svg>`;
}

/** The logo: Marblebot waving beside the name, "Marblebot" over a yellow "3000". */
export function logoSvg(): string {
  const k = 'lg' + made++;
  const word = (t: string, y: number, size: number, fill: string) =>
    `<text x="370" y="${y}" text-anchor="middle" font-size="${size}" fill="#fff" stroke="#1b2238" stroke-width="15" stroke-linejoin="round" paint-order="stroke">${t}</text>` +
    `<text x="370" y="${y}" text-anchor="middle" font-size="${size}" fill="${fill}">${t}</text>`;
  return `<svg class="logo" viewBox="0 0 560 250" role="img" aria-label="${GAME_NAME}">` +
    `<g transform="translate(20 18) scale(.86)">${botBody(k)}${earthHead(k)}</g>` +
    word('Marblebot', 110, 76, '#2f9bff') + word('3000', 190, 72, '#ffd23f') + `</svg>`;
}

/** A shiny marble, as an SVG fragment in a 100 by 100 box. `id` keeps gradient ids apart when several are drawn. */
export function marbleSvg(id: string, color = '#2f9bff', dark = '#1257a8'): string {
  return `<defs><radialGradient id="${id}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".2" stop-color="${color}" stop-opacity=".75"/>` +
    `<stop offset=".7" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>` +
    `<circle cx="50" cy="50" r="44" fill="url(#${id})" stroke="#1b2238" stroke-width="6"/>`;
}
