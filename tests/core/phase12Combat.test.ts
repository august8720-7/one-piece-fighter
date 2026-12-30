import { describe, expect, it } from 'vitest';
import { Btn, FightSim, GETUP_FRAMES, px, type HitEvent } from '../../src/core';
import { isDoubleTap } from '../../src/core/commands';
import { luffyDef } from '../../src/characters/luffy/def';
import { twinkleDef } from '../../src/characters/twinkle/def';
import { shanksDef } from '../../src/characters/shanks/def';
import { newMatchReport, recordContacts } from '../../src/render/ui/matchReport';
import { factsOf, judge, STAR } from '../../src/render/ui/portTrial';

const make = (p1 = luffyDef, p2 = shanksDef, distance = 45, roundTime = -1) => {
  const sim = new FightSim({ p1, p2, introFrames: 0, roundTime, controlModes: ['simple', 'simple'], gear5Enabled: [true, false] });
  sim.state.fighters[0].x = 0;
  sim.state.fighters[1].x = px(distance);
  return sim;
};
describe('两阶段战斗规则', () => {
  for (const side of [0, 1] as const) for (const state of ['getup', 'block_stand', 'block_crouch'] as const) {
    it(`P${side + 1} · ${state} 结束当帧就能跳、滚或出招`, () => {
      for (const [key, expected] of [[Btn.Up, 'prejump'], [Btn.A | Btn.B, 'roll_fwd'], [Btn.Skill1, 'attack']] as const) {
        const sim = make(luffyDef, luffyDef, 100), f = sim.state.fighters[side];
        f.state = state; f.stun = 1; f.stateFrame = GETUP_FRAMES - 1;
        sim.step({ p1: side ? 0 : key, p2: side ? key : 0 });
        expect(f.state).toBe(expected);
      }
    });
  }
  it('两次独立80伤不能凑成150伤挑战星', () => {
    const sim = make(), report = newMatchReport();
    const hits: HitEvent[] = [];
    for (let i = 0; i < 96; i++) {
      sim.step({ p1: i === 0 ? Btn.Skill4 : i === 71 ? Btn.C : 0, p2: 0 });
      hits.push(...sim.hits);
      recordContacts(report, sim.hits);
    }
    expect(hits.map(e => [e.comboHits, e.comboDamage])).toEqual([[1, 80], [1, 80]]);
    expect(report[0].bestDamage).toBe(80);
    const facts = factsOf(report[0], report[1], sim.state.fighters[0], 96, true);
    expect(judge(4, facts).mark & STAR.goal).toBe(0);
    expect(judge(4, { ...facts, bestDamage: 150 }).mark & STAR.goal).toBe(STAR.goal);
  });
  it('六颗星弹每颗只计一次身体接触并保留硬击倒', () => {
    const sim = make(twinkleDef, luffyDef, 180), [att, target] = sim.state.fighters;
    att.meter = 300;
    const hits: HitEvent[] = [];
    for (let i = 0; i < 180; i++) {
      sim.step({ p1: i === 0 ? Btn.Skill9 : 0, p2: 0 });
      for (const h of sim.hits) {
        expect(target.hardKnockdown).toBe(true);
        hits.push(h);
      }
    }
    expect(hits.map(h => h.damage)).toEqual([56, 50, 44, 39, 33, 28]);
    expect(hits[5]).toMatchObject({ comboHits: 6, comboDamage: 250, projectile: true });
  });
  it('按相对血量判超时，比例相同保持平局', () => {
    for (const [hp1, hp2, winner] of [[960, 970, 0], [480, 525, null], [479, 525, 1]] as const) {
      const sim = make(twinkleDef, luffyDef, 180, 1);
      sim.state.fighters[0].hp = hp1; sim.state.fighters[1].hp = hp2;
      for (let t = 0; t < 60; t++) sim.step({ p1: 0, p2: 0 });
      expect(sim.state.phase).toBe('round_end');
      expect(sim.state.roundWinner).toBe(winner);
    }
  });
  it('切换防御高度不触发后撤，明确的双击仍有效', () => {
    expect(isDoubleTap([1, 2, 2, 4], -1)).toBe(false);
    expect(isDoubleTap([4, 5, 4], -1)).toBe(true);
    expect(isDoubleTap([6, 5, 6], 1)).toBe(true);
  });
});
