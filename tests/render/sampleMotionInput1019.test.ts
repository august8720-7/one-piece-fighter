import { describe, expect, it } from 'vitest';
import { Btn, FightSim, px, totalFrames, type FighterDef } from '../../src/core';
import { sanjiDef } from '../../src/characters/sanji/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { AnimeSampleController, createSampleFighter, sampleCapabilities } from '../../src/render/anime/sampleMode';
import type { AnimeRuntimeManifest } from '../../src/render/animations';

// Gate fixtures only; the actual on-disk runtime inventory is recorded separately in the diagnostic receipt.
function art(def: FighterDef, moves: readonly string[]): AnimeRuntimeManifest {
  const runtime: AnimeRuntimeManifest = { schemaVersion: 1, characterId: def.id, style: 'anime',
    continuous: true, atlas: { image: 'fixture.png', data: 'fixture.json' }, anims: {}, attachments: {} };
  for (const id of ['idle', 'walk_fwd', 'walk_back', 'crouch', 'block_stand', 'block_crouch',
    'hit_stand', 'hit_crouch', 'hit_air', 'knockdown', 'getup', ...moves]) {
    const move = def.moves.find(item => item.id === id);
    runtime.anims[id] = { frames: 1, fps: 60, loop: !move, pixelArt: false,
      exposures: [{ frame: 0, ticks: move ? totalFrames(move) : 8 }] };
    runtime.attachments[`${def.id}/${id}/0`] = {
      size: { width: 40, height: 80 }, root: { x: 20, y: 80 }, sockets: {},
    };
  }
  return runtime;
}

describe('sample native double-quarter motion without a missing dash', () => {
  it.each([1, -1] as const)('retains core-native 2→6→2→6+kick with short releases (facing=%s)', facing => {
    const ownArt = art(sanjiDef, ['st_a', 'ult_ifrit_finale']), targetArt = art(luffyDef, ['st_a']);
    const own = createSampleFighter(sanjiDef, ownArt, { opponentRuntime: targetArt });
    const target = createSampleFighter(luffyDef, targetArt, { opponentRuntime: ownArt });
    expect(own.moves.map(move => move.id)).toEqual(['ult_ifrit_finale', 'st_a']);
    const sim = new FightSim({ p1: own, p2: target, introFrames: 0, roundTime: -1 });
    const fighter = sim.state.fighters[0];
    fighter.x = 0; fighter.facing = facing; fighter.meter = 300;
    sim.state.fighters[1].x = px(90 * facing);
    sim.state.fighters[1].facing = facing === 1 ? -1 : 1;
    const capabilities = sampleCapabilities(ownArt);
    expect(capabilities.dash).toBe(false);
    const controller = new AnimeSampleController(1, [capabilities, sampleCapabilities(targetArt)]);
    controller.mode = 'human';
    const forward = facing === 1 ? Btn.Right : Btn.Left;
    const sequence = [
      ...Array<number>(24).fill(forward), 0,
      ...Array<number>(12).fill(Btn.Down), 0,
      forward, forward, 0,
      ...Array<number>(12).fill(Btn.Down), 0,
      forward | Btn.B,
    ];
    const sourceBefore = JSON.stringify(sanjiDef);
    for (const bits of sequence) {
      const before = JSON.stringify(sim.state);
      const input = controller.input(sim, { p1: bits, p2: 0 });
      expect(JSON.stringify(sim.state)).toBe(before);
      expect(input.p1).toBe(bits);
      sim.step(input);
      expect(['dash', 'backdash']).not.toContain(fighter.state);
    }
    expect(fighter.state).toBe('attack');
    expect(fighter.moveId).toBe('ult_ifrit_finale');
    expect(fighter.meter).toBe(0);
    expect(JSON.stringify(sanjiDef)).toBe(sourceBefore);
  });
});
