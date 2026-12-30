import { arenaAt, type ArenaId } from '../stage/arenaJourney';
import { formatTime, type PortStorage } from './portRun';

export type GoalId = 'first' | 'guard' | 'combo' | 'counter' | 'burst' | 'health';
export type GoalState = 'open' | 'done' | 'lost';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

export const TRIAL_BOUTS = 6;
export const STARS_PER_BOUT = 3;
export const MAX_STARS = TRIAL_BOUTS * STARS_PER_BOUT;
/** One bit per star: stars are collected independently, and every merge is idempotent. */
export const STAR = { win: 1, goal: 2, pace: 4 } as const;
const FULL_MARK = STAR.win | STAR.goal | STAR.pace;

export const GUARD_BLOCKS = 3;
export const COMBO_HITS = 3;
export const COUNTER_HITS = 1;
/** No single meterless special reaches this, so it always asks for a combo, a counter or a super. */
export const BURST_DAMAGE = 150;
export const PACE_SECONDS = 60;
export const PACE_FRAMES = PACE_SECONDS * 60;
const HEALTH_NUM = 2;
const HEALTH_DEN = 5;
export const GRADE_S_STARS = 16;
export const GRADE_A_STARS = 12;
export const GRADE_C_WINS = 3;
export const PACE_LABEL = `${PACE_SECONDS} 秒内取胜`;

const STORAGE_KEY = 'opf.port.trial.v1';
const GRADES: readonly Grade[] = ['D', 'C', 'B', 'A', 'S'];

/** What one side contributes; structurally satisfied by a MatchReport entry. */
export type TrialSide = {
  blocks: number;
  longest: number;
  counters: number;
  bestDamage: number;
  firstBlood: boolean;
  hurt: boolean;
};

/** Everything a bout is judged on. A live read passes the same shape before the result is known. */
export type BoutFacts = {
  won: boolean;
  /** Fight-phase logic frames of the whole bout, including a replayed draw. */
  frames: number;
  hp: number;
  maxHp: number;
  firstBlood: boolean;
  /** Somebody has already landed the first damaging contact. */
  firstDecided: boolean;
  blocks: number;
  longest: number;
  counters: number;
  bestDamage: number;
};

export type Goal = {
  readonly id: GoalId;
  /** Full sentence for the opening prompt. */
  readonly title: string;
  /** Compact name for the fight strip and the summary. */
  readonly label: string;
  readonly state: (facts: BoutFacts) => GoalState;
  /** Live value while the goal is still open. Empty when a number would add nothing. */
  readonly live: (facts: BoutFacts) => string;
  /** Why the star was missed. */
  readonly miss: (facts: BoutFacts) => string;
};

export type StarLine = {
  label: string;
  /** The condition itself holds, whether or not the star is counted. */
  met: boolean;
  /** Counted for this bout: the condition holds, the bout was won and it was not a spar. */
  earned: boolean;
  /** Counted now and never collected before. */
  fresh: boolean;
  miss: string;
};

export type Verdict = {
  index: number;
  counted: boolean;
  won: boolean;
  lines: readonly [StarLine, StarLine, StarLine];
  earned: number;
  fresh: number;
  /** Stars this fighter has collected in total, 0..18. */
  heroStars: number;
  /** Stars earned inside the current run. */
  runStars: number;
};

export type RunGrade = { grade: Grade; best: Grade; record: boolean; stars: number; hint: string };

type Entry = { marks: number[]; grade: Grade | null };
type Ladder = Exclude<ArenaId, 'marineford'>;

const num = (value: number): number => (value > 0 && value < Infinity ? value : 0);
const count = (value: number): number => Math.floor(num(value));
const reach = (value: number, need: number): GoalState => (num(value) >= need ? 'done' : 'open');
const percent = (facts: BoutFacts): number =>
  num(facts.maxHp) > 0 ? Math.floor((num(facts.hp) * 100) / facts.maxHp) : 0;
const healthy = (facts: BoutFacts): boolean =>
  num(facts.maxHp) > 0 && num(facts.hp) * HEALTH_DEN >= facts.maxHp * HEALTH_NUM;

/** One basic skill per arena, ordered from the easiest to read to the hardest to hold. */
const GOALS: Readonly<Record<Ladder, Goal>> = {
  jetty: {
    id: 'first',
    title: '抢先打中对手',
    label: '先手命中',
    state: (f) => (f.firstBlood ? 'done' : f.firstDecided ? 'lost' : 'open'),
    live: () => '',
    miss: (f) => (f.firstDecided ? '对手先打中了你' : '没有打中对手'),
  },
  belfry: {
    id: 'guard',
    title: `防住对手 ${GUARD_BLOCKS} 次进攻`,
    label: `防住 ${GUARD_BLOCKS} 次`,
    state: (f) => reach(f.blocks, GUARD_BLOCKS),
    live: (f) => `${Math.min(count(f.blocks), GUARD_BLOCKS)} / ${GUARD_BLOCKS}`,
    miss: (f) => `只防住 ${count(f.blocks)} 次`,
  },
  maple: {
    id: 'combo',
    title: `打出 ${COMBO_HITS} 连击`,
    label: `${COMBO_HITS} 连击`,
    state: (f) => reach(f.longest, COMBO_HITS),
    live: (f) => (count(f.longest) > 0 ? `最高 ${count(f.longest)}` : ''),
    miss: (f) => `最高 ${count(f.longest)} 连击`,
  },
  aurora: {
    id: 'counter',
    title: `对手出招时抢先打中 ${COUNTER_HITS} 次`,
    label: `破招 ${COUNTER_HITS} 次`,
    state: (f) => reach(f.counters, COUNTER_HITS),
    live: () => '',
    miss: () => '没有打出破招',
  },
  forge: {
    id: 'burst',
    title: `单招或连招打出${BURST_DAMAGE}伤害`,
    label: `单招或连招${BURST_DAMAGE}`,
    state: (f) => reach(f.bestDamage, BURST_DAMAGE),
    live: (f) => (count(f.bestDamage) > 0 ? `最高 ${count(f.bestDamage)}` : ''),
    miss: (f) => `最高伤害 ${count(f.bestDamage)}`,
  },
  tempest: {
    id: 'health',
    title: '留住四成生命取胜',
    label: '四成生命取胜',
    // Health never comes back, so falling below the line settles it early.
    state: (f) => (!healthy(f) ? 'lost' : f.won ? 'done' : 'open'),
    live: (f) => `现 ${percent(f)}%`,
    miss: (f) => `剩余生命 ${percent(f)}%`,
  },
};

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isGrade(value: unknown): value is Grade {
  return typeof value === 'string' && (GRADES as readonly string[]).indexOf(value) >= 0;
}

function own(source: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
}

function toMark(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value & FULL_MARK : 0;
}

function bits(mark: number): number {
  return (mark & 1) + ((mark >> 1) & 1) + ((mark >> 2) & 1);
}

function blank(): number[] {
  return [0, 0, 0, 0, 0, 0];
}

function sum(marks: readonly (number | undefined)[]): number {
  let total = 0;
  for (let i = 0; i < TRIAL_BOUTS; i++) total += bits(marks[i] ?? 0);
  return total;
}

function rank(grade: Grade): number {
  return GRADES.indexOf(grade);
}

/** The goal follows the arena of ladder bout `index` (0..5), never the opponent. */
export function goalAt(index: number): Goal {
  const arena = arenaAt(index);
  if (arena === 'marineford') throw new RangeError(`portTrial: bout ${String(index)} has no ladder arena`);
  return GOALS[arena];
}

export function factsOf(
  self: TrialSide,
  foe: TrialSide,
  hero: { hp: number; def: { maxHp: number } },
  frames: number,
  won: boolean,
): BoutFacts {
  return {
    won,
    frames,
    hp: Math.max(0, hero.hp),
    maxHp: hero.def.maxHp,
    firstBlood: self.firstBlood,
    firstDecided: self.hurt || foe.hurt,
    blocks: self.blocks,
    longest: self.longest,
    counters: self.counters,
    bestDamage: self.bestDamage,
  };
}

/** `met` holds the conditions that are true; `mark` holds the stars a win turns them into. */
export function judge(index: number, facts: BoutFacts): { met: number; mark: number } {
  const goal = goalAt(index);
  const won = facts.won === true;
  const paced = won && Number.isSafeInteger(facts.frames) && facts.frames > 0 && facts.frames <= PACE_FRAMES;
  const met = (won ? STAR.win : 0) | (goal.state(facts) === 'done' ? STAR.goal : 0) | (paced ? STAR.pace : 0);
  return { met, mark: won ? met : 0 };
}

/** One short line under the health bars while the bout is running. */
export function stripLine(index: number, facts: BoutFacts): { state: GoalState; text: string } {
  const goal = goalAt(index);
  const state = goal.state(facts);
  if (state === 'done') return { state, text: `✓  ${goal.label}` };
  if (state === 'lost') return { state, text: `✗  ${goal.label}` };
  const live = goal.live(facts);
  return { state, text: live ? `目标  ${goal.label}    ${live}` : `目标  ${goal.label}` };
}

/** Opening prompt. `held` marks a goal star this fighter already owns. */
export function openingLine(index: number, spar: boolean, held: boolean): string {
  const { title } = goalAt(index);
  if (spar) return `练习目标    ${title}    不计星`;
  return held ? `本战目标    ${title}    已得` : `本战目标    ${title}`;
}

/** The single sentence under the three stars of the summary. */
export function verdictNote(verdict: Verdict): string {
  if (!verdict.counted) return '练习战不计星';
  if (!verdict.won) return verdict.lines[1].met ? '目标已达成，取胜后才计星' : '取胜后才计星';
  const missed = verdict.lines.map((line) => line.miss).filter((text) => text.length > 0).join(' · ');
  const gained = verdict.fresh > 0 ? `新得 ${verdict.fresh} 星` : verdict.earned === STARS_PER_BOUT ? '三星全拿' : '';
  return [gained, missed].filter((text) => text.length > 0).join('    ');
}

export function gradeOf(wins: number, stars: number): Grade {
  const won = count(wins);
  const earned = count(stars);
  if (won >= TRIAL_BOUTS) return earned >= GRADE_S_STARS ? 'S' : earned >= GRADE_A_STARS ? 'A' : 'B';
  return won >= GRADE_C_WINS ? 'C' : 'D';
}

/** What separates this run from the next grade. */
export function gradeHint(wins: number, stars: number): string {
  const earned = count(stars);
  switch (gradeOf(wins, stars)) {
    case 'S':
      return '已是最高评级，换一名选手再闯';
    case 'A':
      return `本趟再多 ${GRADE_S_STARS - earned} 星可到 S`;
    case 'B':
      return `本趟再多 ${GRADE_A_STARS - earned} 星可到 A`;
    case 'C':
      return '六战全胜可到 B';
    default:
      return '赢下三战可到 C';
  }
}

function parseEntry(item: unknown): { hero: string; entry: Entry } | null {
  if (!isObject(item)) return null;
  const hero = own(item, 'hero');
  if (!isId(hero)) return null;
  const stored = own(item, 'marks');
  const list: readonly unknown[] = Array.isArray(stored) ? stored : [];
  const marks = blank();
  for (let i = 0; i < TRIAL_BOUTS; i++) marks[i] = toMark(list[i]);
  const grade = own(item, 'grade');
  return { hero, entry: { marks, grade: isGrade(grade) ? grade : null } };
}

/**
 * Stars and the best grade per fighter, under its own storage key.
 * The marks of the run in progress live in memory only: a new run starts at bout 0.
 */
export class TrialRecords {
  private readonly storage: PortStorage | null;
  private readonly entries = new Map<string, Entry>();
  private run: { hero: string; marks: number[] } | null = null;

  constructor(storage: PortStorage | null) {
    this.storage = storage;
    this.load();
  }

  marks(hero: string): number[] {
    const entry = this.entries.get(hero);
    return entry === undefined ? blank() : entry.marks.slice(0, TRIAL_BOUTS);
  }

  stars(hero: string): number {
    const entry = this.entries.get(hero);
    return entry === undefined ? 0 : sum(entry.marks);
  }

  grade(hero: string): Grade | null {
    return this.entries.get(hero)?.grade ?? null;
  }

  runStars(hero: string): number {
    return this.run !== null && this.run.hero === hero ? sum(this.run.marks) : 0;
  }

  /** Judge one bout. A spar (`counted` false) is judged for feedback and never stored. */
  settle(hero: string, index: number, facts: BoutFacts, counted = true): Verdict {
    const goal = goalAt(index);
    const { met, mark } = judge(index, facts);
    const tracked = counted && isId(hero);
    if (tracked) this.load();
    const earned = tracked ? mark : 0;
    const before = this.entries.get(hero)?.marks[index] ?? 0;
    const fresh = earned & ~before;
    if (tracked) {
      if (index === 0 || this.run === null || this.run.hero !== hero) this.run = { hero, marks: blank() };
      this.run.marks[index] = (this.run.marks[index] ?? 0) | earned;
      if (fresh !== 0) {
        const entry = this.entry(hero);
        entry.marks[index] = before | fresh;
        this.persist();
      }
    }
    const line = (bit: number, label: string, miss: string): StarLine => ({
      label,
      met: (met & bit) !== 0,
      earned: (earned & bit) !== 0,
      fresh: (fresh & bit) !== 0,
      miss: (met & bit) !== 0 ? '' : miss,
    });
    return {
      index,
      counted,
      won: facts.won === true,
      lines: [
        line(STAR.win, '取胜', ''),
        line(STAR.goal, goal.label, goal.miss(facts)),
        line(STAR.pace, PACE_LABEL, `用时 ${formatTime(facts.frames)}`),
      ],
      earned: bits(earned),
      fresh: bits(fresh),
      heroStars: this.stars(hero),
      runStars: this.runStars(hero),
    };
  }

  /** Grade the run that just ended. Calling it again with the same run changes nothing. */
  closeRun(hero: string, wins: number): RunGrade {
    this.load();
    const stars = Math.min(this.runStars(hero), count(wins) * STARS_PER_BOUT);
    const grade = gradeOf(wins, stars);
    const previous = this.grade(hero);
    const record = rank(grade) > rank(previous ?? 'D');
    if (isId(hero) && (previous === null || record)) {
      this.entry(hero).grade = grade;
      this.persist();
    }
    return { grade, best: this.grade(hero) ?? grade, record, stars, hint: gradeHint(wins, stars) };
  }

  private entry(hero: string): Entry {
    let entry = this.entries.get(hero);
    if (entry === undefined) {
      entry = { marks: blank(), grade: null };
      this.entries.set(hero, entry);
    }
    return entry;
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
    const records = own(parsed, 'records');
    if (!Array.isArray(records)) return;
    for (const item of records as readonly unknown[]) {
      const stored = parseEntry(item);
      if (stored === null) continue;
      // A duplicated fighter is merged, so a damaged file never costs a collected star.
      const entry = this.entry(stored.hero);
      for (let i = 0; i < TRIAL_BOUTS; i++) entry.marks[i] = (entry.marks[i] ?? 0) | (stored.entry.marks[i] ?? 0);
      const grade = stored.entry.grade;
      if (grade !== null && (entry.grade === null || rank(grade) > rank(entry.grade))) entry.grade = grade;
    }
  }

  private persist(): void {
    if (this.storage === null) return;
    const records: Array<{ hero: string; marks: number[]; grade: Grade | null }> = [];
    this.entries.forEach((entry, hero) => {
      records.push({ hero, marks: entry.marks.slice(0, TRIAL_BOUTS), grade: entry.grade });
    });
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ records }));
    } catch {
      return;
    }
  }
}
