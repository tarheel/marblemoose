/** Makes a creature by its kind, and says where each is met (docs/handoffs/CREATURES.md). */
import { Creature, type CreatureKind, type Host } from './creature';
export type { Creature, CreatureKind, CreatureDid } from './creature';
import { CraterBeast, GiantCat, GummyBear, IceCrab, Mossback, RivalRobot, Serpent, StormJelly } from './kinds';

/** The creatures in the picker's order; `skin`: the only scene it lives in (none: every scene). */
export const CREATURES: { id: CreatureKind; name: string; icon: string; skin?: string }[] = [
  { id: 'mossback', name: 'Moss giant', icon: '🪨', skin: 'meadow' },
  { id: 'icecrab', name: 'Ice crab', icon: '🦀', skin: 'snow' },
  { id: 'serpent', name: 'Sand serpent', icon: '🐍', skin: 'desert' },
  { id: 'crater', name: 'Crater beast', icon: '🐙', skin: 'moon' },
  { id: 'jelly', name: 'Storm jellyfish', icon: '🪼', skin: 'jupiter' },
  { id: 'gummy', name: 'Gummy bear', icon: '🧸', skin: 'candy' },
  { id: 'cat', name: 'Giant cat', icon: '🐈' },
  { id: 'robot', name: 'Rival robot', icon: '🤖' },
];
export const creatureAt = (id: string) => CREATURES.find(c => c.id === id);
export function makeCreature(kind: CreatureKind, host: Host, aim: number): Creature {
  switch (kind) {
    case 'mossback': return new Mossback(host, aim); case 'icecrab': return new IceCrab(host, aim); case 'serpent': return new Serpent(host, aim); case 'crater': return new CraterBeast(host, aim);
    case 'jelly': return new StormJelly(host, aim); case 'gummy': return new GummyBear(host, aim); case 'cat': return new GiantCat(host, aim); case 'robot': return new RivalRobot(host, aim);
  }
}
