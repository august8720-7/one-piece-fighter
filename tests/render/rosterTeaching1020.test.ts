import { describe, expect, it } from 'vitest';
import { Btn, FightSim, SKILL_BUTTONS, px, type FighterDef, type HitEvent } from '../../src/core';
import { rosterCandidates0929 } from '../../src/characters/rosterCandidates0929';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { defaultKeyConfig } from '../../src/input/keymap';
import { ROSTER_TEACHING1020, ROSTER_PRACTICES1020 } from '../../src/render/ui/rosterTeaching1020';
import { ROLE_PLAYSTYLES, roleChoiceLines } from '../../src/render/ui/rolePlaystyles';
import { practicesFor, RolePracticeSession, type RolePracticeDef } from '../../src/render/ui/rolePractice';
import { tutorialInstruction, tutorialSpecial, tutorialStepDone, type TutorialContext } from '../../src/render/ui/tutorialSteps';

const defs: Record<string, FighterDef> = Object.fromEntries([luffyDef, akainuDef, ...rosterCandidates0929.map(item => item.def)].map(def => [def.id, def]));
function fixture(practice: RolePracticeDef, mirrored = false) {
  const def = defs[practice.character]!;
  const sim = new FightSim({ p1: def, p2: defs[practice.opponent]!, introFrames: 0, roundTime: -1, controlModes: ['simple', 'classic'] });
  const session = new RolePracticeSession(practice); session.reset(sim, mirrored); session.start();
  const bits = SKILL_BUTTONS[def.skillSlots!.indexOf(practice.moveId)]!;
  const events: HitEvent[] = [];
  const tick = (p1 = 0) => { sim.step({ p1, p2: session.dummyInput(sim) }); events.push(...sim.hits); session.observe(sim); };
  return { sim, session, bits, tick, events };
}

describe('17 real-data teaching contracts1020', () => {
  it('adds exactly17 distinct roles/51 distinct practices and preserves unknown-role errors', () => {
    expect(ROSTER_TEACHING1020).toHaveLength(17); expect(ROSTER_PRACTICES1020).toHaveLength(51);
    expect(new Set(ROSTER_PRACTICES1020.map(practice => practice.id)).size).toBe(51);
    expect(() => tutorialSpecial('nonexistent')).toThrow('未知教学角色');
  });
  for (const role of ROSTER_TEACHING1020) it(`${role.id}: tutorial, three card choices and practice IDs match actual def/moves`, () => {
    const def = defs[role.id]!, selected = tutorialSpecial(role.id);
    const move = def.moves.find(move => move.id === selected.moveId)!;
    expect(selected.moveId).toBe(def.skillSlots![0]); expect(selected.name).toBe(move.name);
    expect(move.input).toMatchObject({ stance: 'stand', motion: '236', button: Btn.A | Btn.C });
    expect(ROLE_PLAYSTYLES[role.id]!.choices.map(choice => choice.moveId)).toEqual(practicesFor(role.id).map(practice => practice.moveId));
    for (const practice of role.practices) {
      expect(def.skillSlots).toContain(practice.moveId);
      const selected = def.moves.find(move => move.id === practice.moveId)!;
      if (practice.result === 'grab') expect(selected.throwData).toBeDefined();
      if (practice.result === 'reflect') expect(selected.reflect).toBe(true);
      if (practice.contact === 'projectile') expect(selected.projectiles?.length).toBeGreaterThan(0);
    }
    const keys = defaultKeyConfig(['simple', 'simple']); keys.p1.Skill1 = 'KeyY'; keys.p1.A = 'KeyX';
    expect(tutorialInstruction('special', role.id, keys, 1, 'simple')).toContain(`按 Y ${move.name}`);
    expect(tutorialInstruction('special', role.id, keys, -1)).toContain('S → S+A → A+X');
    expect(roleChoiceLines(def, keys.p1, 'simple', 1)).toHaveLength(3);
    const context: TutorialContext = { p1Bits: 0, p1State: 'attack', p1MoveId: move.id, p1CharId: role.id, p2ComboHits: 0, events: [] };
    expect(tutorialStepDone('special', context)).toBe(false);
  });
  for (const practice of ROSTER_PRACTICES1020) it(`${practice.id}: one legal-input deterministic contact example`, () => {
    const f = fixture(practice); let used = false;
    for (let t = 0; t < 600 && f.session.status === 'running'; t++) {
      const [p1, p2] = f.sim.state.fighters;
      let bits = 0;
      if (practice.result === 'grab') {
        if (Math.abs(p2.x - p1.x) > px(40)) bits = Btn.Right;
        else if (!used) { bits = f.bits; used = true; }
      } else if (practice.result === 'reflect') {
        const incoming = f.sim.state.projectiles.find(projectile => projectile.owner === 1);
        if (!used && incoming && Math.abs(incoming.x - p1.x) < px(90)) { bits = f.bits; used = true; }
      } else if (!used && t === (practice.result === 'air' ? 30 : 0)) { bits = f.bits; used = true; }
      f.tick(bits);
    }
    expect(f.session.status, JSON.stringify({ message: f.session.message, elapsed: f.session.elapsed,
      last: f.events.slice(-2).map(event => ({ kind: event.kind, move: event.moveId, projectile: event.projectile, airborne: event.defenderBefore?.airborne })),
      state: f.sim.state.fighters.map(fighter => ({ id: fighter.def.id, state: fighter.state, move: fighter.moveId, x: fighter.x / 256, y: fighter.y / 256 })) })).toBe('passed');
    expect(f.events.some(event => event.attacker === 0 && ['hit', 'reflect'].includes(event.kind))).toBe(true);
    if (tutorialSpecial(practice.character).moveId === practice.moveId) {
      expect(tutorialStepDone('special', { p1Bits: 0, p1State: 'attack', p1MoveId: practice.moveId,
        p1CharId: practice.character, p2ComboHits: 0, events: f.events })).toBe(true);
    }
  });
  it('a projectile practice cannot pass from an empty shot or a different move', () => {
    const practice = ROSTER_PRACTICES1020.find(practice => practice.id === 'kizaru.beam_lane')!;
    const f = fixture(practice); f.sim.state.fighters[1].x = px(-350);
    f.tick(f.bits); for (let tick = 0; tick < 150; tick++) f.tick();
    expect(f.session.status).toBe('running');
    expect(f.events.filter(event => event.attacker === 0 && event.moveId === practice.moveId)).toHaveLength(0);
  });
  it('new projectile air exercise cannot pass from hitting a grounded target', () => {
    const practice = ROSTER_PRACTICES1020.find(practice => practice.id === 'beckman.upshot_air')!;
    const f = fixture({ ...practice, script: 'stand', distance: 55 });
    f.tick(f.bits); for (let tick = 0; tick < 120 && f.session.status === 'running'; tick++) f.tick();
    expect(f.events.some(event => event.attacker === 0 && event.kind === 'hit')).toBe(true);
    expect(f.session.status).toBe('failed');
  });
});
