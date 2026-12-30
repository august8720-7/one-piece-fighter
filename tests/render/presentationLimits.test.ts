import { describe, expect, it } from 'vitest';
import { Btn, FightSim, px, type HitEvent } from '../../src/core';
import { akainuDef, luffyDef } from '../../src/characters';
import { RenderPace } from '../../src/render/FixedStep';
import { PunchReach } from '../../src/render/anime/punchReach';
import { closedRollPose } from '../../src/render/anime/rollPose';
import type { CharacterPresentation } from '../../src/render/animations';
import { fitFightFraming, prioritizeSilhouette } from '../../src/render/fightFraming';
import { findSupports, occupiedWidth } from '../../src/render/anime/groundContact';

const art: CharacterPresentation = {
  style: 'anime', continuous: true,
  attachments: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [
    'luffy/st_c/' + i, { root: { x: 5, y: 8 }, size: { width: 60, height: 10 }, sockets: {} },
  ])),
};

describe('existing drawings follow real contact', () => {
  for (const side of [0, 1] as const) for (const [gap, expected] of [[43, 6], [85, 4], [110, 3], [150, 1]] as const) {
    it(`locks the matching recovery after contact at ${gap} on side ${side}`, () => {
      const sim = new FightSim({ p1: side === 0 ? luffyDef : akainuDef, p2: side === 1 ? luffyDef : akainuDef, introFrames: 0 });
      const [a, b] = sim.state.fighters;
      a.x = px(-gap / 2); b.x = -a.x;
      const reach = new PunchReach(), attacker = sim.state.fighters[side];
      const pose = { anim: 'st_c', index: 1 };
      const next = () => reach.select('luffy', attacker, pose, art, 1);
      sim.step({ p1: side ? 0 : Btn.C, p2: side ? Btn.C : 0 });
      expect(next()).toBe(pose);
      for (let n = 0; !sim.hits.length && n < 19; n++) sim.step({ p1: 0, p2: 0 });
      expect(sim.hits).toHaveLength(1);
      const hit: HitEvent = sim.hits[0]!;
      const original = { ...hit };
      reach.observe(hit, attacker, 1);
      expect(next().index).toBe(expected);
      expect(hit).toEqual(original);
      expect(reach.select('luffy', attacker, { anim: 'st_c', index: 6 }, art, null).index).toBe(6);
      expect(reach.select('luffy', attacker, pose, art, 2)).toBe(pose);
      expect(reach.select('luffy', attacker, pose, null, 1)).toBe(pose);
      reach.clear();
      expect(next()).toBe(pose);
    });
  }

  it('only turns the measured curled drawing, once, mirrored and with finite floor contact', () => {
    const frame = { root: { x: 317, y: 338 }, size: { width: 575, height: 384 }, sockets: {} };
    for (const dir of ['roll_fwd', 'roll_back']) for (let tick = 0; tick < 20; tick++) {
      const pose = closedRollPose('twinkle/' + dir + '/0', frame, tick, 1)!;
      const mirror = closedRollPose('twinkle/' + dir + '/0', frame, tick, -1)!;
      expect(pose.angle).toBeCloseTo(-mirror.angle);
      expect(pose.radius).toBeGreaterThanOrEqual(125);
      expect(pose.radius).toBeLessThanOrEqual(185);
      expect(closedRollPose('twinkle/' + dir + '/1', frame, tick, 1)).toBeNull();
      if (tick === 19) expect(Math.abs(pose.angle)).toBeCloseTo(2 * Math.PI);
    }
    expect(closedRollPose('twinkle/roll_back/0', { ...frame, sockets: { wrist: { x: 210, y: 290 } } }, 7, 1)).toBeNull();
  });
});
describe('camera and pace', () => {
  it('reads only opaque supports, rejecting dust, tiny islands and roots with no support', () => {
    const pose = { size: { width: 384, height: 360 }, root: { x: 192, y: 350 }, sockets: {} };
    const bytes = new Uint8ClampedArray(96 * 10 * 4);
    expect(findSupports(bytes, 0, pose, 330, 20)).toEqual([]);
    for (const [lo, hi, row] of [[9, 30, 9], [56, 74, 7], [34, 34, 9], [77, 91, 1]] as const) {
      for (let i = lo; i <= hi; i++) bytes[(row * 96 + i) * 4 + 3] = 215;
    }
    expect(findSupports(bytes, 0, pose, 330, 20)).toEqual([{ x: -112, y: 0, width: 88 }, { x: 70, y: -4, width: 76 }]);
  });
  it('keeps real edges inside the frame but does not reframe on a transparent punch tail', () => {
    const pixels = new Uint8ClampedArray(96 * 42 * 4);
    expect(occupiedWidth(pixels, 0, 1175)).toBe(1175);
    pixels[4 * (96 * 4 + 65) + 3] = 190;
    const occupied = occupiedWidth(pixels, 0, 1175);
    expect(occupied).toBeGreaterThan(804);
    expect(occupied).toBeLessThan(850);
    pixels[4 * (96 * 7 + 85) + 3] = 251;
    expect(occupiedWidth(pixels, 0, 1175)).toBe(1175);
  });
  it('keeps rolling and rising fighters visible on either side, leaving authored throws alone', () => {
    const sim = new FightSim({ p1: akainuDef, p2: akainuDef, introFrames: 0 });
    for (const side of [0, 1] as const) {
      const a = sim.state.fighters[side], b = sim.state.fighters[1 - side]!;
      a.x = px(side === 1 ? 17 : -17); b.x = -a.x;
      for (const state of ['roll_fwd', 'roll_back', 'knockdown', 'getup', 'block_crouch'] as const) {
        a.state = state; b.state = 'attack';
        expect(prioritizeSilhouette(a, b)).toBe(true);
        expect(prioritizeSilhouette(b, a)).toBe(false);
        b.state = 'throw';
        expect(prioritizeSilhouette(a, b)).toBe(false);
      }
    }
  });
  it('keeps the red coat out of the way when the crouching guard stands as high as the striker', () => {
    const sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0 });
    const [a, d] = sim.state.fighters;
    a.x = -px(17); d.x = px(17);
    a.state = 'attack'; d.state = 'block_crouch';
    expect(prioritizeSilhouette(d, a, 88)).toBe(false);
    expect(prioritizeSilhouette(d, a, 59)).toBe(true);
    d.state = 'roll_back';
    expect(prioritizeSilhouette(d, a, 88)).toBe(true);
  });
  it('eases back to the closer composition without losing feet or a jumping head', () => {
    const view = { groundY: 460, width: 960, sideMargin: 24, top: 76, preferredZoom: 1.26 };
    const air = { left: 350, right: 700, top: -23, bottom: 460 };
    const stand = { ...air, top: 245 };
    const near = fitFightFraming(stand, view);
    expect(near.zoom).toBe(1.26);
    const high = fitFightFraming(air, view, near);
    expect(air.top * high.zoom + high.offsetY).toBeCloseTo(view.top);
    const back = fitFightFraming(stand, view, high);
    expect(back.zoom).toBeGreaterThan(high.zoom);
    expect(back.zoom).toBeLessThan(near.zoom);
    expect(view.groundY * back.zoom + back.offsetY).toBeCloseTo(view.groundY);
  });
  it('pauses after sustained throttling or one extreme gap, never after a menu or a single late frame', () => {
    const guard = new RenderPace();
    expect([1, 17, 33, 323, 340, 356, 585, 880, 1100].map(t => guard.stalled(t)))
      .toEqual([false, false, false, false, false, false, false, false, true]);
    expect(guard.stalled(3200)).toBe(false);
    expect(guard.stalled(5201)).toBe(true);
    guard.reset();
    expect(guard.stalled(10000)).toBe(false);
  });
  it('does not count pre-render loading against the first training frame, then catches a real stall', () => {
    const guard = new RenderPace();
    expect(guard.stalled(100, 0)).toBe(false);
    expect(guard.stalled(4300, 4)).toBe(false);
    expect(guard.stalled(7750, 6)).toBe(false);
    expect(guard.stalled(7767, 7)).toBe(false);
    expect(guard.stalled(9900, 8)).toBe(true);
  });
});
