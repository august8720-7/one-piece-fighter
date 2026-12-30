export const ARENA_IDS = [
  'jetty',
  'belfry',
  'maple',
  'aurora',
  'forge',
  'tempest',
  'marineford',
] as const;

export type ArenaId = (typeof ARENA_IDS)[number];

const LADDER_FIGHTS = 6;
const LEGACY_ARENA: ArenaId = 'marineford';

function isLadderWins(wins: unknown): wins is number {
  return typeof wins === 'number' && Number.isInteger(wins) && wins >= 0 && wins < LADDER_FIGHTS;
}

export function arenaAt(wins: number): ArenaId {
  const id = isLadderWins(wins) ? ARENA_IDS[wins] : undefined;
  if (id === undefined) {
    throw new RangeError(
      `arenaAt: wins must be an integer in 0..${LADDER_FIGHTS - 1}, received ${String(wins)}`,
    );
  }
  return id;
}

export function isArena(value: unknown): value is ArenaId {
  return typeof value === 'string' && (ARENA_IDS as readonly string[]).indexOf(value) !== -1;
}

export function cycleArena(id: ArenaId, direction: 1 | -1): ArenaId {
  const index = ARENA_IDS.indexOf(id);
  const step: number = direction;
  if (index === -1 || (step !== 1 && step !== -1)) {
    throw new RangeError(
      `cycleArena: expected a known arena and a direction of 1 or -1, received ${String(id)} and ${String(step)}`,
    );
  }
  const next = ARENA_IDS[(index + step + ARENA_IDS.length) % ARENA_IDS.length];
  if (next === undefined) {
    throw new RangeError(`cycleArena: no arena after ${String(id)}`);
  }
  return next;
}

export function arenaFor(wins: number | undefined, choice: unknown): ArenaId {
  const provided: unknown = wins;
  if (provided === undefined || provided === null) {
    return isArena(choice) ? choice : LEGACY_ARENA;
  }
  return isLadderWins(provided) ? arenaAt(provided) : LEGACY_ARENA;
}
