import { expect, it } from 'vitest';
import { Cpu } from '../../src/ai/cpu';
import { characters, characterAi } from '../../src/characters';
import { rosterCandidates0929 } from '../../src/characters/rosterCandidates0929';
import { Btn, FightSim } from '../../src/core';

// Exercise unpublished logic without registering a candidate for rendering or menu selection.
const pending = rosterCandidates0929.filter(({ def }) => !characters[def.id]);
const opponents = ['sanji', 'labubu', 'twinkle'];
for (const [i, { def, ai }] of pending.entries()) {
  it(`${def.id}: resolves a full first-to-two series and a rematch from either side`, () => {
    for (const side of [0, 1] as const) {
      const opponent = opponents[(i + side) % opponents.length]!;
      const other = characters[opponent]!;
      const seed = 100 + i * 2 + side;
      const sim = new FightSim({ p1: side ? other : def, p2: side ? def : other,
        roundsToWin: 2, roundTime: 99, introFrames: 80, seed });
      for (let game = 0; game < 2; game++) {
        const a = new Cpu(0, side ? characterAi[opponent]! : ai, 'normal', seed + game);
        const b = new Cpu(1, side ? ai : characterAi[opponent]!, 'normal', seed + game + 100);
        let strikes = 0;
        for (let t = 0; t < 36000 && sim.state.phase !== 'match_end'; t++) {
          sim.step({ p1: a.input(sim), p2: b.input(sim) });
          strikes += sim.hits.filter(h => h.damage > 0).length;
        }
        expect(sim.state.phase).toBe('match_end');
        expect(Math.max(...sim.state.wins)).toBe(2);
        expect(strikes).toBeGreaterThan(0);
        expect(sim.state.projectiles).toHaveLength(0);
        sim.step({ p1: side === 0 ? Btn.Start : 0, p2: side === 1 ? Btn.Start : 0 });
        expect(sim.state.phase).toBe('intro');
        expect(sim.state.wins).toEqual([0, 0]);
        expect(sim.state.fighters[side].def.id).toBe(def.id);
        for (const f of sim.state.fighters) {
          expect(f.meter).toBe(0);
          expect(f.hp).toBe(f.def.maxHp);
        }
      }
    }
    expect(characters[def.id]).toBeUndefined();
  });
}
