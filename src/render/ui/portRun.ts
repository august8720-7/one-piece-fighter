export type Run = {
  hero: string;
  foes: readonly string[];
  wins: number;
  frames: number;
};

export type RecordEntry = { wins: number; bestFrames: number | null };

export type PortStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const STORAGE_KEY = 'opf.port.v1';
const FOE_COUNT = 6;
const FRAMES_PER_SECOND = 60;
const NO_TIME = '--:--.--';

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function own(source: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
}

function uniqueIds(roster: readonly string[]): string[] {
  const list: readonly unknown[] = Array.isArray(roster) ? roster : [];
  const ids: string[] = [];
  for (const id of list) {
    if (isId(id) && ids.indexOf(id) < 0) ids.push(id);
  }
  return ids;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function isSavable(run: Run): boolean {
  return (
    isId(run.hero) &&
    Array.isArray(run.foes) &&
    run.foes.length === FOE_COUNT &&
    isCount(run.wins) &&
    run.wins <= FOE_COUNT &&
    isCount(run.frames)
  );
}

function parseStored(item: unknown): { hero: string; entry: RecordEntry } | null {
  if (!isObject(item)) return null;
  const hero = own(item, 'hero');
  const wins = own(item, 'wins');
  const bestFrames = own(item, 'bestFrames');
  if (!isId(hero) || !isCount(wins) || wins > FOE_COUNT) return null;
  if (bestFrames === null) return { hero, entry: { wins, bestFrames: null } };
  if (!isCount(bestFrames) || bestFrames === 0 || wins !== FOE_COUNT) return null;
  return { hero, entry: { wins, bestFrames } };
}

export function startRun(hero: string, roster: readonly string[]): Run {
  const fighters = uniqueIds(roster);
  if (!isId(hero) || fighters.indexOf(hero) < 0) {
    throw new Error(`portRun: hero "${String(hero)}" is not in the roster`);
  }
  const foes = fighters.filter((id) => id !== hero);
  if (foes.length !== FOE_COUNT) {
    throw new Error(`portRun: expected ${FOE_COUNT} foes, got ${foes.length}`);
  }
  return { hero, foes: Object.freeze(foes), wins: 0, frames: 0 };
}

export function difficultyAt(wins: number): 'easy' | 'normal' | 'hard' {
  if (wins >= 4) return 'hard';
  if (wins >= 2) return 'normal';
  return 'easy';
}

export function finishBout(
  run: Run,
  outcome: 'win' | 'loss' | 'draw',
  frames: number,
): { run: Run; state: 'next' | 'failed' | 'clear' | 'draw' } {
  if (!isCount(frames)) {
    throw new RangeError(`portRun: bout frames must be a non-negative integer, got ${String(frames)}`);
  }
  if (!isCount(run.wins) || !isCount(run.frames) || run.wins >= run.foes.length) {
    throw new RangeError('portRun: run is invalid or already cleared');
  }
  const total = run.frames + frames;
  switch (outcome) {
    case 'win': {
      const wins = run.wins + 1;
      return {
        run: { hero: run.hero, foes: run.foes, wins, frames: total },
        state: wins >= run.foes.length ? 'clear' : 'next',
      };
    }
    case 'loss':
      return { run: { hero: run.hero, foes: run.foes, wins: run.wins, frames: total }, state: 'failed' };
    case 'draw':
      return { run: { hero: run.hero, foes: run.foes, wins: run.wins, frames: total }, state: 'draw' };
    default:
      throw new RangeError(`portRun: unknown outcome "${String(outcome)}"`);
  }
}

export function formatTime(frames: number): string {
  const whole = Math.floor(frames);
  if (!isCount(whole)) return NO_TIME;
  const centis = Math.floor((whole * 100) / FRAMES_PER_SECOND);
  const minutes = Math.floor(centis / 6000);
  const seconds = Math.floor(centis / 100) % 60;
  return `${pad2(minutes)}:${pad2(seconds)}.${pad2(centis % 100)}`;
}

export class PortRecords {
  private readonly storage: PortStorage | null;
  private readonly entries = new Map<string, RecordEntry>();
  private last: string | null = null;
  private writePending = false;

  constructor(storage: PortStorage | null) {
    this.storage = storage;
    this.load();
  }

  lastHero(roster: readonly string[]): string {
    const fighters = uniqueIds(roster);
    if (this.last !== null && fighters.indexOf(this.last) >= 0) return this.last;
    const first = fighters[0];
    if (first === undefined) throw new Error('portRun: roster has no valid fighter');
    return first;
  }

  select(hero: string): void {
    if (!isId(hero)) return;
    this.load();
    if (hero === this.last && !this.writePending) return;
    this.last = hero;
    this.persist();
  }

  get(hero: string): RecordEntry {
    const entry = this.entries.get(hero);
    return entry === undefined
      ? { wins: 0, bestFrames: null }
      : { wins: entry.wins, bestFrames: entry.bestFrames };
  }

  save(run: Run): { best: RecordEntry; streakRecord: boolean; timeRecord: boolean } {
    this.load();
    const prev = this.get(run.hero);
    if (!isSavable(run)) return { best: prev, streakRecord: false, timeRecord: false };
    const streakRecord = run.wins > prev.wins;
    const timeRecord =
      run.wins === FOE_COUNT &&
      run.frames > 0 &&
      (prev.bestFrames === null || run.frames < prev.bestFrames);
    if (!streakRecord && !timeRecord) {
      if (this.writePending) this.persist();
      return { best: prev, streakRecord, timeRecord };
    }
    const wins = streakRecord ? run.wins : prev.wins;
    const bestFrames = timeRecord ? run.frames : prev.bestFrames;
    this.entries.set(run.hero, { wins, bestFrames });
    this.persist();
    return { best: { wins, bestFrames }, streakRecord, timeRecord };
  }

  /** Merge progress from another tab when opening a menu or a bout. */
  refresh(): void { this.load(); }

  private load(): void {
    if (this.storage === null) return;
    let parsed: unknown;
    try {
      const raw: unknown = this.storage.getItem(STORAGE_KEY);
      if (typeof raw !== 'string') return;
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isObject(parsed)) return;
    const last = own(parsed, 'last');
    if (isId(last) && !this.writePending) this.last = last;
    const records = own(parsed, 'records');
    if (!Array.isArray(records)) return;
    // A different tab may have saved a better score since this instance opened.
    // Only the first valid occurrence per hero in each snapshot is authoritative.
    const seen = new Set<string>();
    for (const item of records as readonly unknown[]) {
      const stored = parseStored(item);
      if (stored === null || seen.has(stored.hero)) continue;
      seen.add(stored.hero);
      const prev = this.entries.get(stored.hero);
      if (!prev || stored.entry.wins > prev.wins ||
        (stored.entry.bestFrames !== null && (prev.bestFrames === null || stored.entry.bestFrames < prev.bestFrames))) {
        this.entries.set(stored.hero, stored.entry);
      }
    }
  }

  private persist(): void {
    if (this.storage === null) return;
    const records: Array<{ hero: string; wins: number; bestFrames: number | null }> = [];
    this.entries.forEach((entry, hero) => {
      records.push({ hero, wins: entry.wins, bestFrames: entry.bestFrames });
    });
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ last: this.last, records }));
      this.writePending = false;
    } catch {
      this.writePending = true;
    }
  }
}
