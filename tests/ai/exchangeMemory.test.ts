import { expect, it } from 'vitest';
import { ExchangeMemory } from '../../src/ai/exchangeMemory';
import { Cpu } from '../../src/ai/cpu';
import { Btn, FightSim, type HitEvent } from '../../src/core';
import { characters, characterAi } from '../../src/characters';
import { DIFFICULTY, type AiProfile } from '../../src/ai/types';

function contact(attacker: 0 | 1, projectile = false): HitEvent {
  return { frame: 1, moveId: 'attack', attacker, defender: attacker ? 0 : 1, kind: 'block', damage: 0,
    counter: false, comboDamage: 0, comboHits: 0, projectile, x: 0, y: 0 };
}
it('does not count a multi-hit string as repeated choices, waits for reaction and consumes the read once', () => {
  const memory = new ExchangeMemory();
  const blocked = contact(0);
  const pair = [{ moveInstance: 1 }, { moveInstance: 0 }];
  for (let t = 1; t < 40; t++) memory.observe(0, [blocked], t, pair, 12);
  expect(memory.take(40)).toBeNull();
  pair[0]!.moveInstance++;
  memory.observe(0, [blocked], 52, pair, 12);
  expect(memory.take(63)).toBeNull();
  expect(memory.take(64)).toBe('guard');
  expect(memory.take(65)).toBeNull();
});
it('a stale read or a new round never supplies a defensive answer', () => {
  const memory = new ExchangeMemory();
  const pair = [{ moveInstance: 1 }, { moveInstance: 0 }];
  const see = (t: number) => {
    pair[1]!.moveInstance++;
    memory.observe(0, [contact(1, true)], t, pair, 6);
  };
  see(1); see(300);
  expect(memory.take(310)).toBeNull();
  see(314);
  expect(memory.take(425)).toBeNull();
  see(430); see(455); memory.reset();
  expect(memory.take(466)).toBeNull();
});

it.each([0, 1] as const)('side %i waits for two distinct visible shots and a full reaction before a learned roll', side => {
  const wait = [{ weight: 1, action: { kind: 'wait' as const, frames: 4 } }];
  const profile: AiProfile = { far: wait, mid: wait, close: wait, closeRange: 55, midRange: 145,
    projectileAnswer: [], antiAir: [], okizeme: [], followups: [] };
  let replies = 0;
  for (let seed = 0; seed < 20; seed++) {
    const sim = new FightSim({ p1: side ? characters.akainu! : characters.shanks!,
      p2: side ? characters.shanks! : characters.akainu!, controlModes: side ? ['simple', 'classic'] : ['classic', 'simple'],
      introFrames: 0, roundTime: -1 });
    const cpu = new Cpu(side, profile, 'hard', 417 + seed * 11);
    const observed = new Set<number>();
    let secondSeen = Infinity;
    for (let tick = 0; tick < 480; tick++) {
      for (const shot of sim.state.projectiles) {
        if (shot.owner === side) continue;
        observed.add(shot.moveInstance);
        if (observed.size === 2 && secondSeen === Infinity) secondSeen = tick;
      }
      const bits = cpu.input(sim);
      if ((bits & (Btn.A | Btn.B)) === (Btn.A | Btn.B)) {
        expect(tick - secondSeen).toBeGreaterThanOrEqual(DIFFICULTY.hard.reaction);
        replies++;
        break;
      }
      const fire = tick % 6 ? 0 : Btn.Skill2;
      sim.step(side ? { p1: fire, p2: bits } : { p1: bits, p2: fire });
    }
  }
  expect(replies).toBeGreaterThan(0);
});
it('changing the hidden human command history does not change CPU decisions for the same visible exchange', () => {
  for (const id of Object.keys(characters)) {
    const make = () => new FightSim({ p1: characters.luffy!, p2: characters[id]!, introFrames: 0, roundTime: -1 });
    const real = make(), other = make();
    const first = new Cpu(1, characterAi[id]!, 'hard', 482), second = new Cpu(1, characterAi[id]!, 'hard', 482);
    for (let i = 0; i < 120; i++) {
      const human = other.state.fighters[0];
      const { bits, prevBits, history, buffered } = human;
      human.bits = Btn.Skill9; human.prevBits = Btn.Left;
      human.history = [6, 2, 3];
      human.buffered = { bits: Btn.A, pressed: Btn.A, facing: 1, motions: ['623'] };
      const p2 = first.input(real);
      expect(second.input(other)).toBe(p2);
      Object.assign(human, { bits, prevBits, history, buffered });
      const input = { p1: i % 23 === 0 ? Btn.C : Btn.Right, p2 };
      real.step(input); other.step(input);
    }
  }
});
