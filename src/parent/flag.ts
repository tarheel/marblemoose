/**
 * The parent corner is switched off for now (owner, 2026-12-24) and shows only with `?grownups` (or `?debug`)
 * in the page address. While it is off, sign-in and the grown-ups account screen stay in Settings, Players.
 */
export function parentCornerOn(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  return q.has('grownups') || q.has('debug');
}
