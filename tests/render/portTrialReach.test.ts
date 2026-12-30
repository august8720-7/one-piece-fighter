import { describe, expect, it } from 'vitest';
import { Btn, FightSim, SKILL_BUTTONS, firstActiveFrame, px, type FighterDef } from '../../src/core';
import { characters, characterAi } from '../../src/characters';
import { Cpu } from '../../src/ai/cpu';
import { PORT_PICKS, portStart } from '../../src/render/ui/portFlow';
import { newMatchReport, recordContacts } from '../../src/render/ui/matchReport';
import { BURST_DAMAGE, COMBO_HITS, GUARD_BLOCKS, STAR, factsOf, judge } from '../../src/render/ui/portTrial';

const KEYS: Readonly<Record<string, number>> = {
  A: Btn.A, B: Btn.B, C: Btn.C, D: Btn.D,
  '2A': Btn.Down | Btn.A, '2B': Btn.Down | Btn.B, '2C': Btn.Down | Btn.C, '2D': Btn.Down | Btn.D,
  ...Object.fromEntries(SKILL_BUTTONS.map((bit, i) => [`S${i + 1}`, bit])),
};

/**
 * One-button controls, point-blank, against a standing opponent that never guards.
 * Each next key is pressed on the step after the previous move connects.
 */
function play(hero: FighterDef, foe: FighterDef, route: string) {
  const keys = route.split(' ').map(name => KEYS[name]!);
  const sim = new FightSim({ p1: hero, p2: foe, introFrames: 0, roundTime: -1, controlModes: ['simple', 'classic'] });
  const [a, b] = sim.state.fighters;
  a.x = px(-8);
  b.x = px(8);
  const report = newMatchReport();
  let next = 0, press = true, meter = a.meter, spent = false;
  for (let t = 0; t < 320; t++) {
    const bits = press ? keys[next] ?? 0 : 0;
    if (press) next++;
    press = false;
    sim.step({ p1: bits, p2: 0 });
    recordContacts(report, sim.hits);
    if (a.meter < meter) spent = true;
    meter = a.meter;
    if (next < keys.length && sim.hits.some(event => event.attacker === 0 && event.kind === 'hit' && event.damage > 0)) press = true;
  }
  return { ...report[0], spent };
}

/** Found once by a three-move search over the normals and the nine skill keys; replayed here. */
const ROUTES: Readonly<Record<string, { combo: readonly string[]; burst: readonly string[] }>> = {
  luffy: { combo: ['B D S1'], burst: ['B D S3'] },
  sanji: { combo: ['B S2'], burst: ['B C S5'] },
  akainu: { combo: ['2A 2C S1'], burst: ['2A 2C S1'] },
  aokiji: { combo: ['B C S4'], burst: ['B D S4'] },
  shanks: { combo: ['B C S4', 'B C S3'], burst: ['B C S1', 'B C S4', 'B C S3'] },
  labubu: { combo: ['S2'], burst: ['B C S4'] },
  twinkle: { combo: ['B C S2', 'B D S4', 'B D S2'], burst: ['B D S4', 'B C S2', 'B D S2'] },
};

describe('every fighter can reach every arena goal', () => {
  it.each(PORT_PICKS)('%s lands a three-hit combo and a 150 damage combo on all six opponents without spending meter', hero => {
    const routes = ROUTES[hero]!;
    for (const foe of PORT_PICKS) {
      if (foe === hero) continue;
      const combos = routes.combo.map(route => play(characters[hero]!, characters[foe]!, route));
      const bursts = routes.burst.map(route => play(characters[hero]!, characters[foe]!, route));
      expect([...combos, ...bursts].some(result => result.spent), `${hero} vs ${foe} spent meter`).toBe(false);
      expect(Math.max(...combos.map(result => result.longest)), `${hero} combo vs ${foe}`).toBeGreaterThanOrEqual(COMBO_HITS);
      expect(Math.max(...bursts.map(result => result.bestDamage)), `${hero} burst vs ${foe}`).toBeGreaterThanOrEqual(BURST_DAMAGE);
    }
  });

  it.each(PORT_PICKS)('%s owns a standing normal that is active within five frames, the tool for a counter hit', hero => {
    const fast = characters[hero]!.moves.filter(move => move.type === 'normal' && move.input.stance === 'stand')
      .map(move => firstActiveFrame(move));
    expect(Math.min(...fast)).toBeLessThanOrEqual(5);
  });

  it('turns a fast normal into a counter hit and the opening hit when it beats a slow one', () => {
    const sim = new FightSim({ p1: characters.sanji!, p2: characters.akainu!, introFrames: 0, roundTime: -1 });
    sim.state.fighters[0].x = px(-22);
    sim.state.fighters[1].x = px(22);
    const report = newMatchReport();
    for (let t = 0; t < 40; t++) {
      sim.step({ p1: t === 3 ? Btn.A : 0, p2: t === 0 ? Btn.C : 0 });
      recordContacts(report, sim.hits);
    }
    expect(report[0]).toMatchObject({ hits: 1, counters: 1, firstBlood: true, hurt: false });
    expect(report[1]).toMatchObject({ hits: 0, firstBlood: false, hurt: true });
    const facts = factsOf(report[0], report[1], sim.state.fighters[0], 40, true);
    expect(judge(3, facts).mark & STAR.goal).toBe(STAR.goal);
    expect(judge(0, facts).mark & STAR.goal).toBe(STAR.goal);
  });

  it('blocks a multi-hit special three times by holding down-back, and keeps full health', () => {
    const sim = new FightSim({ p1: characters.aokiji!, p2: characters.luffy!, introFrames: 0, roundTime: -1, controlModes: ['classic', 'simple'] });
    sim.state.fighters[0].x = px(-30);
    sim.state.fighters[1].x = px(30);
    const report = newMatchReport();
    for (let t = 0; t < 90; t++) {
      sim.step({ p1: Btn.Left | Btn.Down, p2: t === 0 ? Btn.Skill1 : 0 });
      recordContacts(report, sim.hits);
    }
    expect(report[0].blocks).toBeGreaterThanOrEqual(GUARD_BLOCKS);
    expect(report[0].hurt).toBe(false);
    const facts = factsOf(report[0], report[1], sim.state.fighters[0], 90, true);
    expect(judge(1, facts).mark & STAR.goal).toBe(STAR.goal);
    expect(judge(5, facts).mark & STAR.goal).toBe(STAR.goal);
  });

  // Measured 10 to 12 of 12 per fighter; the bar is half, so a later AI table change does not make this brittle.
  it.each(PORT_PICKS)('%s can block three times inside thirty seconds against the easy second opponent by only guarding', hero => {
    const foeId = portStart(hero).foes[1]!;
    let reached = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new FightSim({ p1: characters[hero]!, p2: characters[foeId]!, roundsToWin: 1, introFrames: 80, roundTime: 99, seed });
      const foe = new Cpu(1, characterAi[foeId]!, 'easy', seed * 13 + 5);
      const report = newMatchReport();
      let frames = 0;
      for (let t = 0; t < 2200 && sim.state.phase !== 'round_end' && sim.state.phase !== 'match_end'; t++) {
        const fighting = sim.state.phase === 'fight';
        const back = sim.state.fighters[0].facing === 1 ? Btn.Left : Btn.Right;
        sim.step({ p1: Btn.Down | back, p2: foe.input(sim) });
        recordContacts(report, sim.hits);
        if (fighting) frames++;
        if (report[0].blocks >= GUARD_BLOCKS) break;
      }
      if (report[0].blocks >= GUARD_BLOCKS && frames <= 30 * 60) reached++;
    }
    expect(reached).toBeGreaterThanOrEqual(6);
  });
});
