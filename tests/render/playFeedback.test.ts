import { describe, expect, it, vi } from 'vitest';
import { Btn, FightSim, px } from '../../src/core';
import { sanjiDef } from '../../src/characters/sanji/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { sanjiAi } from '../../src/characters/sanji/ai';
import { Cpu } from '../../src/ai/cpu';
import { defaultKeyConfig } from '../../src/input/keymap';
import { fighterBrief } from '../../src/render/ui/fighterBrief';
import { newMatchReport, recordContacts } from '../../src/render/ui/matchReport';
import { fightHint } from '../../src/render/hud/fightHint';
import { SkillClicks } from '../../src/render/hud/SkillBar';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
const bindings = defaultKeyConfig(['simple', 'simple']);
const simAt = (gap: number) => {
  const sim = new FightSim({ p1: sanjiDef, p2: luffyDef, introFrames: 0, controlModes: ['simple', 'classic'] });
  sim.state.fighters[0].x = px(-gap / 2);
  sim.state.fighters[1].x = px(gap / 2);
  return sim;
};

describe('playable PC feedback', () => {
  it('uses current bindings for human players and offers CPU advice without keypad commands', () => {
    for (const def of [luffyDef, akainuDef, sanjiDef]) {
      const cpu = fighterBrief(def, bindings.p2, 'classic', -1, 'cpu');
      expect(cpu.lines).toHaveLength(3);
      expect(cpu.lines.join(' ')).not.toMatch(/Num|↓|→/);
      const player = fighterBrief(def, { ...bindings.p1, B: 'KeyH', C: 'KeyY' }, 'simple', 1, 'player');
      expect(player.footer).toContain(def === sanjiDef ? 'H' : 'Y');
    }
  });

  it('sends one skill per press, leaves direction and second player intact, and cannot spend missing meter', () => {
    const mouse = new SkillClicks(), sim = simAt(46);
    mouse.press(0, 8);
    const raw = { p1: Btn.Right, p2: Btn.Down };
    const frame = mouse.take(raw);
    expect(frame.p1).toBe(Btn.Right | Btn.Skill9);
    expect(frame.p2).toBe(Btn.Down);
    sim.step(frame);
    expect(sim.skillFeedback[0]?.reason).toBe('meter');
    expect(sim.state.fighters[0].meter).toBe(0);
    expect(mouse.take(raw)).toBe(raw);
    mouse.press(0, 1); mouse.clear();
    expect(mouse.take(raw)).toBe(raw);
    mouse.press(0, 0);
    sim.step(mouse.take({ p1: 0, p2: 0 }));
    expect(sim.state.fighters[0].moveId).toBe('sp_neck_kick');
  });

  it('latches a mouse tap, holds movement and clears it on interruption', () => {
    const clicks = new SkillClicks(), neutral = { p1: 0, p2: Btn.Left };
    clicks.hold(Btn.Right);
    expect(clicks.take(neutral)).toMatchObject({ p1: Btn.Right, p2: Btn.Left, repressed: [Btn.Right, 0] });
    expect(clicks.take(neutral)).toMatchObject({ p1: Btn.Right, repressed: [0, 0] });
    clicks.release();
    expect(clicks.take(neutral)).toBe(neutral);
    clicks.hold(Btn.A); clicks.release();
    expect(clicks.take(neutral).p1).toBe(Btn.A);
    expect(clicks.take(neutral).p1).toBe(0);
    clicks.hold(Btn.Down); clicks.clear();
    expect(clicks.take(neutral)).toBe(neutral);
  });

  it('changes its advice at real contact, and derives the report from one full string', () => {
    const sim = simAt(46), report = newMatchReport();
    const hint = () => fightHint(sim, bindings.p1);
    expect(fightHint(simAt(180), bindings.p1)).toContain('跑近');
    expect(hint()).toContain('试试 K');
    let confirmed = false;
    for (let t = 0; t < 100; t++) {
      sim.step({ p1: t === 0 ? Btn.B : t === 10 ? Btn.Skill2 : 0, p2: 0 });
      recordContacts(report, sim.hits);
      if (hint().includes('现在接 E')) confirmed = true;
    }
    expect(confirmed).toBe(true);
    expect(report[0]).toMatchObject({ hits: 4, longest: 4, bestDamage: 107, counters: 0 });
    expect(report[1].hits).toBe(0);
    expect(newMatchReport()[0].hits).toBe(0);
  });

  it('defended hits give credit to the defender, never to an attacker combo or a spendable confirm', () => {
    const sim = simAt(46), report = newMatchReport();
    const cpu = new Cpu(0, sanjiAi, 'hard', 12);
    for (let t = 0; t < 60; t++) {
      sim.step({ p1: t === 0 ? Btn.Skill2 : 0, p2: Btn.Down | Btn.Right });
      recordContacts(report, sim.hits);
      cpu.input(sim);
      expect(fightHint(sim, bindings.p1)).not.toContain('现在接');
    }
    expect(report[1].blocks).toBeGreaterThan(0);
    expect(report[0].hits).toBe(0);
    expect(cpu.followupChecks).toBe(0);
  });

  it('does not announce stun after a launch has ended and the player can attack again', () => {
    const sim = simAt(46);
    const p = sim.state.fighters[0];
    p.stun = 1;
    p.state = 'hit_stand';
    expect(fightHint(sim, bindings.p1)).toContain('正在受击');
    p.state = 'idle';
    expect(fightHint(sim, bindings.p1)).toContain('试试 K');
    sim.step({ p1: Btn.Skill1, p2: 0 });
    expect(p.moveId).toBe('sp_neck_kick');
    expect(fightHint(sim, bindings.p1)).not.toContain('正在受击');
  });
});
