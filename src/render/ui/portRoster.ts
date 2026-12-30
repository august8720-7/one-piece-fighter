import { startRun } from './portRun';
import { CREW_COLUMNS, crewOpponentSlots } from './crewGrid';
import { CREW_EDITION, CREW_PLAYABLE } from '../../characters/crewEdition';

/** Guest-free local edition and the frozen seven-person edition each keep their own stable routes. */
export const PORT_ORDER = CREW_EDITION
  ? CREW_PLAYABLE
  : ['sanji', 'twinkle', 'labubu', 'aokiji', 'shanks', 'luffy', 'akainu'] as const;
export const FOUNDERS = ['luffy', 'sanji', 'akainu', 'aokiji', 'shanks', 'labubu', 'twinkle'] as const;
const CARD_COUNT = CREW_COLUMNS;

export function portPicks(approved: readonly string[], available: readonly string[]): readonly string[] {
  const active = new Set(available);
  if (CREW_EDITION) return CREW_PLAYABLE.filter(id => active.has(id));
  const extras = approved.filter(id => id.trim().length > 0 && active.has(id));
  return Object.freeze([...new Set([...FOUNDERS, ...extras])]);
}

export function ladderFor(hero: string, eligible: readonly string[]) {
  if (!eligible.includes(hero) || !PORT_ORDER.every(id => eligible.includes(id))) {
    throw new Error('港口连战选手尚未开放');
  }
  if (CREW_EDITION) {
    const index = CREW_PLAYABLE.indexOf(hero);
    if (index < 0) throw new Error('该角色未在本机版开放');
    const opponents = crewOpponentSlots(index, CREW_PLAYABLE.length).map(slot => CREW_PLAYABLE[slot]!);
    return startRun(hero, [hero, ...opponents]);
  }
  if (PORT_ORDER.some(id => id === hero)) return startRun(hero, PORT_ORDER);
  // Guest routes also start with Sanji and end with Akainu, without using a
  // partially released fighter as an opponent or ever lengthening a saved run.
  return startRun(hero, [hero, ...PORT_ORDER.slice(0, 5), PORT_ORDER[6]!]);
}

export function cardPage(selection: number, count: number) {
  const index = Math.floor(selection / CARD_COUNT);
  return { page: index + 1, pages: Math.ceil(count / CARD_COUNT), start: index * CARD_COUNT,
    end: Math.min(count, (index + 1) * CARD_COUNT) };
}
