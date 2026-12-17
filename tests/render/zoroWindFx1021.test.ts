import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FightSim, SUBPIXEL } from '../../src/core';
import { zoroDef } from '../../src/characters/zoro/def';
import { luffyDef } from '../../src/characters/luffy/def';
import type { AnimeRuntimeManifest } from '../../src/render/animations';
import { SkillEffects } from '../../src/render/fx/SkillEffects';
import { drawZoroWind1021, zoroWindActive1021, zoroWindIssues1021, zoroWindPose1021,
  ZORO_WIND_PRESENTATION1021 } from '../../src/render/fx/zoroWindFx1021';
vi.mock('phaser', () => ({ default: {} }));
const move = zoroDef.moves.find(move => move.id === 'sp_dragon_twister')!;
const screen = (value: number) => value / SUBPIXEL;
const framing = { x: 20, y: 30, scaleX: 2, scaleY: 2 };
const points = [{ x: 220, y: 230 }, { x: 260, y: 130 }, { x: 230, y: 110 }];
function fixture() {
  const calls: { method: string; args: number[] }[] = [];
  const graphics = new Proxy({}, { get: (_target, method) => (...args: number[]) => {
    calls.push({ method: String(method), args }); return graphics;
  } }) as Phaser.GameObjects.Graphics;
  const images = vi.fn(() => graphics);
  const scene = { add: { graphics: () => graphics, image: images },
    textures: { exists: () => true, get: () => ({ has: () => true }) } } as unknown as Phaser.Scene;
  const sim = new FightSim({ p1: zoroDef, p2: luffyDef, introFrames: 0, roundTime: -1 });
  const fighter = sim.state.fighters[0]; fighter.state = 'attack'; fighter.moveId = move.id;
  const effects = new SkillEffects(scene, { ...framing, add: vi.fn() } as unknown as Phaser.GameObjects.Container);
  return { calls, graphics, images, effects, sim, fighter };
}
function runtimeFixture(): AnimeRuntimeManifest {
  // Eligibility-only synthetic fixture, never an artwork or measured-socket claim.
  return { schemaVersion: 2, characterId: 'zoro', style: 'anime', continuous: true,
    atlas: { image: 'fixture.png', data: 'fixture.json' }, anims: {
      [move.id]: { frames: 3, fps: 60, loop: false, exposures: move.frames.map((f, frame) => ({ frame, ticks: f.duration })) },
    }, attachments: { 'zoro/sp_dragon_twister/1': { size: { width: 100, height: 100 }, root: { x: 50, y: 99 },
      sockets: { weapon_grip: { x: 40, y: 60 }, weapon_tip: { x: 60, y: 30 }, rear_weapon_tip: { x: 45, y: 20 } } } } };
}
describe('Zoro R explicit material wind1021', () => {
  it('requires exact role/move/state/active and actual finite three-point pose; reverses camera only once', () => {
    expect(zoroWindActive1021('zoro', 'attack', move.id, true)).toBe(true);
    for (const args of [['luffy', 'attack', move.id, true], ['zoro', 'idle', move.id, true],
      ['zoro', 'attack', 'sp_oni_giri', true], ['zoro', 'attack', move.id, false]] as const)
      expect(zoroWindActive1021(args[0], args[1], args[2], args[3])).toBe(false);
    expect(zoroWindPose1021(points, framing)).toEqual({ grip: { x: 100, y: 100 }, tip: { x: 120, y: 50 }, rear: { x: 105, y: 40 } });
    expect(zoroWindPose1021([{ x: 260, y: 230 }, { x: 220, y: 130 }, { x: 250, y: 110 }], framing)?.tip.x).toBe(100);
    for (const invalid of [[points[0], null, points[2]], [points[0], { x: NaN, y: 1 }, points[2]],
      [points[0], points[0], points[2]], [points[0], points[1]]]) expect(zoroWindPose1021(invalid, framing)).toBeNull();
    expect(zoroWindPose1021(points, { ...framing, scaleX: 0 })).toBeNull();
  });
  it('requires actual points in each active visual phase, with no new projectile or unrelated runtime', () => {
    const runtime = runtimeFixture(); expect(zoroWindIssues1021('zoro', move, runtime)).toEqual([]);
    delete runtime.attachments['zoro/sp_dragon_twister/1']!.sockets.weapon_tip;
    expect(zoroWindIssues1021('zoro', move, runtime)?.join(' ')).toContain('weapon_tip');
    expect(zoroWindIssues1021('zoro', move, { ...runtimeFixture(), characterId: 'luffy' })?.length).toBeGreaterThan(0);
    expect(zoroWindIssues1021('zoro', { ...move, projectiles: [{} as never] }, runtimeFixture())?.length).toBeGreaterThan(0);
    expect(zoroWindIssues1021('zoro', move)?.length).toBeGreaterThan(0);
    expect(zoroWindIssues1021('luffy', move, runtimeFixture())).toBeNull();
  });
  it('draws only original active10..16, missing sockets draw nothing, and does not edit combat or add body textures', () => {
    const f = fixture(), beforeDef = JSON.stringify(zoroDef);
    const sockets = (_player: number, name: string) => points[ZORO_WIND_PRESENTATION1021.sockets.indexOf(name as never)] ?? null;
    expect(move.frames.reduce((total, frame) => total + frame.duration, 0)).toBe(49);
    expect(move.projectiles).toBeUndefined();
    for (let tick = 0; tick < 49; tick++) {
      f.fighter.stateFrame = tick; const before = JSON.stringify(f.sim.state);
      f.effects.begin(); const start = f.calls.length;
      f.effects.fighters(f.sim, screen, screen, () => true, sockets);
      expect(f.calls.slice(start).some(call => call.method === 'strokeEllipse'), `R tick ${tick}`).toBe(tick >= 10 && tick <= 16);
      expect(JSON.stringify(f.sim.state)).toBe(before);
    }
    f.fighter.stateFrame = 10; f.effects.begin(); const start = f.calls.length;
    f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === 'rear_weapon_tip' ? null : sockets(0, name));
    expect(f.calls.slice(start).some(call => call.method === 'strokeEllipse')).toBe(false);
    expect(f.images).not.toHaveBeenCalled(); expect(JSON.stringify(zoroDef)).toBe(beforeDef);
  });
  it('bounds the three detached non-human wind lines to the actual active rectangle', () => {
    const f = fixture(), bounds = { x: 10, y: 20, width: 78, height: 105 };
    for (let age = 0; age < 7; age++) {
      const start = f.calls.length;
      drawZoroWind1021(f.graphics, zoroWindPose1021(points, framing)!, bounds, age, -1, 1);
      const ellipses = f.calls.slice(start).filter(call => call.method === 'strokeEllipse');
      expect(ellipses).toHaveLength(4); // First follows the real blade point; remaining three are field wind.
      for (const { args: [x, y, width, height] } of ellipses.slice(1)) {
        expect(x! - width! / 2).toBeGreaterThanOrEqual(bounds.x - 1e-9);
        expect(x! + width! / 2).toBeLessThanOrEqual(bounds.x + bounds.width + 1e-9);
        expect(y! - height! / 2).toBeGreaterThanOrEqual(bounds.y - 1e-9);
        expect(y! + height! / 2).toBeLessThanOrEqual(bounds.y + bounds.height + 1e-9);
      }
    }
  });
});
