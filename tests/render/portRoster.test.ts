import { expect, it } from 'vitest';
import { NEW_PC_ROSTER_IDS } from '../../src/characters/rosterAvailability1004';
import { cardPage, FOUNDERS, ladderFor, PORT_ORDER, portPicks } from '../../src/render/ui/portRoster';
import { finishBout, PortRecords, startRun } from '../../src/render/ui/portRun';
import { TrialRecords } from '../../src/render/ui/portTrial';

const all = [...new Set([...FOUNDERS, ...NEW_PC_ROSTER_IDS])];

it('preserves best times, selected fighter and stars when two open tabs save in turn', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
  const a = new PortRecords(storage), b = new PortRecords(storage);
  const run = { ...ladderFor('sanji', all), wins: 6, frames: 7500 };
  a.select('sanji');
  a.save(run);
  b.select('akainu');
  expect(b.save({ ...run, frames: 7600 }).timeRecord).toBe(false);
  a.save({ ...run, hero: 'luffy', wins: 3 });
  const again = new PortRecords(storage);
  expect(again.lastHero(all)).toBe('akainu');
  expect(again.get('sanji').bestFrames).toBe(7500);
  expect(again.get('luffy').wins).toBe(3);
  const x = new TrialRecords(storage), y = new TrialRecords(storage);
  const facts = { won: true, frames: 3800, hp: 800, maxHp: 1000, firstBlood: true,
    firstDecided: true, blocks: 0, longest: 1, counters: 0, bestDamage: 60 };
  x.settle('sanji', 0, facts);
  expect(y.settle('sanji', 0, { ...facts, frames: 1800, firstBlood: false }).fresh).toBe(1);
  x.settle('sanji', 1, { ...facts, blocks: 3 });
  expect(new TrialRecords(storage).stars('sanji')).toBe(5);
});

it.each([7, 8, 14, 15, 23])('keeps six fights and reachable pages at %i approved fighters', n => {
  const ids = portPicks(all.slice(0, n), all);
  expect(ids).toHaveLength(n);
  const records = new PortRecords(null);
  for (const [i, hero] of ids.entries()) {
    const page = cardPage(i, n);
    expect(ids.slice(page.start, page.end)).toContain(hero);
    expect(page.end - page.start).toBeLessThanOrEqual(7);
    expect(page.pages).toBe(Math.ceil(n / 7));
    expect(cardPage(page.end % n, n).page).toBe(page.page % page.pages + 1);
    let run = ladderFor(hero, ids);
    if (!FOUNDERS.some(id => id === hero)) {
      expect(run.foes[0]).toBe('sanji');
      expect(run.foes[5]).toBe('akainu');
    }
    if (FOUNDERS.some(id => id === hero)) expect(run).toEqual(startRun(hero, PORT_ORDER));
    expect(run.foes).toHaveLength(6);
    expect(new Set(run.foes).size).toBe(6);
    expect(run.foes).not.toContain(hero);
    expect(run.foes.every(foe => ids.includes(foe))).toBe(true);
    for (let j = 0; j < 6; j++) {
      const result = finishBout(run, 'win', 3600);
      expect(result.state).toBe(j === 5 ? 'clear' : 'next');
      run = result.run;
    }
    records.save(run);
    expect(records.get(hero)).toEqual({ wins: 6, bestFrames: 21600 });
  }
});

it('keeps preview-only and unloaded fighters out of the challenge', () => {
  const picks = portPicks(['sanji','sanji','kizaru'], [...FOUNDERS, 'zoro']);
  expect(picks).toEqual(FOUNDERS);
  expect(() => ladderFor('zoro', picks)).toThrow();
  expect(() => ladderFor('kizaru', picks)).toThrow();
  expect(() => ladderFor('luffy', picks.slice(0, 6))).toThrow();
});
