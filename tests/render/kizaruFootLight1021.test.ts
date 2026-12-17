import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { readFileSync } from 'node:fs';
import { FightSim, SUBPIXEL } from '../../src/core';
import { kizaruDef } from '../../src/characters/kizaru/def';
import { luffyDef } from '../../src/characters/luffy/def';
import type { AnimeRuntimeManifest } from '../../src/render/animations';
import { SkillEffects } from '../../src/render/fx/SkillEffects';
import { rosterMoveFxIssues } from '../../src/render/fx/rosterFxCandidates1003';
import { kizaruFootLightIssues1021, kizaruFootLightPose1021, KIZARU_FOOT_LIGHT1021 } from '../../src/render/fx/kizaruFootLight1021';
vi.mock('phaser', () => ({ default: {} }));
beforeEach(() => { vi.stubEnv('DEV', true); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929' } }); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const move = kizaruDef.moves.find(move => move.id === 'sp_heaven_kick')!;
const framing = { x: 20, y: 30, scaleX: 2, scaleY: 2 };
const tip = { x: 220, y: 130 }, ankle = { x: 200, y: 150 };
const screen = (value: number) => value / SUBPIXEL;
function fixture() {
  const calls: { method: string; args: unknown[] }[] = [];
  const graphics = new Proxy({}, { get: (_target, method) => (...args: unknown[]) => { calls.push({ method: String(method), args }); return graphics; } }) as Phaser.GameObjects.Graphics;
  const images = vi.fn(() => graphics);
  const scene = { add: { graphics: () => graphics, image: images }, textures: { exists: () => true, get: () => ({ has: () => true }) } } as unknown as Phaser.Scene;
  const sim = new FightSim({ p1: kizaruDef, p2: luffyDef, introFrames: 0, roundTime: -1 });
  const fighter = sim.state.fighters[0]; fighter.state = 'attack'; fighter.moveId = move.id;
  const effects = new SkillEffects(scene, { ...framing, add: vi.fn() } as unknown as Phaser.GameObjects.Container);
  return { calls, images, sim, fighter, effects };
}
function runtimeFixture(): AnimeRuntimeManifest {
  // Only synthetic metadata; never an adopted body or measured author socket.
  return { schemaVersion: 2, characterId: 'kizaru', style: 'anime', continuous: true,
    atlas: { image: 'fixture.png', data: 'fixture.json' }, anims: {
      [move.id]: { frames: 3, fps: 60, loop: false, exposures: move.frames.map((frame, index) => ({ frame: index, ticks: frame.duration })) },
    }, attachments: { 'kizaru/sp_heaven_kick/1': { size: { width: 100, height: 100 }, root: { x: 50, y: 99 },
      sockets: { attack_foot_tip: { x: 70, y: 20 }, attack_ankle: { x: 60, y: 30 } } } } };
}
describe('Kizaru C small actual-shoe light1021', () => {
  it('adds only R at its actual active8..12 ticks and rejects a missing measured R ankle', () => {
    const rising = kizaruDef.moves.find(item => item.id === 'sp_rising_kick')!;
    const runtime = JSON.parse(readFileSync('public/assets/characters/kizaru/anime/runtime.json', 'utf8')) as AnimeRuntimeManifest;
    expect(kizaruFootLightIssues1021('kizaru', rising, runtime)).toEqual([]);
    const f = fixture(); f.fighter.moveId = rising.id;
    for (let tick = 0; tick < 41; tick++) {
      f.fighter.stateFrame = tick; f.effects.begin(); const start = f.calls.length;
      f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === 'attack_foot_tip' ? tip : name === 'attack_ankle' ? ankle : null);
      expect(f.calls.slice(start).some(call => call.method === 'strokeCircle'), `R tick ${tick}`).toBe(tick >= 8 && tick <= 12);
    }
    for (const [key, value] of Object.entries(runtime.attachments)) if (key.startsWith('kizaru/sp_rising_kick/')) delete value.sockets.attack_ankle;
    expect(rosterMoveFxIssues('kizaru', rising, undefined, runtime).join(' ')).toContain('attack_ankle');
  });
  it('requires exact role/move/real active and two finite distinct points, with camera undone once', () => {
    expect(kizaruFootLightPose1021('kizaru', 'attack', move.id, true, tip, ankle, framing))
      .toEqual({ tip: { x: 100, y: 50 }, ankle: { x: 90, y: 60 } });
    for (const [role, state, id, active] of [['zoro', 'attack', move.id, true], ['kizaru', 'idle', move.id, true],
      ['kizaru', 'attack', 'sp_flash_kick', true], ['kizaru', 'attack', move.id, false]] as const)
      expect(kizaruFootLightPose1021(role, state, id, active, tip, ankle, framing)).toBeNull();
    for (const [a, b] of [[null, ankle], [tip, null], [tip, tip], [{ x: Infinity, y: 1 }, ankle]])
      expect(kizaruFootLightPose1021('kizaru', 'attack', move.id, true, a, b, framing)).toBeNull();
    expect(kizaruFootLightPose1021('kizaru', 'attack', move.id, true, tip, ankle, { ...framing, scaleX: 0 })).toBeNull();
  });
  it('requires current active-body sockets and keeps other roles/moves and production outside the contract', () => {
    const runtime = runtimeFixture(); expect(kizaruFootLightIssues1021('kizaru', move, runtime)).toEqual([]);
    expect(rosterMoveFxIssues('kizaru', move, undefined, runtime)).toEqual([]);
    delete runtime.attachments['kizaru/sp_heaven_kick/1']!.sockets.attack_ankle;
    expect(rosterMoveFxIssues('kizaru', move, undefined, runtime).join(' ')).toContain('attack_ankle');
    const bad = runtimeFixture(); bad.attachments['kizaru/sp_heaven_kick/1']!.sockets.attack_foot_tip = { x: 100, y: 20 };
    expect(kizaruFootLightIssues1021('kizaru', move, bad)?.join(' ')).toContain('attack_foot_tip');
    bad.attachments['kizaru/sp_heaven_kick/1']!.sockets.attack_foot_tip = bad.attachments['kizaru/sp_heaven_kick/1']!.sockets.attack_ankle!;
    expect(kizaruFootLightIssues1021('kizaru', move, bad)?.length).toBeGreaterThan(0);
    expect(kizaruFootLightIssues1021('kizaru', { ...move, projectiles: [{} as never] }, runtimeFixture())?.length).toBeGreaterThan(0);
    expect(kizaruFootLightIssues1021('kizaru', move)?.length).toBeGreaterThan(0);
    expect(kizaruFootLightIssues1021('zoro', move, runtimeFixture())).toBeNull();
    vi.stubEnv('DEV', false); expect(rosterMoveFxIssues('kizaru', move, undefined, runtimeFixture()).length).toBeGreaterThan(0);
  });
  it('uses only original active12..18 of55 ticks, never edits sim, and adds no flame or body texture', () => {
    const f = fixture(), beforeDef = JSON.stringify(kizaruDef);
    expect(move.frames.reduce((n, frame) => n + frame.duration, 0)).toBe(55);
    expect(move.projectiles).toBeUndefined();
    for (let tick = 0; tick < 55; tick++) {
      f.fighter.stateFrame = tick; const before = JSON.stringify(f.sim.state); f.effects.begin(); const start = f.calls.length;
      f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === 'attack_foot_tip' ? tip : name === 'attack_ankle' ? ankle : null);
      const drawn = f.calls.slice(start);
      expect(drawn.some(call => call.method === 'lineStyle' && call.args[1] === KIZARU_FOOT_LIGHT1021.color), `C tick ${tick}`).toBe(tick >= 12 && tick <= 18);
      expect(drawn.some(call => call.method === 'fillTriangle')).toBe(false);
      expect(JSON.stringify(f.sim.state)).toBe(before);
    }
    expect(f.images).not.toHaveBeenCalled(); expect(JSON.stringify(kizaruDef)).toBe(beforeDef);
  });
  it('follows mirrored real points and draws nothing if an active shoe point is missing', () => {
    for (const facing of [-1, 1] as const) {
      const f = fixture(); f.fighter.facing = facing; f.fighter.stateFrame = 12;
      f.effects.begin(); f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === 'attack_foot_tip'
        ? facing < 0 ? tip : { x: 420, y: 130 } : name === 'attack_ankle' ? facing < 0 ? ankle : { x: 440, y: 150 } : null);
      expect(f.calls.find(call => call.method === 'strokeCircle')?.args.slice(0, 2)).toEqual([facing < 0 ? 100 : 200, 50]);
      f.effects.begin(); const start = f.calls.length; f.effects.fighters(f.sim, screen, screen, () => true, () => null);
      expect(f.calls.slice(start).some(call => call.method === 'lineBetween')).toBe(false);
    }
  });
});
