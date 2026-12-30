import type Phaser from 'phaser';
import type { FightSim } from '@core/index';
import { UI_SCALE } from '../screen';
import { IMPACT_COLORS, PrimList, type ImpactFeel } from './impactFeel';
import { MOVE_PRESENTATIONS } from './movePresentation';
import { swingTrail } from './motionFlow';
import { sanjiFootFirePresentation } from './sanjiFootFireFx1019';
import { proceduralMoveStyle1021 } from './proceduralProjectileFx1021';
import { kizaruFootLightApplies1023 } from './kizaruFootLight1021';
import { ZORO_ASURA1021 } from './zoroAsuraFx1021';

/** True when a move already has its own authored swing effect; the generic trail then stays out. */
export function ownsSwing(characterId: string, moveId: string): boolean {
  return !!MOVE_PRESENTATIONS[characterId]?.[moveId] || !!sanjiFootFirePresentation(characterId, moveId)
    || !!proceduralMoveStyle1021(characterId, moveId) || kizaruFootLightApplies1023(characterId, moveId)
    || (characterId === ZORO_ASURA1021.characterId && moveId === ZORO_ASURA1021.moveId)
    || (characterId === 'zoro' && moveId === 'sp_dragon_twister');
}

/** The single Graphics behind every generic overlay: contact marks, footwork dust and swing trails. */
export class ImpactLayer {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly prims = new PrimList();

  constructor(scene: Phaser.Scene, worldLayer?: Phaser.GameObjects.Container) {
    this.gfx = scene.add.graphics().setDepth(62);
    this.floor = scene.add.graphics().setDepth(7);
    worldLayer?.add(this.floor);
    worldLayer?.add(this.gfx);
  }

  /** Number of primitives painted by the last draw, for diagnostics and tests. */
  get painted(): number { return this.prims.count; }

  draw(feel: ImpactFeel, sim: FightSim, sx: (x: number) => number, sy: (y: number) => number, reduced: boolean, movingEdges = false): void {
    const list = this.prims;
    list.clear();
    // Contact marks claim the budget first; trails are the first thing a crowded frame gives up.
    feel.emit(list, sx, sy, UI_SCALE, reduced);
    if (!reduced) for (const f of sim.state.fighters) {
      const move = sim.move(f), frame = sim.currentFrame(f);
      // Never stack a second glow on a move that brings its own effect.
      if (!move || !frame?.hitboxes?.length || move.reflect || move.throwData || ownsSwing(f.def.id, move.id)) continue;
      if (movingEdges && !(move.type === 'normal' && move.damage < 40)) continue;
      swingTrail(list, f, move, sx(f.x), sy(f.y), UI_SCALE);
    }
    this.floor.clear();
    this.gfx.clear();
    for (let i = 0; i < list.count; i++) {
      const p = list.items[i]!;
      // The ink underlay must not dull the centre of the new bright flash.
      const underlay=movingEdges&&!reduced&&p.kind==='disc'&&p.color===IMPACT_COLORS.ink;
      const g = p.floor||underlay ? this.floor : this.gfx;
      switch (p.kind) {
        case 'disc': g.fillStyle(p.color, p.alpha).fillCircle(p.x, p.y, p.r); break;
        case 'ring': g.lineStyle(p.w, p.color, p.alpha).strokeCircle(p.x, p.y, p.r); break;
        case 'line': g.lineStyle(p.w, p.color, p.alpha).lineBetween(p.x, p.y, p.x2, p.y2); break;
        case 'tri': g.fillStyle(p.color, p.alpha).fillTriangle(p.x, p.y, p.x2, p.y2, p.x3, p.y3); break;
        default:
          g.lineStyle(p.w, p.color, p.alpha).beginPath();
          g.arc(p.x, p.y, p.r, p.a0, p.a1, p.a1 < p.a0);
          g.strokePath();
      }
    }
  }
}
