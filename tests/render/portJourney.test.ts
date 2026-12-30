import { expect, it } from 'vitest';
import { Cpu } from '../../src/ai/cpu';
import { characterAi, characters } from '../../src/characters';
import { FightSim } from '../../src/core';
import { matchArena } from '../../src/render/stage/arenaChoice';
import { ARENA_IDS } from '../../src/render/stage/arenaJourney';
import { newMatchReport, recordContacts } from '../../src/render/ui/matchReport';
import { judgeBout, PORT_PICKS, portFight, portStart, settlePort, settleSpar } from '../../src/render/ui/portFlow';
import { PortRecords } from '../../src/render/ui/portRun';
import { judge, STAR, TrialRecords } from '../../src/render/ui/portTrial';
import { comboBeat } from '../../src/render/hud/comboBeat';

const profile = { art: 'anime', quality: 'high', scope: 'full' } as const;
const controls = ['classic', 'classic'] as const;

it('reproduces the last three star decisions of the 13-star run and tests the exact thresholds', () => {
  const facts = { won: true, hp: 150, maxHp: 1000, frames: 3600, firstBlood: false, firstDecided: true,
    blocks: 0, longest: 1, counters: 1, bestDamage: 132 };
  expect(judge(3, { ...facts, frames: 3754 }).mark).toBe(STAR.win | STAR.goal);
  expect(judge(4, facts).mark).toBe(STAR.win | STAR.pace);
  expect(judge(5, facts).mark).toBe(STAR.win | STAR.pace);
  for (const [index, below, exact] of [
    [3, { frames: 3601 }, { frames: 3600 }],
    [4, { bestDamage: 149 }, { bestDamage: 150 }],
    [5, { hp: 399 }, { hp: 400 }],
  ] as const) {
    expect(judge(index, { ...facts, ...below }).mark).not.toBe(7);
    expect(judge(index, { ...facts, ...exact }).mark).toBe(7);
  }
  const first = comboBeat(3, 0, false).scale;
  const rapid = comboBeat(4, 3, false, true).scale;
  expect(first).toBeGreaterThan(1.08 * 1.2);
  expect(rapid).toBeGreaterThan(1.08);
  expect(rapid).toBeLessThan(first);
  expect(comboBeat(4, 0, true, true).scale).toBe(1.08);
});

it.each(PORT_PICKS)('%s can finish a match with two active CPUs and restart with the same route', hero => {
  const seed = PORT_PICKS.indexOf(hero) + 1;
  const run = portStart(hero);
  const fight = portFight(run, profile, [...controls]);
  const sim = new FightSim({ p1: characters[hero]!, p2: characters[fight.p2]!,
    roundsToWin: 1, introFrames: 80, roundTime: 99, seed });
  const player = new Cpu(0, characterAi[hero]!, 'normal', 200 + seed);
  const opponent = new Cpu(1, characterAi[fight.p2]!, 'easy', 400 + seed);
  const report = newMatchReport();
  let frames = 0;
  for (let tick = 0; tick < 13500 && sim.state.phase !== 'match_end'; tick++) {
    if (sim.state.phase === 'fight') frames++;
    sim.step({ p1: player.input(sim), p2: opponent.input(sim) });
    recordContacts(report, sim.hits);
  }
  expect(sim.state.phase).toEqual('match_end');
  expect(report[0].hits + report[1].hits).toBeGreaterThan(0);
  const winner = sim.state.wins[0] === 1 ? 0 : 1;
  const scores = new PortRecords(null), stars = new TrialRecords(null);
  const result = settlePort(run, winner, frames, scores);
  const verdict = judgeBout(result, report, sim.state.fighters[0], stars);
  expect(verdict.won).toBe(winner === 0);
  expect(result.run.wins).toBe(winner === 0 ? 1 : 0);
  if (winner === 1) {
    expect(verdict.earned).toBe(0);
    expect(settleSpar(result.run, 0, frames, scores).lastFoe).toBe(fight.p2);
  }
  expect(portStart(hero)).toEqual(run);
});

it('integrates stage order, six full simulated victories, grade, retry and persisted record', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
  const scores = new PortRecords(storage), stars = new TrialRecords(storage);
  let run = portStart('akainu');
  for (let i = 0; i < 6; i++) {
    const fight = portFight(run, profile, [...controls]);
    expect(matchArena(fight, 'marineford')).toBe(ARENA_IDS[i]);
    const sim = new FightSim({ p1: characters[fight.p1]!, p2: characters[fight.p2]!,
      roundsToWin: 1, introFrames: 80, roundTime: 99, seed: i + 1 });
    const player = new Cpu(0, characterAi[fight.p1]!, 'normal', 21 + i);
    const report = newMatchReport();
    let frames = 0;
    for (let tick = 0; tick < 6500 && sim.state.phase !== 'match_end'; tick++) {
      if (sim.state.phase === 'fight') frames++;
      sim.step({ p1: player.input(sim), p2: 0 });
      recordContacts(report, sim.hits);
    }
    expect(sim.state.phase).toBe('match_end');
    expect(sim.state.wins).toEqual([1, 0]);
    const result = settlePort(run, 0, frames, scores);
    const verdict = judgeBout(result, report, sim.state.fighters[0], stars);
    expect(verdict.index).toBe(i);
    expect(verdict.earned).toBeGreaterThan(0);
    if (i === 5) {
      expect(result.state).toBe('clear');
      expect(verdict.grade?.grade).toMatch(/^[ABS]$/);
      expect(new TrialRecords(storage).grade(run.hero)).toBe(verdict.grade?.grade);
    }
    run = result.run;
  }
  const best = new PortRecords(storage).get(run.hero);
  expect(best).toEqual({ wins: 6, bestFrames: run.frames });
  const replay = portStart(run.hero);
  const loss = settlePort(replay, 1, 1500, scores);
  const lost = judgeBout(loss, newMatchReport(), { hp: 0, def: { maxHp: 1000 } }, stars);
  expect(lost.runStars).toBe(0);
  const saved = [...data];
  const practice = settleSpar(loss.run, 0, 2000, scores);
  const retry = judgeBout(practice, newMatchReport(), { hp: 400, def: { maxHp: 1000 } }, stars);
  expect(retry.counted).toBe(false);
  expect(retry.earned).toBe(0);
  expect([...data]).toEqual(saved);
  expect(new PortRecords(storage).get(run.hero)).toEqual(best);
});
