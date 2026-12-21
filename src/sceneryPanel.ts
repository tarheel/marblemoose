import { SettingsPanel } from './settingsPanel';
import { SKINS, SkinId } from './core/scenery';

/** A small drawing for each skin's button: its sky, its ground, and one of its props. */
const ICON: Record<SkinId, string> = {
  meadow: '<rect width="56" height="56" rx="8" fill="#8fd0ff"/><path d="M0 40h56v16H0z" fill="#5cbf70"/><path d="M19 40v-9" stroke="#8a5a3b" stroke-width="4"/><circle cx="19" cy="25" r="9" fill="#3f9d48"/><path d="M40 41l7-19 7 19z" fill="#2f8a4a"/>',
  desert: '<rect width="56" height="56" rx="8" fill="#ffd9a8"/><path d="M0 42h56v14H0z" fill="#e6c38a"/><path d="M40 42V26h10v4h-4v12z" fill="#c0643f"/><path d="M20 43V20" stroke="#4f9a52" stroke-width="6" stroke-linecap="round"/><path d="M12 28v5h8M28 25v6h-8" stroke="#4f9a52" stroke-width="4" fill="none" stroke-linecap="round"/>',
  snow: '<rect width="56" height="56" rx="8" fill="#cfe3f4"/><path d="M0 42h56v14H0z" fill="#f4f8ff"/><path d="M13 42l8-22 8 22z" fill="#2a6b4a"/><path d="M17 31l4-11 4 11z" fill="#fff"/><circle cx="40" cy="38" r="7" fill="#fff" stroke="#bcd" stroke-width="1"/><circle cx="40" cy="27" r="5" fill="#fff" stroke="#bcd" stroke-width="1"/><path d="M40 27l5 1-5 1z" fill="#ff8a2a"/>',
  moon: '<rect width="56" height="56" rx="8" fill="#0b0e1a"/><circle cx="12" cy="10" r="1.5" fill="#fff"/><circle cx="30" cy="16" r="1.2" fill="#fff"/><circle cx="47" cy="8" r="1.5" fill="#fff"/><path d="M0 40h56v16H0z" fill="#9a9ea8"/><ellipse cx="18" cy="47" rx="10" ry="3.5" fill="#6c7079" stroke="#b7bac2" stroke-width="2"/><path d="M36 38h12l-2-8h-8z" fill="#e0b040"/><path d="M37 38l-3 5M47 38l3 5" stroke="#ccd" stroke-width="2"/>',
  jupiter: '<rect width="56" height="56" rx="8" fill="#2a3150"/><circle cx="44" cy="11" r="2" fill="#fff6e6"/><path d="M0 30h56v26H0z" fill="#e6d3b0"/><path d="M0 34h56v5H0z" fill="#c68a5c"/><path d="M0 44h56v4H0z" fill="#a8613a"/><ellipse cx="20" cy="41" rx="7" ry="3" fill="#c0502e"/><path d="M33 31q0-9 7-9t7 9z" fill="#fbf8f0"/>',
  candy: '<rect width="56" height="56" rx="8" fill="#ffd6ec"/><path d="M0 42h56v14H0z" fill="#aeeccb"/><path d="M18 44V24" stroke="#fff" stroke-width="3"/><circle cx="18" cy="20" r="9" fill="#ff5fa2"/><path d="M18 20m-5 0a5 5 0 1 1 5 5" stroke="#fff" stroke-width="2.5" fill="none"/><path d="M34 44q0-12 7-12t7 12z" fill="#6fdc7a"/>',
};

/**
 * The Scenery section of Settings: one button per skin. A skin is only a look (sky, ground colors, props), kept on the
 * device: choosing one changes it at once and leaves the run alone.
 */
export function scenerySection(panel: SettingsPanel, current: SkinId, choose: (id: SkinId) => void) {
  const box = panel.section('scenery', 'Scenery');
  const row = document.createElement('div'); row.className = 'choices scenery'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Scenery');
  row.style.setProperty('--cols', String(SKINS.length <= 6 ? SKINS.length : Math.ceil(SKINS.length / 2)));
  box.appendChild(row);
  const mark = (id: string) => row.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  for (const s of SKINS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toy choice'; b.dataset.id = s.id;
    b.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${ICON[s.id]}</svg><span></span>`;
    b.querySelector('span')!.textContent = s.name;
    b.addEventListener('click', () => { mark(s.id); choose(s.id); });
    row.appendChild(b);
  }
  mark(current);
}
