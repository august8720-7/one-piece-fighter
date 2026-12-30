import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Btn, FightSim, Rng, SKILL_BUTTONS } from '../../src/core';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { labubuDef } from '../../src/characters/labubu/def';
import { twinkleDef } from '../../src/characters/twinkle/def';

// 1227: cross-checked against rc6 with scripts/qaReplay.mjs. The original values,
// first differing ticks and changes to recovery/knockback are recorded in docs/进度记录.md.
const expected = [
  { character: 'luffy', ticks: 2400, sha256: 'ea6840740f28b03ced5744cac792659f9e0e3696bca1f8ac6f0d5d73cbce773f' },
  { character: 'akainu', ticks: 2400, sha256: '899aaefb8d0a3890259233741f13744f1dad6474e9ef1ea88820c7449781260f' },
  { character: 'labubu', ticks: 2400, sha256: '1c83d268bd4b37799552f747d50017afc8932ea86d0fd2190a6848567f6531ee' },
  { character: 'twinkle', ticks: 2400, sha256: 'ba3f2732397e4bba4dd20da85fdf6eceb7ed4c55896b03f1d4ec98561ab48ae8' },
];
function replay() {
  return [luffyDef, akainuDef, labubuDef, twinkleDef].map((def, index) => {
    const sim = new FightSim({ p1: def, p2: [akainuDef, labubuDef, twinkleDef, luffyDef][index]!, seed: 37, introFrames: 0, controlModes: ['simple', 'simple'] });
    const rng = new Rng(713 + index), digest = createHash('sha256');
    const keys = [0, Btn.Left, Btn.Right, Btn.Down, Btn.Up, Btn.A, Btn.C, Btn.A | Btn.B, ...SKILL_BUTTONS];
    for (let tick = 0; tick < 2400; tick++) {
      if (tick % 300 === 0) for (const f of sim.state.fighters) f.meter = 300;
      sim.step({ p1: keys[rng.nextInt(keys.length)]!, p2: keys[rng.nextInt(keys.length)]! });
      // Explicit old fields: additive feature/teaching metadata is deliberately excluded.
      digest.update(JSON.stringify({ phase: sim.state.phase, timer: sim.state.timer, wins: sim.state.wins,
        fighters: sim.state.fighters.map(f => [f.state, f.stateFrame, f.x, f.y, f.vx, f.vy, f.hp, f.meter, f.moveId, f.install, f.installFrames, f.fatigueFrames, f.hitstop, f.stun, f.comboHits, f.comboDamage]),
        hits: sim.hits.map(e => [e.frame, e.kind, e.attacker, e.defender, e.moveId, e.damage, e.counter, e.comboHits, e.comboDamage, e.projectile, e.x, e.y]),
        projectiles: sim.state.projectiles, ends: sim.projectileEnds }));
    }
    return { character: def.id, ticks: 2400, sha256: digest.digest('hex') };
  });
}
describe('four-character deterministic replays without awakening', () => {
  it('keeps representative fixed input outcomes with the feature disabled', () => {
    const result = replay();
    expect(result).toEqual(expected);
  });
});
