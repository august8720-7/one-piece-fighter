import { describe, it, expect } from 'vitest';
import { Btn, FightSim, px } from '../../src/core';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { sanjiDef } from '../../src/characters/sanji/def';
import { FixedStep } from '../../src/render/FixedStep';
import { MotionPresentation, WalkPhase } from '../../src/render/motionPresentation';
import { currentAnimation } from '../../src/render/animations';
import { returnToSelection, cpuChallengeData } from '../../src/render/ui/fightNavigation';

const fixture = () => new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0, roundTime: -1 });
const walk = (ticks: number) => ({ frames: 4, fps: 10, loop: true, exposures: [0, 1, 2, 3].map(frame => ({ frame, ticks })) });

describe('animation and combat clocks', () => {
  it.each([60, 90, 120, 144, 165, 240])('keeps exactly 60 combat ticks per second at %i Hz', hz => {
    const clock = new FixedStep();
    let frames = 0;
    for (let i = 0; i < hz * 3; i++) {
      frames += clock.advance(1000 / hz);
      expect(clock.alpha).toBeGreaterThanOrEqual(0);
      expect(clock.alpha).toBeLessThan(1);
    }
    expect(frames).toBe(180);
    expect(clock.advance(Number.NaN)).toBe(0);
    expect(clock.advance(-1)).toBe(0);
    expect(clock.advance(1000)).toBe(5);
  });

  for (const def of [luffyDef, akainuDef, sanjiDef]) it(`${def.id} retains the current drawing when reversing either stride`, () => {
    const sim = fixture();
    const f = { ...sim.state.fighters[0], def };
    const table = { walk_fwd: walk(def === sanjiDef ? 8 : 6), walk_back: walk(8) };
    for (const direction of ['walk_fwd', 'walk_back'] as const) for (let i = 0; i < 4; i++) {
      const clock = new WalkPhase();
      f.state = direction;
      f.stateFrame = i * table[direction].exposures[0]!.ticks + 2;
      clock.step(f, 7, table);
      f.state = direction === 'walk_fwd' ? 'walk_back' : 'walk_fwd';
      f.stateFrame = 0;
      clock.step(f, 8, table);
      expect(currentAnimation(sim, f, table, clock.pose(f)).index).toBe(3 - i);
      const current = clock.pose(f);
      clock.step(f, 8, table);
      expect(clock.pose(f)).toEqual(current);
      f.state = 'attack';
      clock.step(f, 9, table);
      expect(clock.pose(f)).toBeUndefined();
    }
  });

  it('keeps the moving side smooth during an attack, including a slow-motion KO fall', () => {
    const sim = fixture(), motion = new MotionPresentation();
    const w = sim.state, [walker, striker] = w.fighters;
    walker.state = 'walk_fwd'; striker.state = 'attack';
    for (const phase of ['fight', 'round_end'] as const) {
      w.phase = phase;
      if (phase === 'round_end') walker.state = 'ko';
      const x = walker.x;
      motion.capture(w);
      w.frame++; walker.x += px(4);
      const visual = motion.sample(w, 0.25);
      expect(visual.fighters[0].x).toBe(x + px(1));
      expect(visual.fighters[1]).toBe(striker);
      expect(walker.x).toBe(x + px(4));
    }
  });
  it('interpolates both positions and camera without mutating physics, and snaps on contact', () => {
    const sim = fixture(), track = new MotionPresentation();
    sim.step({ p1: Btn.Right, p2: 0 });
    const x = sim.state.fighters[0].x, camera = sim.state.cameraX;
    track.capture(sim.state);
    sim.step({ p1: Btn.Right, p2: 0 });
    const current = sim.state;
    const actual = current.fighters[0].x;
    const middle = track.sample(current, 0.5);
    expect(middle.fighters[0].x).toBe((x + actual) / 2);
    expect(middle.cameraX).toBe((camera + current.cameraX) / 2);
    expect(sim.state.fighters[0].x).toBe(actual);
    current.fighters[1].hitstop = 5;
    expect(track.sample(current, 0.5)).toBe(current);
    current.fighters[1].hitstop = 0;
    current.fighters[0].x += px(50);
    expect(track.sample(current, 0.5)).toBe(current);
    track.reset();
    expect(track.sample(current, 0.5)).toBe(current);
  });

  it('restores the selected opponent and mode after a drill, without carrying practice into CPU', () => {
    const entry = { p1: 'sanji', p2: 'luffy', mode: 'training' as const, rolePractice: 'sanji.combo',
      practiceOrigin: { p2: 'akainu', mode: 'cpu' as const, difficulty: 'hard' as const, tutorial: false, controlModes: ['simple', 'simple'] as const } };
    expect(returnToSelection(entry)).toEqual({ p1: 'sanji', ...entry.practiceOrigin });
    expect(cpuChallengeData(entry)).toEqual({ p1: 'sanji', p2: 'luffy', mode: 'cpu', difficulty: 'normal' });
  });
});
