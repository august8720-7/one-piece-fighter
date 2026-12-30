import { describe, expect, it } from 'vitest';
import type { HitEvent } from '../../src/core';
import { newMatchReport, recordContacts } from '../../src/render/ui/matchReport';
import { arenaLabel, judgeBout, portStart, settlePort, settleSpar } from '../../src/render/ui/portFlow';
import { PortRecords } from '../../src/render/ui/portRun';
import {
  BURST_DAMAGE, COMBO_HITS, GUARD_BLOCKS, MAX_STARS, PACE_FRAMES, PACE_LABEL, STAR, TrialRecords,
  factsOf, goalAt, gradeHint, gradeOf, judge, openingLine, stripLine, verdictNote,
} from '../../src/render/ui/portTrial';
import type { BoutFacts } from '../../src/render/ui/portTrial';

const KEY = 'opf.port.trial.v1';
const LEGACY_KEY = 'opf.port.v1';
const ALL = STAR.win | STAR.goal | STAR.pace;

const facts = (over: Partial<BoutFacts> = {}): BoutFacts => ({
  won: true, frames: 2400, hp: 800, maxHp: 1000, firstBlood: false, firstDecided: true,
  blocks: 0, longest: 1, counters: 0, bestDamage: 60, ...over,
});
/** The smallest change that completes the goal of each bout. */
const MET: readonly Partial<BoutFacts>[] = [
  { firstBlood: true }, { blocks: GUARD_BLOCKS }, { longest: COMBO_HITS }, { counters: 1 }, { bestDamage: BURST_DAMAGE }, { hp: 400 },
];
/** One step short of it. */
const SHORT: readonly Partial<BoutFacts>[] = [
  { firstBlood: false }, { blocks: GUARD_BLOCKS - 1 }, { longest: COMBO_HITS - 1 }, { counters: 0 }, { bestDamage: BURST_DAMAGE - 1 }, { hp: 399 },
];

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const reads: string[] = [];
  const writes: string[] = [];
  return {
    data, reads, writes,
    getItem(key: string): string | null { reads.push(key); return data.get(key) ?? null; },
    setItem(key: string, value: string): void { writes.push(key); data.set(key, value); },
  };
}

const hit = (attacker: 0 | 1, kind: HitEvent['kind'] = 'hit', damage = 30, over: Partial<HitEvent> = {}): HitEvent => ({
  frame: 1, kind, attacker, defender: attacker === 0 ? 1 : 0, moveId: 'st_a', damage, counter: false,
  comboHits: 1, comboDamage: damage, projectile: false, x: 0, y: 0, ...over,
});

describe('trial goals', () => {
  it('gives each ladder arena one distinct goal, in the order of play', () => {
    const goals = [0, 1, 2, 3, 4, 5].map(goalAt);
    expect(goals.map(goal => goal.id)).toEqual(['first', 'guard', 'combo', 'counter', 'burst', 'health']);
    expect([0, 1, 2, 3, 4, 5].map(arenaLabel)).toEqual(['南风栈桥', '云海钟庭', '红叶山寺', '极光冰港', '烬火船坞', '风暴灯塔']);
    for (const bad of [-1, 6, 1.5, Number.NaN]) expect(() => goalAt(bad)).toThrow(RangeError);
  });

  it('keeps every line short enough for its slot', () => {
    const samples = [facts(), facts({ won: false, hp: 10, blocks: 2, longest: 2, bestDamage: 149, firstDecided: false }),
      facts({ blocks: 99, longest: 99, bestDamage: 999, firstBlood: true })];
    for (let index = 0; index < 6; index++) {
      const goal = goalAt(index);
      expect(goal.title.length).toBeLessThanOrEqual(14);
      expect(goal.label.length).toBeLessThanOrEqual(9);
      for (const spar of [false, true]) for (const held of [false, true]) {
        expect(openingLine(index, spar, held).length).toBeLessThanOrEqual(30);
      }
      for (const sample of samples) {
        expect(stripLine(index, sample).text.length).toBeLessThanOrEqual(24);
        expect(goal.miss(sample).length).toBeLessThanOrEqual(8);
      }
    }
    expect(PACE_LABEL).toBe('60 秒内取胜');
  });

  it('awards the goal exactly at its threshold', () => {
    for (let index = 0; index < 6; index++) {
      expect(judge(index, facts(MET[index])).mark & STAR.goal).toBe(STAR.goal);
      expect(judge(index, facts(SHORT[index])).mark & STAR.goal).toBe(0);
    }
  });

  it('counts nothing for a lost bout, yet still knows a goal was reached', () => {
    for (let index = 0; index < 5; index++) {
      expect(judge(index, facts({ ...MET[index], won: false }))).toEqual({ met: STAR.goal, mark: 0 });
    }
    // Keeping health and finishing in time both need the win itself.
    expect(judge(5, facts({ won: false, hp: 900, frames: 600 }))).toEqual({ met: 0, mark: 0 });
  });

  it('gives the pace star only to a win inside sixty seconds of fight time', () => {
    const pace = (frames: number, won = true): number => judge(0, facts({ frames, won })).mark & STAR.pace;
    expect(pace(PACE_FRAMES)).toBe(STAR.pace);
    expect(pace(PACE_FRAMES + 1)).toBe(0);
    expect(pace(1)).toBe(STAR.pace);
    for (const bad of [0, -5, 12.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(pace(bad)).toBe(0);
    expect(pace(600, false)).toBe(0);
  });

  it('reads the opening hit in three states', () => {
    expect(stripLine(0, facts({ won: false, firstDecided: false }))).toEqual({ state: 'open', text: '目标  先手命中' });
    expect(stripLine(0, facts({ won: false, firstBlood: true }))).toEqual({ state: 'done', text: '✓  先手命中' });
    expect(stripLine(0, facts({ won: false, firstBlood: false, firstDecided: true }))).toEqual({ state: 'lost', text: '✗  先手命中' });
  });

  it('settles the health goal early once four tenths are gone, for any health pool', () => {
    expect(stripLine(5, facts({ won: false, hp: 620 }))).toEqual({ state: 'open', text: '目标  四成生命取胜    现 62%' });
    expect(stripLine(5, facts({ won: false, hp: 399 })).state).toBe('lost');
    expect(stripLine(5, facts({ won: true, hp: 400 })).state).toBe('done');
    expect(judge(5, facts({ maxHp: 970, hp: 388 })).mark & STAR.goal).toBe(STAR.goal);
    expect(judge(5, facts({ maxHp: 970, hp: 387 })).mark & STAR.goal).toBe(0);
    expect(judge(5, facts({ maxHp: 0, hp: 0 })).mark & STAR.goal).toBe(0);
  });

  it('shows live progress on counted goals and treats damaged numbers as zero', () => {
    expect(stripLine(1, facts({ blocks: 2 })).text).toBe('目标  防住 3 次    2 / 3');
    expect(stripLine(1, facts({ blocks: 7 })).text).toBe('✓  防住 3 次');
    expect(stripLine(2, facts({ longest: 2 })).text).toBe('目标  3 连击    最高 2');
    expect(stripLine(3, facts()).text).toBe('目标  破招 1 次');
    expect(stripLine(4, facts({ bestDamage: 96 })).text).toBe('目标  单招或连招150    最高 96');
    expect(stripLine(4, facts({ bestDamage: Number.NaN })).text).toBe('目标  单招或连招150');
    expect(openingLine(4, false, false)).toContain('单招或连招打出150伤害');
    for (const longest of [1, 2, 4]) {
      expect(stripLine(4, facts({ longest, bestDamage: 150 })).state).toBe('done');
      expect(stripLine(4, facts({ longest, bestDamage: 149 })).state).toBe('open');
    }
    expect(judge(1, facts({ blocks: Number.NaN })).mark).toBe(STAR.win | STAR.pace);
  });

  it('opens each bout with one sentence', () => {
    expect(openingLine(0, false, false)).toBe('本战目标    抢先打中对手');
    expect(openingLine(3, false, true)).toBe('本战目标    对手出招时抢先打中 1 次    已得');
    expect(openingLine(5, true, true)).toBe('练习目标    留住四成生命取胜    不计星');
  });

  it('reads the fighter and both report sides without changing them', () => {
    const self = Object.freeze({ ...newMatchReport()[0], blocks: 4, longest: 5, counters: 2, bestDamage: 180 });
    const foe = Object.freeze({ ...newMatchReport()[1], hurt: true });
    expect(factsOf(self, foe, { hp: -30, def: { maxHp: 970 } }, 1234, true)).toEqual({
      won: true, frames: 1234, hp: 0, maxHp: 970, firstBlood: false, firstDecided: true,
      blocks: 4, longest: 5, counters: 2, bestDamage: 180,
    });
  });
});

describe('opening hit in the match report', () => {
  it('belongs to the only side that dealt damage first, and never moves afterwards', () => {
    const report = newMatchReport();
    recordContacts(report, [hit(1, 'block', 0), hit(1, 'throw', 0), hit(0, 'clash', 0)]);
    expect([report[0].firstBlood, report[1].firstBlood, report[0].hurt, report[1].hurt]).toEqual([false, false, false, false]);
    recordContacts(report, [hit(0)]);
    recordContacts(report, [hit(1), hit(1)]);
    expect([report[0].firstBlood, report[1].firstBlood]).toEqual([true, false]);
    expect([report[0].hurt, report[1].hurt]).toEqual([true, true]);
    expect(report[0].blocks).toBe(1);
  });

  it('goes to nobody when both sides connect in the same step', () => {
    const report = newMatchReport();
    recordContacts(report, [hit(0), hit(1)]);
    recordContacts(report, [hit(0)]);
    expect([report[0].firstBlood, report[1].firstBlood]).toEqual([false, false]);
    expect([report[0].hits, report[1].hits]).toEqual([2, 1]);
  });

  it('counts an armored trade as the opening hit without calling it a combo hit', () => {
    const report = newMatchReport();
    recordContacts(report, [hit(1, 'armor', 80)]);
    recordContacts(report, [hit(0, 'hit', 130, { counter: true, comboHits: 2, comboDamage: 190 })]);
    expect([report[0].firstBlood, report[1].firstBlood]).toEqual([false, true]);
    expect(report[1]).toMatchObject({ hits: 0, longest: 0, bestDamage: 0 });
    expect(report[0]).toMatchObject({ hits: 1, counters: 1, longest: 2, bestDamage: 190, hurt: true });
  });
});

describe('grades', () => {
  it('needs a clear for B and above, and stars beyond that', () => {
    const table: ReadonlyArray<readonly [number, number, string]> = [
      [0, 0, 'D'], [2, 6, 'D'], [3, 3, 'C'], [5, 15, 'C'], [6, 6, 'B'], [6, 11, 'B'],
      [6, 12, 'A'], [6, 15, 'A'], [6, 16, 'S'], [6, 18, 'S'],
    ];
    for (const [wins, stars, grade] of table) expect(gradeOf(wins, stars)).toBe(grade);
    expect(gradeOf(Number.NaN, Number.NaN)).toBe('D');
    expect(gradeOf(-1, 99)).toBe('D');
  });

  it('names the gap to the next grade', () => {
    expect(gradeHint(1, 2)).toBe('赢下三战可到 C');
    expect(gradeHint(4, 9)).toBe('六战全胜可到 B');
    expect(gradeHint(6, 9)).toBe('本趟再多 3 星可到 A');
    expect(gradeHint(6, 14)).toBe('本趟再多 2 星可到 S');
    expect(gradeHint(6, 17)).toBe('已是最高评级，换一名选手再闯');
  });
});

describe('TrialRecords', () => {
  it('collects stars one by one across runs and reports only the new ones', () => {
    const records = new TrialRecords(null);
    const first = records.settle('luffy', 0, facts({ firstBlood: true, frames: 4000 }));
    expect(first.lines.map(line => [line.label, line.met, line.earned, line.fresh])).toEqual([
      ['取胜', true, true, true], ['先手命中', true, true, true], ['60 秒内取胜', false, false, false],
    ]);
    expect([first.earned, first.fresh, first.heroStars, first.runStars]).toEqual([2, 2, 2, 2]);
    expect(verdictNote(first)).toBe('新得 2 星    用时 01:06.66');
    const second = records.settle('luffy', 0, facts({ firstBlood: false, frames: 1800 }));
    expect(second.lines.map(line => line.fresh)).toEqual([false, false, true]);
    expect([second.earned, second.fresh, second.heroStars, second.runStars]).toEqual([2, 1, 3, 2]);
    expect(verdictNote(second)).toBe('新得 1 星    对手先打中了你');
    expect(records.marks('luffy')).toEqual([ALL, 0, 0, 0, 0, 0]);
    const third = records.settle('luffy', 0, facts({ firstBlood: true, frames: 1800 }));
    expect([third.earned, third.fresh, third.heroStars]).toEqual([3, 0, 3]);
    expect(verdictNote(third)).toBe('三星全拿');
  });

  it('is stable when the same bout is settled twice', () => {
    const storage = memoryStorage();
    const records = new TrialRecords(storage);
    const once = records.settle('sanji', 1, facts({ blocks: 3 }));
    const writes = storage.writes.length;
    const twice = records.settle('sanji', 1, facts({ blocks: 3 }));
    expect([once.fresh, twice.fresh]).toEqual([3, 0]);
    expect([twice.earned, twice.heroStars, twice.runStars]).toEqual([3, 3, 3]);
    expect(storage.writes.length).toBe(writes);
  });

  it('stores nothing for a lost bout or a spar, and says why', () => {
    const storage = memoryStorage();
    const records = new TrialRecords(storage);
    const lost = records.settle('akainu', 2, facts({ won: false, longest: 4 }));
    expect([lost.earned, lost.fresh, lost.heroStars]).toEqual([0, 0, 0]);
    expect(lost.lines[1]).toMatchObject({ met: true, earned: false, fresh: false });
    expect(verdictNote(lost)).toBe('目标已达成，取胜后才计星');
    expect(verdictNote(records.settle('akainu', 2, facts({ won: false })))).toBe('取胜后才计星');
    const spar = records.settle('akainu', 2, facts({ longest: 4 }), false);
    expect(spar.lines.map(line => line.met)).toEqual([true, true, true]);
    expect([spar.counted, spar.earned, spar.fresh, spar.heroStars, spar.runStars]).toEqual([false, 0, 0, 0, 0]);
    expect(verdictNote(spar)).toBe('练习战不计星');
    expect(records.marks('akainu')).toEqual([0, 0, 0, 0, 0, 0]);
    expect(storage.writes).toEqual([]);
  });

  it('counts run stars from bout one, and never mixes two fighters or two runs', () => {
    const records = new TrialRecords(null);
    records.settle('luffy', 0, facts({ firstBlood: true }));
    expect(records.settle('luffy', 1, facts({ blocks: 3 })).runStars).toBe(6);
    expect(records.settle('sanji', 2, facts()).runStars).toBe(2);
    expect(records.runStars('luffy')).toBe(0);
    expect(records.settle('luffy', 0, facts()).runStars).toBe(2);
    expect(records.stars('luffy')).toBe(6);
    expect(records.stars('sanji')).toBe(2);
  });

  it('grades a full run, keeps the best grade and marks a record only on real improvement', () => {
    const records = new TrialRecords(null);
    expect(records.closeRun('twinkle', 0)).toEqual({ grade: 'D', best: 'D', record: false, stars: 0, hint: '赢下三战可到 C' });
    for (let index = 0; index < 6; index++) records.settle('twinkle', index, facts(MET[index]));
    expect(records.stars('twinkle')).toBe(MAX_STARS);
    const clear = records.closeRun('twinkle', 6);
    expect(clear).toEqual({ grade: 'S', best: 'S', record: true, stars: 18, hint: '已是最高评级，换一名选手再闯' });
    expect(records.closeRun('twinkle', 6)).toMatchObject({ grade: 'S', best: 'S', record: false });
    records.settle('twinkle', 0, facts({ frames: 9000 }));
    expect(records.closeRun('twinkle', 1)).toMatchObject({ grade: 'D', best: 'S', record: false, stars: 1 });
    expect(records.grade('twinkle')).toBe('S');
    // Stars from a longer earlier run can never lift a shorter one.
    expect(records.closeRun('twinkle', 0).stars).toBe(0);
  });

  it('round-trips through its own key and leaves the streak record alone', () => {
    const legacy = JSON.stringify({ last: 'luffy', records: [{ hero: 'luffy', wins: 6, bestFrames: 9000 }] });
    const storage = memoryStorage({ [LEGACY_KEY]: legacy });
    const records = new TrialRecords(storage);
    expect(records.stars('luffy')).toBe(0);
    records.settle('luffy', 0, facts({ firstBlood: true }));
    records.settle('luffy', 1, facts());
    records.closeRun('luffy', 2);
    expect(new Set([...storage.reads, ...storage.writes])).toEqual(new Set([KEY]));
    expect(storage.data.get(LEGACY_KEY)).toBe(legacy);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ records: [{ hero: 'luffy', marks: [7, 5, 0, 0, 0, 0], grade: 'D' }] });
    const again = new TrialRecords(storage);
    expect(again.marks('luffy')).toEqual([7, 5, 0, 0, 0, 0]);
    expect([again.stars('luffy'), again.grade('luffy'), again.runStars('luffy')]).toEqual([5, 'D', 0]);
    expect(new PortRecords(storage).get('luffy')).toEqual({ wins: 6, bestFrames: 9000 });
  });

  it('reads a damaged file as far as it is trustworthy', () => {
    for (const raw of ['', '{', 'null', '[]', '7', '"x"', '{"records":7}', '{"records":{"hero":"luffy"}}']) {
      const records = new TrialRecords(memoryStorage({ [KEY]: raw }));
      expect([records.stars('luffy'), records.grade('luffy')]).toEqual([0, null]);
    }
    const records = new TrialRecords(memoryStorage({ [KEY]: JSON.stringify({ records: [
      null, 7, [], { hero: '' }, { hero: 42, marks: [7] },
      { hero: 'luffy', marks: [7, 9, -1, 2.5, '3', null, 7, 7], grade: 'Z' },
      { hero: 'sanji', marks: 'full', grade: 'A' },
      { hero: 'akainu', marks: [1, 2], grade: 'B' },
      { hero: 'akainu', marks: [4, 0, 7], grade: 'C' },
      { hero: '__proto__', marks: [7, 7, 7, 7, 7, 7], grade: 'S' },
    ] }) }));
    expect(records.marks('luffy')).toEqual([7, 1, 0, 0, 0, 0]);
    expect(records.grade('luffy')).toBeNull();
    expect([records.stars('sanji'), records.grade('sanji')]).toEqual([0, 'A']);
    expect(records.marks('akainu')).toEqual([5, 2, 7, 0, 0, 0]);
    expect(records.grade('akainu')).toBe('B');
    expect(records.stars('twinkle')).toBe(0);
    expect(records.stars('__proto__')).toBe(MAX_STARS);
  });

  it('keeps playing in memory when storage is missing or failing', () => {
    const none = new TrialRecords(null);
    expect(none.settle('labubu', 0, facts()).heroStars).toBe(2);
    const broken = new TrialRecords({
      getItem(): string | null { throw new Error('denied'); },
      setItem(): void { throw new Error('full'); },
    });
    expect(broken.settle('labubu', 0, facts({ firstBlood: true })).heroStars).toBe(3);
    expect(broken.closeRun('labubu', 1)).toMatchObject({ grade: 'D', stars: 3 });
    expect(broken.settle('', 0, facts()).earned).toBe(0);
    expect(() => none.settle('labubu', 6, facts())).toThrow(RangeError);
  });
});

describe('judgeBout inside the port flow', () => {
  const hero = { hp: 700, def: { maxHp: 1000 } };
  const reportOf = (over: Partial<ReturnType<typeof newMatchReport>[0]> = {}) => {
    const report = newMatchReport();
    Object.assign(report[0], over);
    report[1].hurt = true;
    return report;
  };

  it('judges six wins against the right arena and grades only the finished run', () => {
    const streaks = new PortRecords(null);
    const trials = new TrialRecords(null);
    const wins = [{ firstBlood: true }, { blocks: 3 }, { longest: 3 }, { counters: 1 }, { bestDamage: 150 }, {}];
    let run = portStart('shanks');
    for (let index = 0; index < 6; index++) {
      const result = settlePort(run, 0, 1500, streaks);
      const trial = judgeBout(result, reportOf(wins[index]), hero, trials);
      expect([trial.index, trial.counted, trial.earned, trial.fresh]).toEqual([index, true, 3, 3]);
      expect(trial.lines[1].label).toBe(goalAt(index).label);
      expect(trial.runStars).toBe((index + 1) * 3);
      expect(trial.grade === null).toBe(index < 5);
      if (index === 5) expect(trial.grade).toMatchObject({ grade: 'S', best: 'S', record: true, stars: 18 });
      run = result.run;
    }
    expect(trials.stars('shanks')).toBe(MAX_STARS);
  });

  it('judges a loss on the bout that was lost, then a spar without touching the record', () => {
    const streaks = new PortRecords(null);
    const trials = new TrialRecords(null);
    const first = settlePort(portStart('aokiji'), 0, 1500, streaks);
    judgeBout(first, reportOf({ firstBlood: true }), hero, trials);
    const loss = settlePort(first.run, 1, 2000, streaks);
    const lost = judgeBout(loss, reportOf({ blocks: 5 }), { hp: 0, def: { maxHp: 1000 } }, trials);
    expect([lost.index, lost.won, lost.earned, lost.heroStars, lost.runStars]).toEqual([1, false, 0, 3, 3]);
    expect(lost.lines[1]).toMatchObject({ label: '防住 3 次', met: true, earned: false });
    expect(lost.grade).toMatchObject({ grade: 'D', stars: 3 });
    const spar = judgeBout(settleSpar(loss.run, 0, 900, streaks), reportOf({ blocks: 5 }), hero, trials);
    expect([spar.index, spar.counted, spar.won, spar.earned, spar.heroStars]).toEqual([1, false, true, 0, 3]);
    expect(spar.lines.map(line => line.met)).toEqual([true, true, true]);
    expect(spar.grade).toBeNull();
    expect(trials.marks('aokiji')).toEqual([ALL, 0, 0, 0, 0, 0]);
  });
});
