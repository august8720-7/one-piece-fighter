import { arenaFor, cycleArena, isArena, type ArenaId } from './arenaJourney';

export type ArenaStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** What the match scenes need to know. FightSceneData satisfies it as it is. */
export interface ArenaRequest {
  art?: unknown;
  scope?: unknown;
  mode?: unknown;
  arena?: unknown;
  portRun?: { readonly wins: number } | undefined;
}

const KEY = 'opf.arena.v1';
/** Where free play starts, and where an unreadable record lands. */
export const DEFAULT_ARENA: ArenaId = 'jetty';

/** The free-play choice. The harbour ladder neither reads nor writes it. */
export class ArenaChoice {
  private current: ArenaId = DEFAULT_ARENA;

  /** `visit` is a one-session override from a review link; it is never written back. */
  constructor(private readonly storage: ArenaStorage | null, visit?: unknown) {
    try {
      const saved: unknown = storage?.getItem(KEY);
      if (isArena(saved)) this.current = saved;
    } catch { /* Unreadable storage keeps the default. */ }
    if (isArena(visit)) this.current = visit;
  }

  get(): ArenaId {
    return this.current;
  }

  set(id: unknown): ArenaId {
    if (!isArena(id)) return this.current;
    this.current = id;
    try { this.storage?.setItem(KEY, id); } catch { /* The session keeps the choice. */ }
    return id;
  }

  cycle(direction: 1 | -1): ArenaId {
    return this.set(cycleArena(this.current, direction));
  }
}

let shared: ArenaChoice | undefined;
/** Survives rematches and scene changes even when storage is unavailable. */
export function arenaChoice(): ArenaChoice {
  if (!shared) {
    let storage: ArenaStorage | null = null;
    let visit: string | null = null;
    try {
      storage = globalThis.localStorage ?? null;
      visit = new URLSearchParams(globalThis.location?.search ?? '').get('arena');
    } catch { /* Memory only. */ }
    shared = new ArenaChoice(storage, visit);
  }
  return shared;
}

/**
 * The one decision shared by loading and the fight itself. Ladder progress wins outright;
 * the remembered choice only fills in for free play that names no arena of its own.
 */
export function matchArena(request: ArenaRequest, remembered: unknown): ArenaId {
  if (request.art !== 'anime' || request.scope === 'sample') return 'marineford';
  if (request.portRun) return arenaFor(request.portRun.wins, undefined);
  return arenaFor(undefined, isArena(request.arena) ? request.arena : remembered);
}

/** A missing or broken picture never blocks a match: the proven stage takes over. */
export function playableArena(wanted: ArenaId, pictureReady: boolean): ArenaId {
  return wanted !== 'marineford' && pictureReady ? wanted : 'marineford';
}
