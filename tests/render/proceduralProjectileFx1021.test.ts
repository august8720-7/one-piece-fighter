import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FightSim, SKILL_BUTTONS, SUBPIXEL, type FighterDef, type ProjectileEndEvent } from '../../src/core';
import { zoroDef } from '../../src/characters/zoro/def';
import { kizaruDef } from '../../src/characters/kizaru/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { exposureIndex, type AnimeRuntimeManifest } from '../../src/render/animations';
import { sampleMoveIssues } from '../../src/render/anime/sampleMode';
import { SkillEffects } from '../../src/render/fx/SkillEffects';
import { projectileMaterial, projectileMoveMaterial } from '../../src/render/fx/movePresentation';
import { proceduralEmitterActive1021, proceduralEmitterPoint1021, proceduralMoveIssues1021,
  PROCEDURAL_PROJECTILES1021, PROJECTILE_EMITTER_SOCKET1021 } from '../../src/render/fx/proceduralProjectileFx1021';
import { RENDER_SCALE } from '../../src/render/screen';

vi.mock('phaser', () => ({ default: {} }));
const screen = (value: number) => value / SUBPIXEL;
beforeEach(() => { vi.stubEnv('DEV', true); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929' } }); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function fixture(def: FighterDef) {
  const calls: { method: string; args: unknown[] }[] = [];
  const graphics = new Proxy({}, { get: (_target, method) => (...args: unknown[]) => { calls.push({ method: String(method), args }); return graphics; } }) as Phaser.GameObjects.Graphics;
  const images = vi.fn(() => graphics), createGraphics = vi.fn(() => graphics);
  const scene = { add: { graphics: createGraphics, image: images }, textures: { exists: () => true, get: () => ({ has: () => true }) } } as unknown as Phaser.Scene;
  const framing = { x: 20, y: 30, scaleX: 2, scaleY: 2, add: vi.fn() };
  const effects = new SkillEffects(scene, framing as unknown as Phaser.GameObjects.Container);
  const sim = new FightSim({ p1: def, p2: luffyDef, introFrames: 0, roundTime: -1, controlModes: ['simple', 'classic'] });
  return { calls, graphics, images, effects, sim, createGraphics };
}
function syntheticRuntime(def: FighterDef, moveId = def.skillSlots![0]): AnimeRuntimeManifest {
  // Schema/eligibility fixture only. Its test socket is not adopted artwork or an author measurement.
  const move = def.moves.find(move => move.id === moveId)!;
  const frames = move.frames.map((frame, index) => ({ frame: index, ticks: frame.duration }));
  const runtime: AnimeRuntimeManifest = { schemaVersion: 2, characterId: def.id, style: 'anime', continuous: true,
    atlas: { image: 'fixture.png', data: 'fixture.json' }, anims: {}, attachments: {} };
  const emitterFrames = new Set(move.projectiles!.flatMap(spawn => [0, 1, 2].map(offset => exposureIndex(frames, spawn.frame + offset, false))));
  for (const name of [move.id, 'hit_air', 'knockdown', 'getup']) {
    runtime.anims[name] = { frames: name === move.id ? frames.length : 1, fps: 60, loop: false, exposures: name === move.id ? frames : [{ frame: 0, ticks: 1 }] };
    for (let index = 0; index < runtime.anims[name]!.frames; index++) runtime.attachments[`${def.id}/${name}/${index}`] = {
      size: { width: 100, height: 100 }, root: { x: 50, y: 100 }, sockets: emitterFrames.has(index) ? { [PROJECTILE_EMITTER_SOCKET1021]: { x: 60, y: 30 } } : {},
    };
  }
  return runtime;
}

describe('five explicit non-character procedural projectile materials1021', () => {
  for (const [def, slot] of [[zoroDef, 0], [kizaruDef, 0], [zoroDef, 7], [kizaruDef, 6], [kizaruDef, 8]] as const) {
    const move = def.moves.find(move => move.id === def.skillSlots![slot])!;
    const kind = move.projectiles![0]!.kind;
    it(`${def.id}/${move.id}: requires the actual emission frame point without pretending missing body/points are complete`, () => {
      const runtime = syntheticRuntime(def, move.id);
      expect(proceduralMoveIssues1021(def.id, move, runtime)).toEqual([]);
      expect(sampleMoveIssues(move, runtime, runtime)).toEqual([]);
      delete runtime.attachments[`${def.id}/${move.id}/1`]!.sockets[PROJECTILE_EMITTER_SOCKET1021];
      expect(sampleMoveIssues(move, runtime, runtime).join(' ')).toContain('实量发射点');
      delete runtime.anims[move.id];
      expect(sampleMoveIssues(move, runtime, runtime)).toEqual([`缺少出招动作 ${move.id}`]);
      expect(proceduralMoveIssues1021(def.id, { ...move, projectiles: [{ ...move.projectiles![0]!, kind: 'undeclared' }] }, syntheticRuntime(def, move.id))!.join(' ')).toContain('undeclared');
      expect(proceduralMoveIssues1021('luffy', move, runtime)).toBeNull();
    });
    it(`${def.id}/${move.id}: legal skill input creates a real projectile; rendering follows its already advanced position without editing sim`, () => {
      const f = fixture(def);
      f.sim.state.fighters[0].meter = 3000;
      f.sim.step({ p1: SKILL_BUTTONS[slot]!, p2: 0 });
      for (let tick = 0; tick < 30 && !f.sim.state.projectiles.length; tick++) f.sim.step({ p1: 0, p2: 0 });
      const p = f.sim.state.projectiles[0]!; expect(p?.kind).toBe(kind);
      const before = JSON.stringify(f.sim.state), box = f.sim.projectileBox(p);
      f.effects.begin(); expect(f.effects.projectile(p, f.sim, screen, screen)).toBe(true);
      const center = { x: screen(box.x + box.w / 2), y: screen(box.y + box.h / 2) };
      if (def.id === 'kizaru') {
        const line = f.calls.find(call => call.method === 'lineBetween')!;
        expect(line.args).toEqual([center.x - box.w / SUBPIXEL * RENDER_SCALE * 0.43, center.y,
          center.x + box.w / SUBPIXEL * RENDER_SCALE * 0.43, center.y]);
      } else {
        const line = f.calls.find(call => call.method === 'moveTo')!;
        expect(line.args[0]).toBeCloseTo(center.x + box.w / SUBPIXEL * RENDER_SCALE * (0.35 - 0.62));
        expect(line.args[1]).toBeCloseTo(center.y - box.h / SUBPIXEL * RENDER_SCALE * 0.46);
      }
      expect(JSON.stringify(f.sim.state)).toBe(before); expect(f.images).not.toHaveBeenCalled();
      expect(f.createGraphics).toHaveBeenCalledOnce();
      expect(projectileMaterial(kind)).toBe(def.id); expect(projectileMoveMaterial(move.id)).toBe(def.id);
      f.effects.begin(); f.effects.projectile({ ...p, owner: 1, facing: -1, reflected: true }, f.sim, screen, screen);
      expect(f.calls.some(call => call.method === 'lineStyle' && call.args[1] === 0x89dfff)).toBe(true);
      expect(f.createGraphics).toHaveBeenCalledOnce();
    });
    it(`${def.id}/${move.id}: caster glow appears only at the measured current-frame socket in the three real cast ticks`, () => {
      const f = fixture(def), fighter = f.sim.state.fighters[0], spawn = move.projectiles![0]!.frame;
      fighter.state = 'attack'; fighter.moveId = move.id;
      for (const tick of [spawn - 1, spawn, spawn + 1, spawn + 2, spawn + 3]) {
        fighter.stateFrame = tick; f.effects.begin(); const start = f.calls.length;
        f.effects.fighters(f.sim, screen, screen, () => true, (_player, name) => name === PROJECTILE_EMITTER_SOCKET1021 ? { x: 220, y: 130 } : null);
        const circles = f.calls.slice(start).filter(call => call.method === 'fillCircle');
        expect(circles.length > 0).toBe(proceduralEmitterActive1021(def.id, move, tick));
        for (const circle of circles) expect(circle.args.slice(0, 2)).toEqual([100, 50]);
      }
      fighter.stateFrame = spawn; f.effects.begin(); const start = f.calls.length;
      f.effects.fighters(f.sim, screen, screen, () => true, () => null);
      expect(f.calls.slice(start).some(call => call.method === 'fillCircle')).toBe(false);
      expect(f.images).not.toHaveBeenCalled();
    });
    it(`${def.id}/${move.id}: real end pose leaves at most six ticks; reset events and missing pose add no invented body`, () => {
      const f = fixture(def), spawn = move.projectiles![0]!;
      const event: ProjectileEndEvent = { id: 1, kind, owner: 1, moveId: move.id, x: 400, y: 500, frame: 10, reason: 'timeout' };
      const pose = { box: spawn.box, facing: -1 as const, reflected: true };
      f.effects.projectileEnd(event); f.effects.begin(); f.effects.finish(screen, screen);
      expect(f.createGraphics).not.toHaveBeenCalled();
      f.effects.projectileEnd(event, pose); f.effects.begin(); f.effects.finish(screen, screen);
      expect(f.createGraphics).toHaveBeenCalledOnce();
      for (let tick = 0; tick < 6; tick++) f.effects.tick();
      f.effects.begin(); const start = f.calls.length; f.effects.finish(screen, screen);
      expect(f.calls.slice(start).some(call => call.method === 'lineStyle')).toBe(false);
      f.effects.projectileEnd({ ...event, reason: 'hit' }, pose);
      f.effects.projectileEnd({ ...event, reason: 'round_reset' }, pose);
      f.effects.begin(); const after = f.calls.length; f.effects.finish(screen, screen);
      expect(f.calls.slice(after).some(call => call.method === 'lineStyle')).toBe(false);
    });
  }
  it('keeps unsupported kinds outside this contract and rejects invalid/missing emitter coordinates', () => {
    expect(Object.keys(PROCEDURAL_PROJECTILES1021)).toEqual(['zoro_pound_slash', 'zoro_great_pound_slash', 'kizaru_finger_beam', 'kizaru_beam_barrage', 'kizaru_radiant_beam']);
    expect(proceduralEmitterPoint1021(null)).toBeNull();
    expect(proceduralEmitterPoint1021({ x: NaN, y: 1 })).toBeNull();
    expect(proceduralEmitterPoint1021({ x: 1, y: 2 }, { x: 0, y: 0, scaleX: 0, scaleY: 1 })).toBeNull();
    expect(proceduralEmitterPoint1021({ x: 420, y: 180 }, { x: 20, y: 30, scaleX: 2, scaleY: 3 })).toEqual({ x: 200, y: 50 });
    const f = fixture(zoroDef);
    expect(f.effects.projectile({ kind: 'unregistered' } as never, f.sim, screen, screen)).toBe(false);
    expect(f.createGraphics).not.toHaveBeenCalled();
  });
});
