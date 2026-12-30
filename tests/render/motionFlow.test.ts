import { describe, expect, it } from 'vitest';
import { Btn, FightSim, STAGE_RIGHT, SUBPIXEL, px, type FighterState, type InputFrame } from '../../src/core';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { sanjiDef } from '../../src/characters/sanji/def';
import { IMPACT_COLORS, ImpactFeel, PRIM_BUDGET, PrimList, fighterAccent } from '../../src/render/fx/impactFeel';
import { MotionFlow, footworkCue, poseGhostLife, speedGhostDue, swingTrail, type FootCue, type Seen } from '../../src/render/fx/motionFlow';

const duel = (gap = 180, p1 = luffyDef) => {
  const sim = new FightSim({ p1, p2: akainuDef, seed: 1, introFrames: 0, roundTime: -1 });
  sim.training = { infiniteHp: true, infiniteMeter: true };
  sim.state.fighters[0].x = px(-gap / 2);
  sim.state.fighters[1].x = px(gap / 2);
  return sim;
};
const seen = (f: FighterState): Seen => ({ state: f.state, stateFrame: f.stateFrame, airborne: f.airborne, x: f.x, vx: f.vx, vy: f.vy, facing: f.facing });
/** Runs the real simulation and collects each footwork cue with the tick it appeared on. */
function cues(sim: FightSim, input: (tick: number) => InputFrame, ticks: number, player: 0 | 1 = 0): { tick: number; cue: FootCue }[] {
  const out = [];
  let before = seen(sim.state.fighters[player]);
  for (let tick = 0; tick < ticks; tick++) {
    sim.step(input(tick));
    const cue = footworkCue(before, sim.state.fighters[player]);
    if (cue) out.push({ tick, cue });
    before = seen(sim.state.fighters[player]);
  }
  return out;
}
const trail = (f: FighterState, moveId: string, unit = 1) => {
  const list = new PrimList();
  swingTrail(list, f, f.def.moves.find(move => move.id === moveId)!, 400, 460, unit);
  return list.items.slice(0, list.count).map(prim => ({ ...prim }));
};
const posed = (moveId: string, stateFrame: number, def = luffyDef, facing: 1 | -1 = 1): FighterState =>
  ({ ...duel(180, def).state.fighters[0], state: 'attack', moveId, stateFrame, facing });

describe('footwork cues from the real simulation', () => {
  it('kicks dust behind a run start and slides it forward on a hard stop, but not on a short tap', () => {
    const dash = (tick: number) => tick === 0 || tick >= 2 && tick < 22 ? Btn.Right : 0;
    const found = cues(duel(400), tick => ({ p1: dash(tick), p2: 0 }), 40);
    expect(found.map(item => item.cue.kind)).toEqual(['run', 'skid']);
    expect(found[0]!.cue.dirX).toBe(-1); expect(found[1]!.cue.dirX).toBe(1);
    expect(found[1]!.cue.size).toBeGreaterThan(found[0]!.cue.size);
    const tap = cues(duel(400), tick => ({ p1: tick === 0 || tick >= 2 && tick < 6 ? Btn.Right : 0, p2: 0 }), 20);
    expect(tap.map(item => item.cue.kind)).toEqual(['run']);
  });

  it('marks take-off and landing, with a heavier landing after a full jump than after a hop', () => {
    const jump = cues(duel(), tick => ({ p1: tick < 6 ? Btn.Up : 0, p2: 0 }), 70);
    expect(jump.map(item => item.cue.kind)).toEqual(['jump', 'land']);
    expect(jump[0]!.cue.y).toBe(0);
    const hop = cues(duel(), tick => ({ p1: tick < 1 ? Btn.Up : 0, p2: 0 }), 70);
    expect(hop.map(item => item.cue.kind)).toEqual(['jump', 'land']);
    expect(jump[1]!.cue.size).toBeGreaterThan(hop[1]!.cue.size);
    expect(jump[1]!.cue.thud).toBe(0);
  });

  it('slams and thumps when a launched fighter hits the floor, and marks the wall on a real wall bounce', () => {
    const sim = duel(46);
    sim.state.fighters[0].x = STAGE_RIGHT - px(140); sim.state.fighters[1].x = STAGE_RIGHT - px(94);
    const found = cues(sim, tick => ({ p1: tick === 0 ? Btn.C | Btn.D : 0, p2: 0 }), 110, 1);
    expect(found.map(item => item.cue.kind)).toEqual(['wall', 'slam']);
    const [wall, slam] = found.map(item => item.cue);
    expect(wall!.x).toBe(STAGE_RIGHT);
    expect(wall!.dirX).toBe(-1); expect(wall!.thudX).toBe(1); expect(wall!.thudY).toBe(0);
    expect(wall!.y).toBeLessThan(0);
    expect(slam!.thud).toBeGreaterThan(0); expect(slam!.thudY).toBe(1); expect(slam!.y).toBe(0);
    // An ordinary mid-screen hit never reads as a wall.
    expect(cues(duel(46), tick => ({ p1: tick === 0 ? Btn.C | Btn.D : 0, p2: 0 }), 110, 1).map(item => item.cue.kind)).toEqual(['slam']);
  });

  it('a roll and a backdash throw dust away from the direction of travel', () => {
    const roll = cues(duel(400), tick => ({ p1: tick === 0 ? Btn.A | Btn.B : 0, p2: 0 }), 10);
    expect(roll[0]!.cue).toMatchObject({ kind: 'run', dirX: -1 });
    const back = cues(duel(400), tick => ({ p1: tick === 0 || tick === 2 ? Btn.Left : 0, p2: 0 }), 10);
    expect(back[0]!.cue).toMatchObject({ kind: 'run', dirX: 1 });
  });
});

describe('speed and pose afterimages', () => {
  it('trails a dash and a lunging attack by real distance, never a walk, a standing attack or hitstop', () => {
    const count = (sim: FightSim, input: (tick: number) => InputFrame, ticks: number) => {
      let total = 0, before = seen(sim.state.fighters[0]);
      for (let tick = 0; tick < ticks; tick++) {
        sim.step(input(tick));
        if (speedGhostDue(before, sim.state.fighters[0], sim.state.frame)) total++;
        before = seen(sim.state.fighters[0]);
      }
      return total;
    };
    const dash = count(duel(600), tick => ({ p1: tick === 1 ? 0 : Btn.Right, p2: 0 }), 31);
    expect(dash).toBeGreaterThanOrEqual(8); expect(dash).toBeLessThanOrEqual(11);
    expect(count(duel(600), () => ({ p1: Btn.Right, p2: 0 }), 31)).toBe(0);
    expect(count(duel(600), tick => ({ p1: tick === 0 ? Btn.C : 0, p2: 0 }), 31)).toBe(0);
    const rocket = [Btn.Down, Btn.Down | Btn.Right, Btn.Right | Btn.B];
    expect(count(duel(600), tick => ({ p1: rocket[tick] ?? 0, p2: 0 }), 24)).toBeGreaterThanOrEqual(5);
    const sim = duel(600), f = sim.state.fighters[0];
    const before = { ...seen(f), x: f.x - px(5) };
    f.state = 'dash';
    expect(speedGhostDue(before, f, 3)).toBe(true);
    f.hitstop = 4;
    expect(speedGhostDue(before, f, 3)).toBe(false);
    f.hitstop = 0;
    expect(speedGhostDue({ ...before, x: f.x - px(200) }, f, 3)).toBe(false);
  });

  it('dissolves sparse actions and reactions for 2 to 3 frames and keeps loops and victory poses crisp', () => {
    expect(poseGhostLife('st_c', 'st_c', true)).toBe(2);
    expect(poseGhostLife('idle', 'st_c', true)).toBe(3);
    expect(poseGhostLife('st_c', 'idle', false)).toBe(2);
    expect(poseGhostLife('idle', 'hit_stand', false)).toBe(3);
    expect(poseGhostLife('walk_fwd', 'walk_fwd', false)).toBe(0);
    expect(poseGhostLife('idle', 'walk_back', false)).toBe(0);
    expect(poseGhostLife('dash', 'idle', false)).toBe(0);
    expect(poseGhostLife('idle', 'win', false)).toBe(0);
    expect(poseGhostLife('hit_air', 'ko', false)).toBe(0);
    for (const life of [poseGhostLife('jump_fwd', 'landing', false), poseGhostLife('crouch', 'cr_c', true)]) {
      expect(life).toBeGreaterThanOrEqual(1); expect(life).toBeLessThanOrEqual(3);
    }
  });

  it('MotionFlow turns cues into dust and thumps on the logic step, and stays silent after a reset or in reduced motion', () => {
    const run = (reduced: boolean) => {
      const sim = duel(46), flow = new MotionFlow(), feel = new ImpactFeel(), list = new PrimList();
      sim.state.fighters[0].x = STAGE_RIGHT - px(140); sim.state.fighters[1].x = STAGE_RIGHT - px(94);
      expect(flow.live).toBe(false);
      let dustFrames = 0, shook = 0, ghosts = 0;
      for (let tick = 0; tick < 110; tick++) {
        sim.step({ p1: tick === 0 ? Btn.C | Btn.D : 0, p2: 0 });
        feel.tick();
        ghosts |= flow.step(sim.state, feel, reduced);
        list.clear();
        feel.emit(list, v => v / SUBPIXEL, v => v / SUBPIXEL, 1, reduced);
        if (list.count) dustFrames++;
        shook = Math.max(shook, feel.shakeLevel);
      }
      expect(flow.live).toBe(true);
      flow.reset();
      expect(flow.live).toBe(false);
      return { dustFrames, shook, ghosts };
    };
    const full = run(false), calm = run(true);
    expect(full.dustFrames).toBeGreaterThan(20); expect(full.shook).toBeGreaterThan(1);
    expect(calm).toEqual({ dustFrames: 0, shook: 0, ghosts: 0 });
  });
});

describe('swing trails', () => {
  it('draws a lance for a long thrust and an arc for a rising or sweeping blow', () => {
    const thrust = trail(posed('st_c', 9), 'st_c');
    expect(thrust.map(prim => prim.kind)).toEqual(['line', 'line', 'line', 'line', 'tri']);
    const rising = trail(posed('cr_c', 7), 'cr_c');
    expect(rising.every(prim => prim.kind === 'arc')).toBe(true);
    // The rising arc sweeps upward on screen: its head is above its tail.
    const head = rising[1]!;
    expect(Math.sin(head.a1)).toBeLessThan(Math.sin(head.a0));
    expect(thrust.length).toBeLessThanOrEqual(6); expect(rising.length).toBeLessThanOrEqual(4);
  });

  it('follows the facing, the fighter colour and the move type, on a dark underlay', () => {
    const right = trail(posed('st_c', 9), 'st_c'), left = trail(posed('st_c', 9, luffyDef, -1), 'st_c');
    expect(right[1]!.x2).toBeGreaterThan(400); expect(left[1]!.x2).toBeLessThan(400);
    expect(right[1]!.x2 - 400).toBeCloseTo(400 - left[1]!.x2);
    expect(right[0]!.color).toBe(IMPACT_COLORS.ink);
    expect(right[1]!.color).toBe(fighterAccent(luffyDef));
    expect(trail(posed('st_c', 8, sanjiDef), 'st_c')[1]!.color).toBe(fighterAccent(sanjiDef));
    expect(fighterAccent(sanjiDef)).not.toBe(fighterAccent(luffyDef));
    const jab = trail(posed('st_a', 4), 'st_a'), blow = trail(posed('cd', 16), 'cd');
    expect(blow[1]!.alpha).toBeGreaterThan(jab[1]!.alpha);
    expect(blow[1]!.w).toBeGreaterThan(jab[1]!.w);
  });

  it('lives only in active frames, fades within six frames, freezes with the move clock and yields once the hit lands', () => {
    expect(trail(posed('st_c', 3), 'st_c')).toEqual([]);
    expect(trail(posed('st_c', 14), 'st_c')).toEqual([]);
    const active = [9, 10, 11, 12].map(frame => trail(posed('st_c', frame), 'st_c')[1]!.alpha);
    for (let i = 1; i < active.length; i++) expect(active[i]!).toBeLessThan(active[i - 1]!);
    expect(trail(posed('sp_rocket', 6 + 6), 'sp_rocket')).toEqual([]);
    expect(trail(posed('st_c', 9), 'st_c')).toEqual(trail(posed('st_c', 9), 'st_c'));
    const landed = { ...posed('st_c', 9), hitMask: 1 << 1 };
    expect(trail(landed, 'st_c')[1]!.alpha).toBeCloseTo(trail(posed('st_c', 9), 'st_c')[1]!.alpha / 2);
    const marked = trail(landed, 'st_c');
    const miss = trail(posed('st_c', 9), 'st_c');
    expect(marked[1]!.x2).toBeLessThan(miss[1]!.x2);
    expect(marked[4]!.x).toBeLessThanOrEqual(marked[1]!.x2);
    // Throws and utility moves have no trail at all.
    expect(trail(posed('throw_fwd', 5), 'throw_fwd')).toEqual([]);
    expect(trail(posed('sp_gear2', 5), 'sp_gear2')).toEqual([]);
  });

  it('scales with the display unit and both fighters together stay far inside the budget', () => {
    const one = trail(posed('st_c', 9), 'st_c', 1), two = trail(posed('st_c', 9), 'st_c', 2);
    expect(two[1]!.w).toBeCloseTo(one[1]!.w * 2);
    expect(two[1]!.x2 - 400).toBeCloseTo((one[1]!.x2 - 400) * 2);
    let most = 0;
    for (const def of [luffyDef, akainuDef, sanjiDef]) for (const move of def.moves) for (let frame = 0; frame < 60; frame++) {
      most = Math.max(most, trail(posed(move.id, frame, def), move.id).length);
    }
    expect(most).toBeGreaterThan(0);
    expect(most * 2).toBeLessThan(PRIM_BUDGET / 4);
  });
});
