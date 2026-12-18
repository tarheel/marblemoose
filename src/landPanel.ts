import { SettingsPanel } from './settingsPanel';
import { MAPS, MapId, Terrain, makeTerrain, defaultSeed, roll } from './core/terrain';

/** A small drawing for each map's button. */
const ICON: Record<MapId, string> = {
  flat: '<path d="M4 34h48" class="ln"/><path d="M4 34h48v10H4z" class="soil"/>',
  hills: '<path d="M4 36c8-14 14-14 20-4s12 10 16-2 8-12 12-4v18H4z" class="soil"/><path d="M4 36c8-14 14-14 20-4s12 10 16-2 8-12 12-4" class="ln"/>',
  island: '<path d="M4 38h48v8H4z" class="wtr"/><path d="M10 38c4-14 10-18 18-18s14 6 18 18z" class="soil"/><path d="M10 38c4-14 10-18 18-18s14 6 18 18" class="ln"/><path d="M48 38c1-3 3-4 5-4" class="ln"/>',
  mountain: '<path d="M4 46l18-32 8 10 6-6 16 28z" class="rock"/><path d="M17 23l5-9 5 7-3 2-3-2-2 3z" class="snw"/><path d="M34 42h16v4H34z" class="wtr"/><path d="M4 46l18-32 8 10 6-6 16 28" class="ln"/>',
  summit: '<path d="M4 46l24-26 24 26z" class="rock"/><path d="M14 35l14-15 14 15-4 3-3-3-4 4-3-4-4 4-3-4-4 3z" class="snw"/><path d="M40 43h12v3H40z" class="wtr"/><path d="M4 46l24-26 24 26" class="ln"/><path d="M28 19V5" class="ln"/><path d="M29 5l12 4-12 4z" class="flag"/>',
  canyon: '<path d="M4 22h14l4 6 2 12h8l2-12 4-6h14v24H4z" class="rock"/><path d="M24 40h8v6h-8z" class="wtr"/><path d="M4 22h14l4 6 2 12h8l2-12 4-6h14" class="ln"/>',
};
const DICE = '<rect x="7" y="7" width="42" height="42" rx="9" class="die"/><circle cx="18" cy="18" r="4"/><circle cx="28" cy="28" r="4"/><circle cx="38" cy="38" r="4"/><circle cx="38" cy="18" r="4"/><circle cx="18" cy="38" r="4"/>';

/**
 * The Terrain section of Settings: a button per map and, in a row of its own, a "New layout" dice button that keeps
 * the terrain and makes another layout of it. Choosing
 * either with more than the start piece built asks first (the button says "Sure?" for a moment, as Clear does), then
 * starts a new run on that ground.
 */
export function landSection(panel: SettingsPanel, now: () => Terrain, built: () => boolean, choose: (t: Terrain) => void) {
  const box = panel.section('land', 'Terrain');
  const row = document.createElement('div'); row.className = 'choices land'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Terrain');
  box.appendChild(row);
  // The dice sits in a row of its own, apart from the terrain buttons: it keeps the terrain and makes a new layout of it.
  const more = document.createElement('div'); more.className = 'land relayout-row'; more.setAttribute('role', 'group'); more.setAttribute('aria-label', 'New layout');
  box.appendChild(more);
  const buttons: HTMLButtonElement[] = [];
  let asking: HTMLButtonElement | null = null, timer = 0;
  const labelOf = (b: HTMLButtonElement) => b.dataset.label!;
  const settle = () => { if (asking) { asking.classList.remove('ask'); asking.querySelector('span')!.textContent = labelOf(asking); asking = null; } clearTimeout(timer); };
  /** Runs `go` now, or on a second tap if the run would be lost. */
  const confirm = (b: HTMLButtonElement, go: () => void) => {
    if (built() && asking !== b) {
      settle(); asking = b; b.classList.add('ask'); b.querySelector('span')!.textContent = 'Sure? New run';
      timer = window.setTimeout(settle, 2500);
      return;
    }
    settle(); go();
  };
  const button = (svg: string, label: string, id: string, into: HTMLElement = row) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toy choice'; b.dataset.id = id; b.dataset.label = label;
    b.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${svg}</svg><span></span>`;
    b.querySelector('span')!.textContent = label;
    into.appendChild(b); buttons.push(b);
    return b;
  };
  // Hidden maps (the old Mountain) still load from saves but are not offered; on one, no terrain button is pressed.
  for (const m of MAPS.filter(m => !m.hidden)) {
    const b = button(ICON[m.id], m.name, m.id);
    // The map already showing, on its own seed, is left alone.
    b.addEventListener('click', () => { const t = now(); if (t.id !== m.id || t.seed !== defaultSeed(m.id)) confirm(b, () => choose(makeTerrain(m.id, defaultSeed(m.id)))); });
  }
  const dice = button(DICE, 'New layout', 'dice', more);
  dice.className = 'toy relayout';   // a slim dashed pill, not a tile: it is an action on the chosen terrain, not another terrain
  dice.setAttribute('aria-label', 'New layout of this terrain');
  dice.addEventListener('click', () => {
    const t = now();
    if (!t.grid) return;
    confirm(dice, () => choose(roll(t.id, t.seed)));   // only roomy lands: see roomy() in terrain.ts
  });
  /** Marks the current map, and shows the dice only for a map with shapes. */
  const refresh = () => {
    settle();
    const t = now();
    for (const b of buttons) if (b !== dice) b.setAttribute('aria-pressed', String(b.dataset.id === t.id));
    dice.hidden = !t.grid; more.hidden = !t.grid;
    dice.title = t.grid ? `Layout number ${t.seed}` : '';
  };
  refresh();
  return refresh;
}
