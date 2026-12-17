import { characters } from '@characters/index';
import type { ControlModes } from '@core/index';
import type { FightSceneData } from '../scenes/FightScene';
import type { PresentationProfile } from '../presentation';
import { matchControls } from './matchControls';
import { difficultyAt, finishBout, PortRecords, startRun, type Run } from './portRun';

/** A stable route makes personal times comparable. A roster expansion never changes an existing record. */
export const PORT_ORDER = ['sanji', 'twinkle', 'labubu', 'aokiji', 'shanks', 'luffy', 'akainu'] as const;
export const PORT_PICKS = ['luffy', 'sanji', 'akainu', 'aokiji', 'shanks', 'labubu', 'twinkle'] as const;
export const portAvailable = () => PORT_ORDER.every(id => !!characters[id]);
export const portStart = (hero: string) => startRun(hero, PORT_ORDER);

let records: PortRecords | undefined;
export function portRecords(): PortRecords {
  if (!records) {
    let storage: Storage | null = null;
    try { storage = globalThis.localStorage ?? null; } catch { /* In-memory records are sufficient for play. */ }
    records = new PortRecords(storage);
  }
  return records;
}

export function portFight(run: Run, profile: PresentationProfile, controls: ControlModes): FightSceneData {
  const p2 = run.foes[run.wins];
  if (!p2 || !portAvailable() || profile.art !== 'anime') throw new Error('港口连战需要完整的七人阵容');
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
