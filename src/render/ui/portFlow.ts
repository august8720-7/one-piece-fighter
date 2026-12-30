import { characters } from '@characters/index';
import type { ControlModes } from '@core/index';
import type { FightSceneData } from '../scenes/FightScene';
import type { PresentationProfile } from '../presentation';
import { matchControls } from './matchControls';
import { progressStorage } from './progressStorage';
import { difficultyAt, finishBout, PortRecords, type Run } from './portRun';
import { releasedPcRosterIds } from '@characters/rosterAvailability1004';
import { ladderFor, PORT_ORDER, portPicks } from './portRoster';
import { arenaAt } from '../stage/arenaJourney';
import { ARENA_NAMES } from '../stage/arenaNames';
import type { MatchReport } from './matchReport';
import { factsOf, TrialRecords } from './portTrial';

/** A stable route makes personal times comparable. A roster expansion never changes an existing record. */
export { PORT_ORDER };
export const PORT_PICKS = portPicks(releasedPcRosterIds(), Object.keys(characters));
export const portAvailable = () => PORT_ORDER.every(id => !!characters[id]);
export const portStart = (hero: string) => ladderFor(hero, PORT_PICKS);

/** Active menus repaint once per relevant storage update, never once per game frame. */
export function watchPortRecords(update: () => void): () => void {
  const receive = (event: StorageEvent) => {
    if (event.key === 'opf.port.v1' || event.key === 'opf.port.trial.v1') update();
  };
  globalThis.addEventListener?.('storage', receive);
  return () => globalThis.removeEventListener?.('storage', receive);
}

let records: PortRecords | undefined;
export function portRecords(): PortRecords {
  records ??= new PortRecords(progressStorage);
  records.refresh();
  return records;
}

export function portFight(run: Run, profile: PresentationProfile, controls: ControlModes): FightSceneData {
  const p2 = run.foes[run.wins];
  if (!p2 || !portAvailable() || profile.art !== 'anime') throw new Error('港口连战需要完整的对战阵容');
  return { ...profile, scope: 'full', p1: run.hero, p2, mode: 'cpu', difficulty: difficultyAt(run.wins),
    controlModes: matchControls('cpu', controls), portRun: run };
}

export function portSelection(hero: string, profile: PresentationProfile) {
  return { ...profile, scope: 'full' as const, mode: 'cpu' as const, portSelect: true,
    p1: hero, p2: portStart(hero).foes[0]! };
}

export function settlePort(run: Run, winner: 0 | 1, frames: number, records = portRecords()) {
  const outcome = finishBout(run, winner === 0 ? 'win' : 'loss', frames);
  const saved = records.save(outcome.run);
  return { ...outcome, ...saved, lastFoe: run.foes[run.wins]!, boutFrames: frames };
}

/** A rematch for learning never mutates the challenge result, streak or best time. */
export function settleSpar(run: Run, winner: 0 | 1, frames: number, records = portRecords()) {
  return { state: 'spar' as const, run, lastFoe: run.foes[run.wins]!, boutFrames: frames,
    sparWon: winner === 0, best: records.get(run.hero), streakRecord: false, timeRecord: false };
}
export type PortResult = ReturnType<typeof settlePort> | ReturnType<typeof settleSpar>;
export const LEVEL_NAME = { easy: '简单', normal: '普通', hard: '困难' } as const;

let trials: TrialRecords | undefined;
export function portTrials(): TrialRecords {
  trials ??= new TrialRecords(progressStorage);
  trials.refresh();
  return trials;
}

/** The arena of the bout that follows `wins` victories. */
export const arenaLabel = (wins: number): string => ARENA_NAMES[arenaAt(wins)];

/** Stars use the same report and frame count as the summary. A spar is judged, never stored. */
export function judgeBout(result: PortResult, report: MatchReport, hero: { hp: number; def: { maxHp: number } },
  records = portTrials()) {
  const won = result.state === 'spar' ? result.sparWon : result.state === 'next' || result.state === 'clear';
  const index = result.state === 'spar' || !won ? result.run.wins : result.run.wins - 1;
  const verdict = records.settle(result.run.hero, index,
    factsOf(report[0], report[1], hero, result.boutFrames, won), result.state !== 'spar');
  const over = result.state === 'clear' || result.state === 'failed';
  return { ...verdict, grade: over ? records.closeRun(result.run.hero, result.run.wins) : null };
}
export type PortTrial = ReturnType<typeof judgeBout>;
