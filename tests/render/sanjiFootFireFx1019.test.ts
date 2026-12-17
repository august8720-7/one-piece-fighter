import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FightSim, SUBPIXEL } from '../../src/core';
import { sanjiDef } from '../../src/characters/sanji/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { SkillEffects } from '../../src/render/fx/SkillEffects';
import { drawGear5Material, GEAR5_FIRE_PALETTE } from '../../src/render/fx/gear5MaterialFx1017';
import { sanjiFootFirePose, sanjiFootFirePresentation, SANJI_FOOT_FIRE_PRESENTATION, SANJI_DIABLE_FIRE_PRESENTATION,
  SANJI_HELL_SPIN_FIRE_PRESENTATION } from '../../src/render/fx/sanjiFootFireFx1019';

vi.mock('phaser', () => ({ default: {} }));
const framing = { x: 20, y: 30, scaleX: 2, scaleY: 2 };
const tip = { x: 220, y: 130 }, ankle = { x: 240, y: 130 };
const screen = (value: number) => value / SUBPIXEL;

function fixture() {
  const calls: { method: string; args: unknown[] }[] = [];
  const graphics = new Proxy({}, { get: (_target, property) => (...args: unknown[]) => {
    calls.push({ method: String(property), args }); return graphics;
  } }) as Phaser.GameObjects.Graphics;
  const images = vi.fn(() => graphics);
  const scene = { add: { graphics: () => graphics, image: images },
    textures: { exists: () => true, get: () => ({ has: () => true }) } } as unknown as Phaser.Scene;
  const layer = { ...framing, add: vi.fn() } as unknown as Phaser.GameObjects.Container;
  const sim = new FightSim({ p1: sanjiDef, p2: akainuDef, introFrames: 0, roundTime: -1 });
  const fighter = sim.state.fighters[0];
  fighter.state = 'attack'; fighter.moveId = 'ult_ifrit_finale'; fighter.stateFrame = 13;
  const effects = new SkillEffects(scene, layer);
  return { calls, graphics, images, layer, sim, fighter, effects };
}

const shoeSockets = (_player: number, name: string) => name === 'attack_foot_tip'
  ? tip : name === 'attack_ankle' ? ankle : null;
const hasBlue = (call: { method: string; args: unknown[] }) => call.method === 'fillStyle'
  && call.args[0] === SANJI_FOOT_FIRE_PRESENTATION.palette.outer;

describe('Sanji V material-only shoe fire candidate', () => {
  it('requires the exact role, move and real active phase without substituting missing shoe points', () => {
    for (const [role, state, moveId, active] of [
      ['luffy', 'attack', 'ult_ifrit_finale', true], ['sanji', 'idle', 'ult_ifrit_finale', true],
      ['sanji', 'attack', 'sp_neck_kick', true], ['sanji', 'attack', 'ult_ifrit_finale', false],
    ] as const) expect(sanjiFootFirePose(role, state, moveId, active, tip, ankle, framing)).toBeNull();
    for (const [foot, joint] of [
      [null, ankle], [tip, null], [tip, tip], [{ x: Infinity, y: 130 }, ankle],
      [tip, { x: 240, y: NaN }], [{ x: -Number.MAX_VALUE, y: 0 }, { x: Number.MAX_VALUE, y: 0 }],
    ]) expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true, foot, joint)).toBeNull();
    expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true, tip, ankle,
      { ...framing, scaleX: 0 })).toBeNull();
    expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true, tip, ankle,
      { ...framing, x: NaN })).toBeNull();
  });

  it('undoes camera translation and each axis scale once, leaving the already mirrored points alone', () => {
    expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true, tip, ankle, framing))
      .toEqual({ tip: { x: 100, y: 50 }, ankle: { x: 110, y: 50 } });
    expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true,
      { x: 420, y: 180 }, { x: 400, y: 180 }, { ...framing, scaleY: 3 }))
      .toEqual({ tip: { x: 200, y: 50 }, ankle: { x: 190, y: 50 } });
    expect(sanjiFootFirePose('sanji', 'attack', 'ult_ifrit_finale', true, tip, ankle))
      .toEqual({ tip, ankle });
  });

  it('follows all five existing active windows, without fire during startup, gaps or recovery', () => {
    const { effects, fighter, sim, calls, images } = fixture();
    const before = JSON.stringify(sanjiDef);
    const activeWindows = [[13, 16], [20, 23], [27, 30], [34, 37], [42, 48]];
    for (let tick = 0; tick < 88; tick++) {
      fighter.stateFrame = tick;
      effects.begin(); const start = calls.length;
      effects.fighters(sim, screen, screen, () => true, shoeSockets);
      expect(calls.slice(start).some(hasBlue), `V tick ${tick}`)
        .toBe(activeWindows.some(([from, until]) => tick >= from! && tick < until!));
    }
    expect(images).not.toHaveBeenCalled();
    expect(JSON.stringify(sanjiDef)).toBe(before);
  });

  it('binds blue fire to left and right shoe sockets without creating atlas limbs or hit impacts', () => {
    for (const facing of [-1, 1] as const) {
      const { effects, fighter, sim, calls, images } = fixture();
      fighter.facing = facing;
      const sockets = facing === -1 ? shoeSockets : (_player: number, name: string) => name === 'attack_foot_tip'
        ? { x: 420, y: 130 } : name === 'attack_ankle' ? { x: 400, y: 130 } : null;
      effects.begin(); effects.fighters(sim, screen, screen, () => true, sockets);
      expect(calls.find(call => call.method === 'fillCircle')?.args.slice(0, 2))
        .toEqual([facing === -1 ? 100 : 200, 50]);
      expect(calls.filter(call => call.method === 'fillTriangle')).toHaveLength(5);
      expect(calls.some(call => call.method === 'strokeCircle')).toBe(false);
      expect(images).not.toHaveBeenCalled();
    }
  });

  it('uses orange shoe fire only in the four actual X hit windows, without V Haki or body substitutes', () => {
    const { effects, fighter, sim, calls, images } = fixture();
    fighter.moveId = 'sp_diable_combo';
    const before = JSON.stringify(sanjiDef);
    const activeWindows = [[10, 13], [16, 19], [22, 25], [29, 34]];
    for (let tick = 0; tick < 64; tick++) {
      fighter.stateFrame = tick;
      effects.begin(); const start = calls.length;
      effects.fighters(sim, screen, screen, () => true, shoeSockets);
      const frameCalls = calls.slice(start);
      expect(frameCalls.some(call => call.method === 'fillStyle'
        && call.args[0] === SANJI_DIABLE_FIRE_PRESENTATION.palette.outer), `X tick ${tick}`)
        .toBe(activeWindows.some(([from, until]) => tick >= from! && tick < until!));
      expect(frameCalls.some(hasBlue)).toBe(false);
      expect(frameCalls.some(call => call.method === 'strokeCircle')).toBe(false);
    }
    fighter.stateFrame = 10;
    effects.begin(); const missingStart = calls.length;
    effects.fighters(sim, screen, screen, () => true, () => null);
    expect(calls.slice(missingStart).some(call => call.method === 'fillStyle')).toBe(false);
    expect(images).not.toHaveBeenCalled();
    expect(JSON.stringify(sanjiDef)).toBe(before);
  });

  it('clears old fire each begin/reset and never replaces invalid shoe points with old atlas/root/palm', () => {
    const { effects, sim, calls, images } = fixture();
    effects.begin(); effects.fighters(sim, screen, screen, () => true, shoeSockets);
    expect(calls.some(hasBlue)).toBe(true);
    for (const invalid of [undefined, () => null, (_p: number, name: string) => name === 'palm' ? tip : null,
      () => tip, (_p: number, name: string) => name === 'attack_foot_tip' ? { x: Infinity, y: 10 } : ankle]) {
      effects.begin();
      expect(calls.at(-2)?.method).toBe('clear');
      expect(calls.at(-1)).toEqual({ method: 'setVisible', args: [false] });
      const start = calls.length;
      effects.fighters(sim, screen, screen, () => true, invalid);
      effects.finish(screen, screen);
      expect(calls.slice(start).some(hasBlue)).toBe(false);
    }
    effects.clear();
    expect(calls.at(-1)).toEqual({ method: 'setVisible', args: [false] });
    expect(images).not.toHaveBeenCalled();
  });

  it('retains the original Luffy default colors and drawing commands when no palette is passed', () => {
    const implicit = fixture(), explicit = fixture();
    drawGear5Material(implicit.graphics, 'fire', tip, ankle, 13, -1, 2);
    drawGear5Material(explicit.graphics, 'fire', tip, ankle, 13, -1, 2, GEAR5_FIRE_PALETTE);
    expect(implicit.calls).toEqual(explicit.calls);
    expect(implicit.calls.filter(call => call.method === 'fillStyle').map(call => call.args[0]))
      .toEqual([0xff5c20, 0xff7e24, 0xffcc53, 0xff7e24, 0xffcc53, 0xff7e24, 0xffef9b]);
  });

  it('C reuses the X orange palette while preserving its one original seven-tick active segment', () => {
    expect(sanjiFootFirePresentation('sanji', 'sp_hell_spin')).toBe(SANJI_HELL_SPIN_FIRE_PRESENTATION);
    expect(SANJI_HELL_SPIN_FIRE_PRESENTATION.palette).toBe(SANJI_DIABLE_FIRE_PRESENTATION.palette);
    expect(sanjiFootFirePresentation('luffy', 'sp_hell_spin')).toBeNull();
    const move = sanjiDef.moves.find(move => move.id === 'sp_hell_spin')!;
    expect(move.frames.map(frame => frame.duration)).toEqual([14, 7, 36]);
    expect(move.frames.filter(frame => frame.hitboxes?.length)).toHaveLength(1);
    expect(move.damage).toBe(192);
  });

  it('C follows its real14–20 window and each currently drawn shoe pair, without V Haki or new impact', () => {
    const { effects, fighter, sim, calls, images } = fixture();
    fighter.moveId = 'sp_hell_spin'; const before = JSON.stringify(sanjiDef);
    // Screen sockets stand in for FighterView; source texels are never manually re-scaled by the FX path.
    const currentShoe = (_player: number, name: string) => {
      const secondPose = fighter.stateFrame >= 18;
      return name === 'attack_foot_tip' ? secondPose ? { x: 420, y: 180 } : tip
        : name === 'attack_ankle' ? secondPose ? { x: 400, y: 160 } : ankle : null;
    };
    for (let tick = 0; tick < 57; tick++) {
      fighter.stateFrame = tick; effects.begin(); const start = calls.length;
      effects.fighters(sim, screen, screen, () => true, currentShoe);
      const frameCalls = calls.slice(start), active = tick >= 14 && tick < 21;
      expect(frameCalls.some(call => call.method === 'fillStyle' && call.args[0] === SANJI_DIABLE_FIRE_PRESENTATION.palette.outer), `C tick${tick}`).toBe(active);
      expect(frameCalls.some(hasBlue)).toBe(false);
      expect(frameCalls.some(call => call.method === 'strokeCircle')).toBe(false);
      if (active) expect(frameCalls.find(call => call.method === 'fillCircle')?.args.slice(0, 2)).toEqual(tick < 18 ? [100, 50] : [200, 75]);
    }
    expect(images).not.toHaveBeenCalled(); expect(JSON.stringify(sanjiDef)).toBe(before);
  });

  it('C missing actual shoe points draws nothing rather than falling back to root, palm or a limb atlas', () => {
    const { effects, fighter, sim, calls, images } = fixture();
    fighter.moveId = 'sp_hell_spin'; fighter.stateFrame = 14;
    for (const sockets of [() => null, (_p: number, name: string) => name === 'palm' ? tip : null,
      (_p: number, name: string) => name === 'attack_foot_tip' ? tip : null]) {
      effects.begin(); const start = calls.length; effects.fighters(sim, screen, screen, () => true, sockets);
      expect(calls.slice(start).some(call => call.method === 'fillStyle')).toBe(false);
    }
    expect(images).not.toHaveBeenCalled();
  });
});
