import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FightSim, SUBPIXEL } from '../../src/core';
import { zoroDef } from '../../src/characters/zoro/def';
import { luffyDef } from '../../src/characters/luffy/def';
import type { AnimeRuntimeManifest } from '../../src/render/animations';
import { SkillEffects } from '../../src/render/fx/SkillEffects';
import { rosterMoveFxIssues } from '../../src/render/fx/rosterFxCandidates1003';
import { zoroAsuraIssues1021, zoroAsuraPhase1021, zoroAsuraPose1021, ZORO_ASURA1021 } from '../../src/render/fx/zoroAsuraFx1021';
vi.mock('phaser', () => ({ default: {} }));
beforeEach(() => { vi.stubEnv('DEV', true); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929' } }); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const move = zoroDef.moves.find(move => move.id === ZORO_ASURA1021.moveId)!;
const windows = [[18, 21], [25, 28], [32, 35], [39, 42], [47, 53]];
const framing = { x: 20, y: 30, scaleX: 2, scaleY: 2 };
const grip = { x: 220, y: 230 }, tip = { x: 260, y: 130 };
function fixture() {
  const calls: { method: string; args: unknown[] }[] = [];
  const graphics = new Proxy({}, { get: (_target, method) => (...args: unknown[]) => { calls.push({ method: String(method), args }); return graphics; } }) as Phaser.GameObjects.Graphics;
  const images = vi.fn(() => graphics);
  const scene = { add: { graphics: () => graphics, image: images }, textures: { exists: () => true, get: () => ({ has: () => true }) } } as unknown as Phaser.Scene;
  const sim = new FightSim({ p1: zoroDef, p2: luffyDef, introFrames: 0, roundTime: -1 });
  const fighter = sim.state.fighters[0]; fighter.state = 'attack'; fighter.moveId = move.id;
  const effects = new SkillEffects(scene, { ...framing, add: vi.fn() } as unknown as Phaser.GameObjects.Container);
  return { calls, images, sim, fighter, effects };
}
function runtimeFixture(): AnimeRuntimeManifest {
  // Synthetic eligibility fixture only, not artwork or author point measurements.
  const runtime: AnimeRuntimeManifest = { schemaVersion: 2, characterId: 'zoro', style: 'anime', continuous: true,
    atlas: { image: 'fixture.png', data: 'fixture.json' }, anims: { [move.id]: { frames: move.frames.length, fps: 60, loop: false,
      exposures: move.frames.map((frame, index) => ({ frame: index, ticks: frame.duration })) } }, attachments: {} };
  for (let i = 0; i < move.frames.length; i++) if (move.frames[i]!.hitboxes?.length)
    runtime.attachments[`zoro/${move.id}/${i}`] = { size: { width: 100, height: 100 }, root: { x: 50, y: 99 },
      sockets: { weapon_grip: { x: 40, y: 60 }, weapon_tip: { x: 70, y: 20 } } };
  return runtime;
}
const screen = (value: number) => value / SUBPIXEL;
describe('Zoro V actual-weapon purple material1021', () => {
  it('derives exactly the original five active windows and96ticks with no startup/gap/recovery material', () => {
    expect(move.frames.reduce((sum, frame) => sum + frame.duration, 0)).toBe(96);
    for (let tick = 0; tick < 96; tick++) {
      const index = windows.findIndex(([start, end]) => tick >= start! && tick < end!);
      expect(zoroAsuraPhase1021('zoro', 'attack', move, tick)).toEqual(index < 0 ? null : { index, age: tick - windows[index]![0]!, final: index === 4 });
    }
    expect(zoroAsuraPhase1021('luffy', 'attack', move, 18)).toBeNull();
    expect(zoroAsuraPhase1021('zoro', 'hit_stand', move, 18)).toBeNull();
    expect(zoroAsuraPhase1021('zoro', 'attack', zoroDef.moves[0]!, 18)).toBeNull();
  });
  it('keeps already mirrored actual blade points, including a real mouth blade, and undoes camera once', () => {
    expect(zoroAsuraPose1021(grip, tip, framing)).toEqual({ grip: { x: 100, y: 100 }, tip: { x: 120, y: 50 } });
    expect(zoroAsuraPose1021({ x: 260, y: 230 }, { x: 220, y: 130 }, framing)?.tip.x).toBe(100);
    for (const [a, b] of [[null, tip], [grip, null], [tip, tip], [grip, { x: NaN, y: 10 }]]) expect(zoroAsuraPose1021(a, b, framing)).toBeNull();
    expect(zoroAsuraPose1021(grip, tip, { ...framing, scaleX: 0 })).toBeNull();
  });
  it('rejects incomplete last active bodies/points, invalid points and any new projectile; production stays gated', () => {
    const runtime = runtimeFixture(); expect(zoroAsuraIssues1021('zoro', move, runtime)).toEqual([]);
    expect(rosterMoveFxIssues('zoro', move, undefined, runtime)).toEqual([]);
    delete runtime.attachments[`zoro/${move.id}/9`]!.sockets.weapon_tip;
    expect(rosterMoveFxIssues('zoro', move, undefined, runtime).join(' ')).toContain('weapon_tip');
    const bad = runtimeFixture(); bad.attachments[`zoro/${move.id}/1`]!.sockets.weapon_tip = { x: 100, y: 20 };
    expect(zoroAsuraIssues1021('zoro', move, bad)?.length).toBeGreaterThan(0);
    expect(zoroAsuraIssues1021('zoro', { ...move, projectiles: [{} as never] }, runtimeFixture())?.length).toBeGreaterThan(0);
    expect(zoroAsuraIssues1021('zoro', move)?.length).toBeGreaterThan(0);
    vi.stubEnv('DEV', false); expect(rosterMoveFxIssues('zoro', move, undefined, runtimeFixture()).length).toBeGreaterThan(0);
  });
  it('renders only thin actual weapon arcs; only final active adds3small rays; no body textures, R wind or sim edits', () => {
    const f = fixture(), defBefore = JSON.stringify(zoroDef);
    for (let tick = 0; tick < 96; tick++) {
      f.fighter.stateFrame = tick; const before = JSON.stringify(f.sim.state); f.effects.begin(); const start = f.calls.length;
      f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === 'weapon_grip' ? grip : name === 'weapon_tip' ? tip : null);
      const calls = f.calls.slice(start), phase = zoroAsuraPhase1021('zoro', 'attack', move, tick);
      expect(calls.some(call => call.method === 'lineStyle' && call.args[1] === ZORO_ASURA1021.color)).toBe(!!phase);
      expect(calls.filter(call => call.method === 'lineBetween')).toHaveLength(phase?.final ? 3 : 0);
      expect(calls.some(call => call.method === 'strokeEllipse' || call.method === 'fillTriangle')).toBe(false);
      expect(JSON.stringify(f.sim.state)).toBe(before);
    }
    f.fighter.stateFrame = 47; f.effects.begin(); const start = f.calls.length;
    f.effects.fighters(f.sim, screen, screen, () => true, () => null);
    expect(f.calls.slice(start).some(call => call.method === 'strokePath')).toBe(false);
    expect(f.images).not.toHaveBeenCalled(); expect(JSON.stringify(zoroDef)).toBe(defBefore);
  });
});
