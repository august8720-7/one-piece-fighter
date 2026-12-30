import { describe, expect, it } from 'vitest';
import { Btn, FightSim, MAX_METER, px, type FighterDef, type HitEvent } from '../../src/core';
import { akainuDef, luffyDef, twinkleDef, characterAi, characters } from '../../src/characters';
import { Cpu } from '../../src/ai/cpu';

const simple = (a: FighterDef, b: FighterDef, gap: number, facing: 1 | -1 = 1) => {
  const sim = new FightSim({ p1: a, p2: b, introFrames: 0, roundTime: -1, controlModes: ['simple', 'simple'] });
  const [left, right] = sim.state.fighters;
  left.x = -facing * px(gap / 2);
  right.x = -left.x;
  left.facing = facing;
  right.facing = facing === 1 ? -1 : 1;
  return sim;
};

describe('same-step fairness', () => {
  it.each([1, -1] as const)('resolves two eligible untechable command grabs symmetrically, facing %s', facing => {
    const sim = simple(akainuDef, akainuDef, 40, facing);
    const [a, b] = sim.state.fighters;
    a.meter = b.meter = MAX_METER;
    const events: HitEvent[] = [];
    for (let t = 0; t < 100; t++) {
      const skill = t === 0 ? Btn.Skill9 : 0;
      sim.step({ p1: skill, p2: skill });
      events.push(...sim.hits);
    }
    expect(events.map(event => event.kind)).toEqual(['tech']);
    expect(a.hp).toBe(a.def.maxHp);
    expect(b.hp).toBe(a.hp);
    expect(a.meter).toBe(b.meter);
    expect(a.state).toBe('idle');
    expect(b.state).toBe('idle');
    expect(a.x).toBe(-b.x);
  });

  it('preserves the longer hitstop for both sides of a light/heavy trade, independent of player order', () => {
    const play = (flip: boolean) => {
      const sim = simple(luffyDef, luffyDef, 40);
      for (let tick = 0; tick < 25; tick++) {
        const heavy = tick === 0 ? Btn.C : 0, light = tick === 5 ? Btn.A : 0;
        sim.step(flip ? { p1: light, p2: heavy } : { p1: heavy, p2: light });
        if (sim.hits.length === 2) return sim.state.fighters.map(f => f.hitstop);
      }
      throw new Error('fixture failed to trade');
    };
    expect([play(false), play(true)]).toEqual([[11, 11], [11, 11]]);
  });

  it('mirrors vertical ice knockback with the projectile facing', () => {
    const velocity = (facing: 1 | -1) => {
      const sim = simple(characters.aokiji!, luffyDef, 90, facing);
      for (let tick = 0; tick < 120; tick++) {
        sim.step({ p1: tick === 0 ? Btn.Skill4 : 0, p2: 0 });
        if (sim.hits.some(h => h.projectile && h.kind === 'hit')) return sim.state.fighters[1].vx;
      }
      throw new Error('fixture missed');
    };
    expect([velocity(1), velocity(-1)]).toEqual([px(4), -px(4)]);
  });

  it.each([0, 1] as const)('lets P%s roll on the first actionable frame after a real jab', side => {
    const sim = simple(luffyDef, luffyDef, 40);
    const hits: HitEvent[] = [];
    for (let tick = 0; tick <= 25; tick++) {
      const attacker = tick === 0 ? Btn.A : tick === 16 ? Btn.C : 0;
      const defender = tick === 25 ? Btn.A | Btn.B : 0;
      sim.step(side ? { p1: attacker, p2: defender } : { p1: defender, p2: attacker });
      hits.push(...sim.hits);
    }
    expect(hits.map(h => h.moveId)).toEqual(['st_a']);
    expect(sim.state.fighters[side].state).toBe('roll_fwd');
  });

  it('does not key a defensive decision off a just-appeared horizontal star', () => {
    const play = (fire: boolean) => {
      const sim = simple(twinkleDef, akainuDef, 90);
      const cpu = new Cpu(1, characterAi.akainu!, 'normal', 3);
      const inputs: number[] = [];
      for (let tick = 0; tick <= 12; tick++) {
        if (fire && tick === 12) expect(sim.state.projectiles.length).toBe(1);
        const p2 = cpu.input(sim);
        inputs.push(p2);
        sim.step({ p1: fire && tick === 3 ? Btn.Skill1 : 0, p2 });
      }
      return inputs;
    };
    expect(play(true)).toEqual(play(false));
  });
});
