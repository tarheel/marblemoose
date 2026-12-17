import { SettingsPanel } from './settingsPanel';
import { MAPS, MapId, Terrain, makeTerrain, defaultSeed } from './core/terrain';

/** A small drawing for each map's button. */
const ICON: Record<MapId, string> = {
  flat: '<path d="M4 34h48" class="ln"/><path d="M4 34h48v10H4z" class="soil"/>',
  hills: '<path d="M4 36c8-14 14-14 20-4s12 10 16-2 8-12 12-4v18H4z" class="soil"/><path d="M4 36c8-14 14-14 20-4s12 10 16-2 8-12 12-4" class="ln"/>',
  island: '<path d="M4 38h48v8H4z" class="wtr"/><path d="M10 38c4-14 10-18 18-18s14 6 18 18z" class="soil"/><path d="M10 38c4-14 10-18 18-18s14 6 18 18" class="ln"/><path d="M48 38c1-3 3-4 5-4" class="ln"/>',
  mountain: '<path d="M4 46l18-32 8 10 6-6 16 28z" class="rock"/><path d="M17 23l5-9 5 7-3 2-3-2-2 3z" class="snw"/><path d="M34 42h16v4H34z" class="wtr"/><path d="M4 46l18-32 8 10 6-6 16 28" class="ln"/>',
  canyon: '<path d="M4 22h14l4 6 2 12h8l2-12 4-6h14v24H4z" class="rock"/><path d="M24 40h8v6h-8z" class="wtr"/><path d="M4 22h14l4 6 2 12h8l2-12 4-6h14" class="ln"/>',
};
const DICE = '<rect x="7" y="7" width="42" height="42" rx="9" class="die"/><circle cx="18" cy="18" r="4"/><circle cx="28" cy="28" r="4"/><circle cx="38" cy="38" r="4"/><circle cx="38" cy="18" r="4"/><circle cx="18" cy="38" r="4"/>';

/**
 * The Land section of Settings: a button per map, and a dice button that makes another land of the same kind. Choosing
 * either with more than the start piece built asks first (the button says "Sure?" for a moment, as Clear does), then
 * starts a new run on that ground.
 */
export function landSection(panel: SettingsPanel, now: () => Terrain, built: () => boolean, choose: (t: Terrain) => void) {
  const box = panel.section('land', 'Land');
  const row = document.createElement('div'); row.className = 'choices land'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Land');
  box.appendChild(row);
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
  const button = (svg: string, label: string, id: string) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toy choice'; b.dataset.id = id; b.dataset.label = label;
    b.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${svg}</svg><span></span>`;
    b.querySelector('span')!.textContent = label;
    row.appendChild(b); buttons.push(b);
    return b;
  };
  for (const m of MAPS) {
    const b = button(ICON[m.id], m.name, m.id);
    // The map already showing, on its own seed, is left alone.
    b.addEventListener('click', () => { const t = now(); if (t.id !== m.id || t.seed !== defaultSeed(m.id)) confirm(b, () => choose(makeTerrain(m.id, defaultSeed(m.id)))); });
  }
  const dice = button(DICE, 'Another', 'dice');
  dice.setAttribute('aria-label', 'Another land like this one');
  dice.addEventListener('click', () => {
    const t = now();
    if (!t.grid) return;
    confirm(dice, () => { let seed = t.seed; while (seed === t.seed) seed = Math.floor(Math.random() * 1e6); choose(makeTerrain(t.id, seed)); });
  });
  /** Marks the current map, and shows the dice only for a map with shapes. */
  const refresh = () => {
    settle();
    const t = now();
    for (const b of buttons) if (b !== dice) b.setAttribute('aria-pressed', String(b.dataset.id === t.id));
    dice.hidden = !t.grid;
    dice.title = t.grid ? `Land number ${t.seed}` : '';
  };
  refresh();
  return refresh;
}
