import { describe, expect, it } from 'vitest';
import { PortRecords, difficultyAt, finishBout, formatTime, startRun } from '../../src/render/ui/portRun';
import type { Run } from '../../src/render/ui/portRun';

const KEY = 'opf.port.v1';
const ROSTER: readonly string[] = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];
const EMPTY = { wins: 0, bestFrames: null };

function runOf(hero: string, wins: number, frames: number): Run {
  return { ...startRun(hero, ROSTER), wins, frames };
}

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(KEY, initial);
  const reads: string[] = [];
  const writes: string[] = [];
  return {
    data,
    reads,
    writes,
    getItem(key: string): string | null {
      reads.push(key);
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      writes.push(key);
      data.set(key, value);
    },
  };
}

describe('startRun', () => {
  it('drops the hero and keeps roster order', () => {
    expect(startRun('f3', ROSTER)).toEqual({
      hero: 'f3',
      foes: ['f1', 'f2', 'f4', 'f5', 'f6', 'f7'],
      wins: 0,
      frames: 0,
    });
  });

  it('gives every hero six distinct foes without themselves', () => {
    for (const hero of ROSTER) {
      const { foes } = startRun(hero, ROSTER);
      expect(foes).toHaveLength(6);
      expect(foes).not.toContain(hero);
      expect(new Set(foes).size).toBe(6);
    }
  });

  it('ignores duplicates and invalid entries', () => {
    const noisy = [
      'f1', 'f1', '', '   ', 'f2', 42, null, 'f3', 'f4', 'f5', 'f3', 'f6', 'f7',
    ] as unknown as string[];
    expect(startRun('f2', noisy).foes).toEqual(['f1', 'f3', 'f4', 'f5', 'f6', 'f7']);
  });

  it('rejects rosters that do not yield exactly six foes', () => {
    expect(() => startRun('f1', ROSTER.slice(0, 6))).toThrow();
    expect(() => startRun('f1', [...ROSTER, 'f8'])).toThrow();
    expect(() => startRun('f1', [])).toThrow();
  });

  it('rejects a hero outside the roster', () => {
    expect(() => startRun('f8', ROSTER)).toThrow();
    expect(() => startRun('', ROSTER)).toThrow();
    expect(() => startRun('f8', ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'])).toThrow();
  });

  it('leaves the roster untouched and owns its foes list', () => {
    const roster = [...ROSTER];
    const run = startRun('f1', roster);
    expect(roster).toEqual(ROSTER);
    roster.reverse();
    expect(run.foes).toEqual(['f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
  });
});

describe('difficultyAt', () => {
  it('maps the six bouts to easy, normal and hard in pairs', () => {
    expect([0, 1, 2, 3, 4, 5].map(difficultyAt)).toEqual([
      'easy', 'easy', 'normal', 'normal', 'hard', 'hard',
    ]);
  });

  it('clamps out-of-range input', () => {
    expect(difficultyAt(-1)).toBe('easy');
    expect(difficultyAt(Number.NaN)).toBe('easy');
    expect(difficultyAt(6)).toBe('hard');
  });
});

describe('finishBout', () => {
  it('advances on a win without touching the input', () => {
    const run = Object.freeze(startRun('f1', ROSTER));
    const result = finishBout(run, 'win', 600);
    expect(result).toEqual({
      run: { hero: 'f1', foes: ['f2', 'f3', 'f4', 'f5', 'f6', 'f7'], wins: 1, frames: 600 },
      state: 'next',
    });
    expect(result.run).not.toBe(run);
    expect(run).toEqual({
      hero: 'f1',
      foes: ['f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
      wins: 0,
      frames: 0,
    });
  });

  it('clears on the sixth win and sums combat frames', () => {
    let run = startRun('f4', ROSTER);
    const states: string[] = [];
    const ramp: string[] = [];
    for (let bout = 0; bout < 6; bout += 1) {
      ramp.push(difficultyAt(run.wins));
      const result = finishBout(run, 'win', 100 + bout);
      states.push(result.state);
      run = result.run;
    }
    expect(states).toEqual(['next', 'next', 'next', 'next', 'next', 'clear']);
    expect(ramp).toEqual(['easy', 'easy', 'normal', 'normal', 'hard', 'hard']);
    expect(run.wins).toBe(6);
    expect(run.frames).toBe(615);
  });

  it('fails on a loss and keeps the streak for record saving', () => {
    const run = runOf('f1', 3, 1800);
    expect(finishBout(run, 'loss', 240)).toEqual({
      run: { ...run, frames: 2040 },
      state: 'failed',
    });
    expect(run.frames).toBe(1800);
  });

  it('replays the same foe on a draw and still counts the time', () => {
    const run = runOf('f1', 2, 1200);
    const result = finishBout(run, 'draw', 5940);
    expect(result.state).toBe('draw');
    expect(result.run.wins).toBe(2);
    expect(result.run.foes[result.run.wins]).toBe(run.foes[run.wins]);
    expect(result.run.frames).toBe(7140);
    expect(run.frames).toBe(1200);
  });

  it('rejects invalid frames, finished runs and unknown outcomes', () => {
    const run = startRun('f1', ROSTER);
    for (const frames of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => finishBout(run, 'win', frames)).toThrow(RangeError);
    }
    expect(() => finishBout(runOf('f1', 6, 3600), 'win', 60)).toThrow(RangeError);
    expect(() => finishBout(run, 'tie' as unknown as 'draw', 60)).toThrow(RangeError);
  });
});

describe('formatTime', () => {
  it('formats 60 Hz frames as minutes, seconds and centiseconds', () => {
    const cases: ReadonlyArray<readonly [number, string]> = [
      [0, '00:00.00'],
      [1, '00:00.01'],
      [59, '00:00.98'],
      [60, '00:01.00'],
      [90, '00:01.50'],
      [3599, '00:59.98'],
      [3600, '01:00.00'],
      [5940, '01:39.00'],
      [35640, '09:54.00'],
      [36000, '10:00.00'],
    ];
    for (const [frames, text] of cases) {
      expect(formatTime(frames)).toBe(text);
    }
  });

  it('truncates fractional frames and shows a placeholder for invalid input', () => {
    expect(formatTime(60.9)).toBe('00:01.00');
    expect(formatTime(-1)).toBe('--:--.--');
    expect(formatTime(Number.NaN)).toBe('--:--.--');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('--:--.--');
  });

  it('never shows two different frame counts as the same time', () => {
    for (let frames = 0; frames < 7200; frames += 1) {
      expect(formatTime(frames)).not.toBe(formatTime(frames + 1));
    }
  });
});

describe('PortRecords', () => {
  it('works in memory when storage is null', () => {
    const records = new PortRecords(null);
    expect(records.get('f1')).toEqual(EMPTY);
    expect(records.lastHero(ROSTER)).toBe('f1');
    records.select('f5');
    expect(records.lastHero(ROSTER)).toBe('f5');
    expect(records.save(runOf('f5', 4, 2400))).toEqual({
      best: { wins: 4, bestFrames: null },
      streakRecord: true,
      timeRecord: false,
    });
    expect(records.get('f5')).toEqual({ wins: 4, bestFrames: null });
  });

  it('breaks records only on strict improvement', () => {
    const records = new PortRecords(null);
    expect(records.save(runOf('f1', 3, 1500))).toEqual({
      best: { wins: 3, bestFrames: null },
      streakRecord: true,
      timeRecord: false,
    });
    expect(records.save(runOf('f1', 3, 1200))).toEqual({
      best: { wins: 3, bestFrames: null },
      streakRecord: false,
      timeRecord: false,
    });
    expect(records.save(runOf('f1', 2, 900))).toEqual({
      best: { wins: 3, bestFrames: null },
      streakRecord: false,
      timeRecord: false,
    });
    expect(records.save(runOf('f1', 6, 9000))).toEqual({
      best: { wins: 6, bestFrames: 9000 },
      streakRecord: true,
      timeRecord: true,
    });
    expect(records.save(runOf('f1', 6, 9000))).toEqual({
      best: { wins: 6, bestFrames: 9000 },
      streakRecord: false,
      timeRecord: false,
    });
    expect(records.save(runOf('f1', 6, 9001))).toEqual({
      best: { wins: 6, bestFrames: 9000 },
      streakRecord: false,
      timeRecord: false,
    });
    expect(records.save(runOf('f1', 6, 8999))).toEqual({
      best: { wins: 6, bestFrames: 8999 },
      streakRecord: false,
      timeRecord: true,
    });
    expect(records.save(runOf('f1', 5, 100))).toEqual({
      best: { wins: 6, bestFrames: 8999 },
      streakRecord: false,
      timeRecord: false,
    });
  });

  it('keeps records per hero', () => {
    const records = new PortRecords(null);
    records.save(runOf('f1', 6, 7200));
    records.save(runOf('f2', 2, 900));
    expect(records.get('f1')).toEqual({ wins: 6, bestFrames: 7200 });
    expect(records.get('f2')).toEqual({ wins: 2, bestFrames: null });
    expect(records.get('f3')).toEqual(EMPTY);
  });

  it('never stores a zero-frame clear time', () => {
    const records = new PortRecords(null);
    expect(records.save(runOf('f1', 6, 0))).toEqual({
      best: { wins: 6, bestFrames: null },
      streakRecord: true,
      timeRecord: false,
    });
  });

  it('ignores invalid runs without writing', () => {
    const storage = memoryStorage();
    const records = new PortRecords(storage);
    const bad: Run[] = [
      runOf('f1', 7, 600),
      runOf('f1', -1, 600),
      runOf('f1', 2.5, 600),
      runOf('f1', 6, Number.NaN),
      runOf('f1', 6, -1),
      { hero: 'f1', foes: ['f2', 'f3', 'f4', 'f5', 'f6'], wins: 5, frames: 600 },
      { hero: '', foes: startRun('f1', ROSTER).foes, wins: 6, frames: 600 },
    ];
    for (const run of bad) {
      expect(records.save(run)).toEqual({ best: EMPTY, streakRecord: false, timeRecord: false });
    }
    expect(records.get('f1')).toEqual(EMPTY);
    expect(storage.writes).toHaveLength(0);
  });

  it('returns copies that cannot corrupt stored records', () => {
    const records = new PortRecords(null);
    const saved = records.save(runOf('f1', 6, 7200));
    saved.best.wins = 0;
    saved.best.bestFrames = 1;
    const read = records.get('f1');
    read.wins = 0;
    read.bestFrames = 1;
    expect(records.get('f1')).toEqual({ wins: 6, bestFrames: 7200 });
  });

  it('persists records and the last hero across instances', () => {
    const storage = memoryStorage();
    const first = new PortRecords(storage);
    first.select('f4');
    first.save(runOf('f4', 6, 7200));
    first.save(runOf('f2', 3, 1500));
    const second = new PortRecords(storage);
    expect(second.lastHero(ROSTER)).toBe('f4');
    expect(second.get('f4')).toEqual({ wins: 6, bestFrames: 7200 });
    expect(second.get('f2')).toEqual({ wins: 3, bestFrames: null });
    expect(second.save(runOf('f4', 6, 7200))).toEqual({
      best: { wins: 6, bestFrames: 7200 },
      streakRecord: false,
      timeRecord: false,
    });
  });

  it('only touches the opf.port.v1 key and skips writes without a new record', () => {
    const storage = memoryStorage();
    const records = new PortRecords(storage);
    records.select('f2');
    records.save(runOf('f2', 6, 7200));
    const writesAfterRecord = storage.writes.length;
    expect(writesAfterRecord).toBeGreaterThan(0);
    records.save(runOf('f2', 6, 7200));
    records.select('f2');
    expect(storage.writes).toHaveLength(writesAfterRecord);
    expect(storage.writes.every((key) => key === KEY)).toBe(true);
    expect(storage.reads.every((key) => key === KEY)).toBe(true);
    expect(Array.from(storage.data.keys())).toEqual([KEY]);
  });

  it('falls back to the first fighter when the last hero is unknown', () => {
    const records = new PortRecords(null);
    records.select('f9');
    expect(records.lastHero(ROSTER)).toBe('f1');
    records.select('');
    expect(records.lastHero(ROSTER)).toBe('f1');
    records.select('f3');
    expect(records.lastHero(ROSTER)).toBe('f3');
    expect(records.lastHero(['f6', 'f7'])).toBe('f6');
    expect(() => records.lastHero([])).toThrow();
  });

  const corrupt: readonly string[] = [
    '',
    'not json',
    'null',
    '42',
    '"text"',
    '[]',
    '{}',
    '{"records":{}}',
    '{"records":"x","last":7}',
    '{"records":[null,1,"x",[],{}]}',
    '{"last":"f9","records":[{"hero":"","wins":1,"bestFrames":null}]}',
  ];
  for (const raw of corrupt) {
    it(`falls back safely on corrupt data: ${raw === '' ? '(empty string)' : raw}`, () => {
      const records = new PortRecords(memoryStorage(raw));
      for (const hero of ROSTER) {
        expect(records.get(hero)).toEqual(EMPTY);
      }
      expect(records.lastHero(ROSTER)).toBe('f1');
      expect(records.save(runOf('f2', 2, 900)).streakRecord).toBe(true);
      expect(records.get('f2')).toEqual({ wins: 2, bestFrames: null });
    });
  }

  it('drops invalid stored entries and keeps valid ones', () => {
    const raw = JSON.stringify({
      last: 'f6',
      records: [
        { hero: 'f1', wins: 7, bestFrames: null },
        { hero: 'f2', wins: 3, bestFrames: 100 },
        { hero: 'f3', wins: 6, bestFrames: -5 },
        { hero: 'f4', wins: 2.5, bestFrames: null },
        { hero: 'f5', wins: '6', bestFrames: null },
        { hero: 'f5', wins: 2 },
        { hero: 'f6', wins: 6, bestFrames: 7200 },
        { hero: 'f7', wins: 4, bestFrames: null },
        { hero: 'f7', wins: 6, bestFrames: 1 },
      ],
    });
    const records = new PortRecords(memoryStorage(raw));
    for (const hero of ['f1', 'f2', 'f3', 'f4', 'f5']) {
      expect(records.get(hero)).toEqual(EMPTY);
    }
    expect(records.get('f6')).toEqual({ wins: 6, bestFrames: 7200 });
    expect(records.get('f7')).toEqual({ wins: 4, bestFrames: null });
    expect(records.lastHero(ROSTER)).toBe('f6');
  });

  it('treats prototype property names as ordinary heroes', () => {
    const roster = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'f5', 'f6', 'f7'];
    const storage = memoryStorage();
    const records = new PortRecords(storage);
    for (const hero of roster) {
      expect(records.get(hero)).toEqual(EMPTY);
    }
    const run: Run = { ...startRun('__proto__', roster), wins: 3, frames: 900 };
    expect(records.save(run).streakRecord).toBe(true);
    records.select('constructor');
    const reloaded = new PortRecords(storage);
    expect(reloaded.get('__proto__')).toEqual({ wins: 3, bestFrames: null });
    expect(reloaded.get('constructor')).toEqual(EMPTY);
    expect(reloaded.get('toString')).toEqual(EMPTY);
    expect(reloaded.lastHero(roster)).toBe('constructor');
  });

  it('is not polluted by __proto__ keys in stored data', () => {
    const raw =
      '{"__proto__":{"last":"f3","records":[{"hero":"f3","wins":6,"bestFrames":60}]},' +
      '"records":[{"__proto__":{"hero":"f2","wins":5,"bestFrames":null}}]}';
    const records = new PortRecords(memoryStorage(raw));
    expect(records.lastHero(ROSTER)).toBe('f1');
    expect(records.get('f2')).toEqual(EMPTY);
    expect(records.get('f3')).toEqual(EMPTY);
    expect(({} as Record<string, unknown>)['last']).toBeUndefined();
  });

  it('keeps working in process when storage throws', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('denied');
      },
      setItem(): void {
        throw new Error('quota');
      },
    };
    const records = new PortRecords(broken);
    records.select('f3');
    expect(records.lastHero(ROSTER)).toBe('f3');
    expect(records.save(runOf('f3', 6, 7200))).toEqual({
      best: { wins: 6, bestFrames: 7200 },
      streakRecord: true,
      timeRecord: true,
    });
    expect(records.get('f3')).toEqual({ wins: 6, bestFrames: 7200 });
  });

  it('keeps loaded records when only writing fails', () => {
    const source = memoryStorage();
    new PortRecords(source).save(runOf('f1', 4, 2400));
    const readOnly = {
      getItem: (key: string): string | null => source.getItem(key),
      setItem(): void {
        throw new Error('quota');
      },
    };
    const records = new PortRecords(readOnly);
    expect(records.get('f1')).toEqual({ wins: 4, bestFrames: null });
    expect(records.save(runOf('f1', 5, 3000)).streakRecord).toBe(true);
    expect(records.get('f1')).toEqual({ wins: 5, bestFrames: null });
  });

  it('retains a local selection after a failed write, merges other heroes, then retries on selection', () => {
    const source = memoryStorage();
    const other = new PortRecords(source);
    other.select('f1');
    let denied = true;
    const local = new PortRecords({
      getItem: key => source.getItem(key),
      setItem: (key, value) => {
        if (denied) throw new Error('quota');
        source.setItem(key, value);
      },
    });
    local.select('f3');
    local.save(runOf('f3', 5, 2500));
    other.save(runOf('f1', 4, 2000));
    local.refresh();
    expect(local.lastHero(ROSTER)).toBe('f3');
    expect(local.get('f1').wins).toBe(4);
    denied = false;
    local.select('f3');
    const reopened = new PortRecords(source);
    expect(reopened.lastHero(ROSTER)).toBe('f3');
    expect(reopened.get('f3').wins).toBe(5);
    expect(reopened.get('f1').wins).toBe(4);
  });

  it('plays a full run into the records', () => {
    const records = new PortRecords(memoryStorage());
    let run = startRun(records.lastHero(ROSTER), ROSTER);
    run = finishBout(run, 'win', 600).run;
    run = finishBout(run, 'draw', 300).run;
    let state = 'next';
    while (state === 'next') {
      const result = finishBout(run, 'win', 600);
      run = result.run;
      state = result.state;
    }
    expect(state).toBe('clear');
    expect(run.frames).toBe(3900);
    expect(records.save(run)).toEqual({
      best: { wins: 6, bestFrames: 3900 },
      streakRecord: true,
      timeRecord: true,
    });
    expect(formatTime(records.get('f1').bestFrames ?? -1)).toBe('01:05.00');
  });
});
