/** A turn about the upright by `turn`, then a tip about its own x by `tip`, as a quaternion (for `Held.turn`). */
export function turned(turn: number, tip: number): [number, number, number, number] {
  const a = Math.sin(turn / 2), b = Math.cos(turn / 2), c = Math.sin(tip / 2), d = Math.cos(tip / 2);
  return [b * c, a * d, -a * c, b * d];
}
