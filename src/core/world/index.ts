/** Starts a world disaster (list.ts has their list and where they happen). */
import type { Run } from '../run';
import type { Disaster } from '../disasters';
import type { WorldKind } from './list';
import { ufo } from './ufo';
import { avalanche } from './avalanche';
import { sandstorm } from './sandstorm';
import { redStorm } from './redstorm';
import { sinkhole } from './sinkhole';

export function startWorld(kind: WorldKind, run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): Disaster {
  switch (kind) {
    case 'ufo': return ufo(run, random, broken, aim);
    case 'avalanche': return avalanche(run, random, broken, aim);
    case 'sandstorm': return sandstorm(run, random, broken, aim);
    case 'redstorm': return redStorm(run, random, broken, aim);
    case 'sinkhole': return sinkhole(run, random, broken, aim);
  }
}
