/** Draws the world disasters (core/world): each has its own view, made at the start so the warm-up prepares its shaders. */
import type { Disaster } from '../core/disasters';
import type { WorldEvent } from '../core/world/list';
import type { Stage, WorldView } from './stage';
import { UfoView } from './ufo3d';
import { AvalancheView } from './avalanche3d';
import { SandstormView } from './sandstorm3d';
import { RedStormView } from './redstorm3d';
import { SinkholeView } from './sinkhole3d';

export class WorldViews {
  private views: WorldView[];
  constructor(stage: Stage) {
    this.views = [new UfoView(stage), new AvalancheView(stage), new SandstormView(stage), new RedStormView(stage), new SinkholeView(stage)];
  }
  handle(e: WorldEvent, d: Disaster | null) { for (const v of this.views) v.handle?.(e, d); }
  update(dt: number, d: Disaster | null) { for (const v of this.views) v.update(dt, d); }
  clear() { for (const v of this.views) v.clear(); }
  get dark() { return Math.max(...this.views.map(v => v.dark ?? 0)); }
  get shake() { return Math.max(...this.views.map(v => v.shake ?? 0)); }
}
