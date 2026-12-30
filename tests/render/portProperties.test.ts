import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core';
import { characters } from '../../src/characters';
import { finishBout, PortRecords, startRun } from '../../src/render/ui/portRun';
import { MAX_STARS, TRIAL_BOUTS, TrialRecords, type BoutFacts } from '../../src/render/ui/portTrial';
import { ProgressStorage } from '../../src/render/ui/progressStorage';

const roster = Object.keys(characters);
const facts = (rng: Rng, won: boolean): BoutFacts => ({
  won, frames: 600 + rng.nextInt(3900), hp: won ? 1 + rng.nextInt(1000) : 0, maxHp: 1000,
  firstBlood: rng.nextInt(2) === 1, firstDecided: true, blocks: rng.nextInt(6),
  longest: rng.nextInt(8), counters: rng.nextInt(3), bestDamage: rng.nextInt(520),
});
const snapshot = (data: Map<string, string>) => [...data.entries()];

describe('port progression under repeated and interleaved results', () => {
  it('does not turn duplicates, failed attempts or spars into best times or stars across two windows', () => {
    const rng = new Rng(1228);
    const data = new Map<string, string>();
    const storage = new ProgressStorage(() => ({
      getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); },
    }));
    const views = [0, 1].map(() => ({ scores: new PortRecords(storage), trials: new TrialRecords(storage) }));
    let count = 0;
    for (const hero of roster) {
      let previous = 0, best = 0, quickest = Infinity;
      for (let attempt = 0; attempt < 48; attempt++) {
        const { scores, trials } = views[attempt % 2]!;
        let run = startRun(hero, roster);
        scores.select(hero);
        const loss = rng.nextInt(TRIAL_BOUTS + 2);
        for (let stage = 0; stage < TRIAL_BOUTS; stage++) {
          const won = stage !== loss;
          const result = facts(rng, won);
          const before = snapshot(data);
          const oldRun = trials.runStars(hero);
          const spar = trials.settle(hero, stage, result, false);
          expect(spar.earned | spar.fresh).toBe(0);
          expect(snapshot(data)).toEqual(before);
          expect(trials.runStars(hero)).toBe(oldRun);
          const settled = finishBout(run, won ? 'win' : 'loss', result.frames);
          run = settled.run;
          const verdict = trials.settle(hero, stage, result);
          expect(verdict.heroStars).toBeGreaterThanOrEqual(previous);
          expect(verdict.heroStars).toBeLessThanOrEqual(MAX_STARS);
          if (!won) expect(verdict.earned).toBe(0);
          previous = verdict.heroStars;
          best = Math.max(best, run.wins);
          if (settled.state === 'clear') quickest = Math.min(quickest, run.frames);
          const saved = scores.save(run).best;
          expect(saved).toEqual({ wins: best, bestFrames: Number.isFinite(quickest) ? quickest : null });
          const once = snapshot(data);
          expect(trials.settle(hero, stage, result).fresh).toBe(0);
          expect(scores.save(run)).toEqual({ best: saved, streakRecord: false, timeRecord: false });
          expect(snapshot(data)).toEqual(once);
          count++;
          if (settled.state === 'clear' || !won) {
            const grade = trials.closeRun(hero, run.wins);
            const graded = snapshot(data);
            expect(trials.closeRun(hero, run.wins)).toEqual({ ...grade, record: false });
            expect(snapshot(data)).toEqual(graded);
            if (settled.state === 'clear') expect(() => finishBout(run, 'win', 1)).toThrow();
            break;
          }
        }
      }
    }
    expect(count).toBeGreaterThan(1200);
    expect(storage.warning).toBe(false);
  });

  it('recovers a valid roster, finite counts and playable defaults from truncated and malformed saves', () => {
    const rng = new Rng(4819);
    const values = [null, false, true, '', 'luffy', 'constructor', '__proto__', 1e128, 1.2, -5, 0, 6, 8, [], [7,7,7], {}, { length: 10000 }];
    const random = () => values[rng.nextInt(values.length)]!;
    for (let i = 0; i < 500; i++) {
      const entry = () => ({ hero: random(), bestFrames: random(), wins: random(), grade: random(), marks: random() });
      const validJson = JSON.stringify({ records: [entry(), random(), entry()], last: random() });
      const raw = i % 3 === 0 ? validJson.slice(0, rng.nextInt(validJson.length)) : i % 5 === 0 ? JSON.stringify(random()) : validJson;
      const storage = { getItem: () => raw, setItem: () => { throw new Error('No writes on startup'); } };
      const records = new PortRecords(storage), trials = new TrialRecords(storage);
      const hero = records.lastHero(roster), best = records.get(hero);
      expect(roster).toContain(hero);
      expect(Number.isSafeInteger(best.wins) && best.wins >= 0 && best.wins <= TRIAL_BOUTS).toBe(true);
      expect(best.bestFrames === null || (best.wins === TRIAL_BOUTS && best.bestFrames > 0 && Number.isSafeInteger(best.bestFrames))).toBe(true);
      expect(trials.stars(hero)).toBeLessThanOrEqual(MAX_STARS);
      expect(trials.runStars(hero)).toBe(0);
      expect(startRun(hero, roster).foes).toHaveLength(TRIAL_BOUTS);
    }
  });
});
