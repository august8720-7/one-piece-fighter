import { describe, expect, it } from 'vitest';
import { Btn, FightSim, px, type FighterDef } from '../../src/core';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { sanjiDef } from '../../src/characters/sanji/def';
import { defaultKeyConfig } from '../../src/input/keymap';
import { ComboPractice, comboFor, createPractice, practiceCommand, trainingChoices } from '../../src/render/ui/comboPractice';
import { PracticePlayback } from '../../src/render/ui/practicePlayback';
import { practiceById, practicesFor } from '../../src/render/ui/rolePractice';

const fighters: Record<string, FighterDef> = { luffy: luffyDef, akainu: akainuDef, sanji: sanjiDef };
const cases = [
  { id: 'luffy', keys: ['U', 'Q'], open: Btn.C, follow: Btn.Skill1, damage: 176, hits: 6 },
  { id: 'sanji', keys: ['K', 'E'], open: Btn.B, follow: Btn.Skill2, damage: 107, hits: 4 },
  { id: 'akainu', keys: ['J', 'U'], open: Btn.A, follow: Btn.C, damage: 110, hits: 2 },
];

function setup(id: string, mirrored = false, classic = false) {
  const drill = comboFor(id) ?? practiceById(id)!;
  const sim = new FightSim({ p1: fighters[drill.character]!, p2: fighters[drill.opponent]!,
    introFrames: 0, roundTime: -1, controlModes: [classic ? 'classic' : 'simple', 'classic'] });
  const session = createPractice(drill);
  const playback = new PracticePlayback();
  session.reset(sim, mirrored);
  session.start();
  function tick(bits = 0) {
    sim.step({ p1: bits, p2: session.dummyInput(sim) });
    session.observe(sim);
    playback.step(sim, session);
  }
  function finish() {
    for (let n = 0; n < 150 && playback.finishing; n++) tick();
    expect(playback.finishing).toBe(false);
    expect(sim.state.fighters.map(fighter => fighter.state)).toEqual(['idle', 'idle']);
  }
  return { sim, session, playback, tick, finish };
}

describe('manual confirms against a dummy that guards after the first contact', () => {
  for (const row of cases) {
    it(`${row.id} keeps the three standalone objectives and uses current keys`, () => {
      const drill = comboFor(row.id)!;
      const def = fighters[row.id]!;
      const bind = defaultKeyConfig(['simple', 'classic']).p1;
      expect(trainingChoices(row.id)).toEqual([...practicesFor(row.id), drill]);
      expect(practiceById(drill.id)).toBeUndefined();
      expect(practiceCommand(def, drill, bind, 'simple', 1).split('  →  ')).toEqual(row.keys);
      expect(practiceCommand(def, drill, { ...bind, C: 'KeyY', Skill2: 'KeyH' }, 'simple', 1))
        .toContain(row.id === 'sanji' ? 'H' : 'Y');
    });
    for (const mirror of [false, true]) for (const classic of [false, true]) {
      it(`${row.id} mirror=${mirror} classic=${classic} lands the whole string`, () => {
        const { sim, session, playback, tick, finish } = setup(row.id, mirror, classic);
        const fwd = mirror ? Btn.Left : Btn.Right;
        const back = mirror ? Btn.Right : Btn.Left;
        const sequence = !classic || row.id === 'akainu' ? [row.follow] : row.id === 'luffy'
          ? [Btn.Down, Btn.Down | fwd, fwd | Btn.A] : [Btn.Down, Btn.Down | back, back | Btn.A];
        tick(row.open);
        for (let t = 0; t < 20 && !sim.hits.length; t++) tick();
        expect(session.dummyInput(sim)).toBe(fwd);
        for (let t = 0; t < 4; t++) tick();
        for (const bits of sequence) tick(bits);
        for (let t = 0; t < 120 && session.status === 'running'; t++) tick();
        expect(session.status, session.message).toBe('passed');
        expect(playback.finishing).toBe(true);
        expect(playback.result).toBe(`${row.hits} 段命中   ${row.damage} 伤害`);
        finish();
        session.reset(sim, mirror);
        expect(session).toBeInstanceOf(ComboPractice);
        expect((session as ComboPractice).hits).toBe(0);
        expect(session.dummyInput(sim)).toBe(0);
      });
    }
    it(`${row.id} rejects a skipped opener, a late followup and an empty swing`, () => {
      const skipped = setup(row.id);
      skipped.tick(row.follow);
      expect(skipped.session.status).toBe('failed');
      const late = setup(row.id);
      late.tick(row.open);
      for (let n = 0; n < 60; n++) late.tick(n === 40 ? row.follow : 0);
      expect(late.session.status).toBe('failed');
      const whiff = setup(row.id);
      whiff.sim.state.fighters[1].x = px(220);
      whiff.tick(row.open);
      for (let n = 0; n < 70; n++) whiff.tick();
      expect(whiff.session.status).toBe('failed');
    });
  }

  it('leaves other roles unchanged', () => {
    expect(trainingChoices('shanks')).toEqual(practicesFor('shanks'));
    expect(comboFor('shanks')).toBeUndefined();
  });

  it('records the original flurry on hit two and still shows the last hit', () => {
    const { tick, session, playback, finish } = setup('sanji.mutton_contacts');
    tick(Btn.Skill2);
    for (let n = 0; n < 60 && session.status === 'running'; n++) tick();
    expect(session.status).toBe('passed');
    expect(playback.result).toContain('2 段');
    finish();
    expect(playback.result).toContain('3 段');
  });

  it('shows the reflected projectile on its way back and waits for recovery', () => {
    const { sim, tick, session, playback, finish } = setup('luffy.balloon_reflect');
    let used = false;
    for (let t = 0; t < 120 && session.status === 'running'; t++) {
      const p = sim.state.projectiles[0];
      const reflect = !used && p && Math.abs(p.x - sim.state.fighters[0].x) < px(90);
      tick(reflect ? Btn.Skill5 : 0);
      if (reflect) used = true;
    }
    expect(session.status).toBe('passed');
    expect(playback.result).toBe('反射成功');
    finish();
    expect(playback.result).toMatch(/回击 [1-9]\d* 伤害/);
    expect(sim.state.projectiles).toHaveLength(0);
  });
});
