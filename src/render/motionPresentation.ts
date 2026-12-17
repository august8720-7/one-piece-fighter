import { SUBPIXEL, type FighterState, type WorldState } from '@core/index';
import type { AnimationOverride, AnimTable } from './animations';

type Direction = 'walk_fwd' | 'walk_back';
// In the seven shipped atlases, forward frame i and backward frame 3-i reference the same crop.
const reverseWalk = new Set(['luffy', 'akainu', 'sanji', 'aokiji', 'shanks', 'labubu', 'twinkle']);

/** Keep the planted foot on screen when a step changes direction. Advance only on real simulation ticks. */
export class WalkPhase {
  private last: { direction: Direction; tick: number; duration: number; facing: number; frame: number } | null = null;
  reset(): void { this.last = null; }

  step(f: FighterState, frame: number, table: AnimTable): void {
    const direction = f.state;
    if ((direction !== 'walk_fwd' && direction !== 'walk_back') || f.form || !reverseWalk.has(f.def.id)) return this.reset();
    const exposures = table[direction]?.exposures;
    const duration = exposures?.[0]?.ticks;
    if (!duration || exposures?.length !== 4 || !exposures.every((item, i) => item.frame === i && item.ticks === duration)) return this.reset();
    const previous = this.last;
    let tick = f.stateFrame;
    if (previous && previous.frame === frame) return;
    if (previous && previous.frame + 1 === frame && previous.facing === f.facing) {
      if (previous.direction === direction) tick = previous.tick + (f.hitstop ? 0 : 1);
      else {
        const pose = Math.floor(previous.tick / previous.duration) % 4;
        const portion = (previous.tick % previous.duration) / previous.duration;
        tick = (3 - pose) * duration + Math.floor(portion * duration);
      }
    }
    this.last = { direction, tick: tick % (4 * duration), duration, facing: f.facing, frame };
  }

  pose(f: FighterState): AnimationOverride | undefined {
    return this.last && f.state === this.last.direction ? { anim: this.last.direction, stateFrame: this.last.tick } : undefined;
  }
}

const mobile = new Set(['idle', 'walk_fwd', 'walk_back', 'dash', 'backdash', 'roll_fwd', 'roll_back',
  'jump_fwd', 'jump_back', 'jump_neutral', 'crouch', 'hit_air']);
const root = (f: FighterState) => ({ x: f.x, y: f.y, facing: f.facing, form: f.form, state: f.state, stop: f.hitstop });
const snapshot = (w: WorldState) => ({
  frame: w.frame, round: w.round, phase: w.phase, cameraX: w.cameraX,
  fighters: [root(w.fighters[0]), root(w.fighters[1])] as const,
  projectiles: w.projectiles.map(({ id, x, y, owner }) => ({ id, x, y, owner })),
});

/** Interpolate translations only. Poses, collisions and all gameplay remain on the current 60 Hz step. */
export class MotionPresentation {
  private previous: ReturnType<typeof snapshot> | null = null;
  readonly walks = [new WalkPhase(), new WalkPhase()] as const;

  reset(): void {
    this.previous = null;
    for (const walk of this.walks) walk.reset();
  }

  capture(w: WorldState): void { this.previous = snapshot(w); }

  sample(w: WorldState, alpha: number): WorldState {
    const old = this.previous;
    if (!old || old.frame + 1 !== w.frame || old.phase !== 'fight' || w.phase !== 'fight' || old.round !== w.round
      || !Number.isFinite(alpha) || alpha < 0 || alpha >= 1) return w;
    // Preserve the very first movement tick and exact hits, jumps, drops, turns and releases.
    if (w.fighters.some((f, side) => {
      const prev = old.fighters[side]!;
      return f.justHit || f.justBlocked || f.hitstop > 0 || prev.stop > 0 || f.state !== prev.state
        || f.facing !== prev.facing || f.form !== prev.form || !mobile.has(f.state)
        || Math.abs(f.x - prev.x) > 20 * SUBPIXEL || Math.abs(f.y - prev.y) > 20 * SUBPIXEL;
    })) return w;
    if (w.projectiles.length !== old.projectiles.length || w.projectiles.some((p, i) => {
      const prev = old.projectiles[i]!;
      return prev.id !== p.id || prev.owner !== p.owner;
    })) return w;
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const move = <T extends { x: number; y: number }>(now: T, before: { x: number; y: number }): T =>
      now.x === before.x && now.y === before.y ? now :
        { ...now, x: lerp(before.x, now.x), y: lerp(before.y, now.y) };
    return {
      ...w, cameraX: lerp(old.cameraX, w.cameraX),
      fighters: [move(w.fighters[0], old.fighters[0]), move(w.fighters[1], old.fighters[1])],
      projectiles: w.projectiles.map((p, i) => move(p, old.projectiles[i]!)),
    };
  }
}
