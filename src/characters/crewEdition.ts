import lineup from './crewLineup.json';

/** This list is shared by the game, packaging, and the local checks. It contains only admitted entries. */
export const CREW_EDITION = import.meta.env?.MODE === 'grand-line';
export const CREW_PLAYABLE = Object.freeze([...lineup.order]);
export const CREW_ADDITIONS = Object.freeze(CREW_PLAYABLE.filter(id => !lineup.inherited.includes(id)));
const pendingVoices = new Set<string>(lineup.unvoiced);
export const CREW_VOICED = Object.freeze(CREW_PLAYABLE.filter(id => !pendingVoices.has(id)));
export const waitingForVoice = (id: string) => CREW_EDITION && pendingVoices.has(id);
export const isExpansionFighter = (id: string): boolean => CREW_EDITION && CREW_ADDITIONS.some(c => c===id);
export const hasLocalDialogue = () => CREW_EDITION || import.meta.env?.MODE === 'local-voices';

// Keep existing move IDs for replays, atlas clocks, sound assets and frame data.
const namedMoves:Readonly<Record<string,string>> = {
  sp_ice_mirror:'冰冻时刻', sp_ice_blade:'冰军刀', sp_ice_pheasant:'暴雉嘴', ult_ice_age:'冰河时代',
};
export function moveTitle(move:{id:string;name:string}):string {
  return CREW_EDITION ? namedMoves[move.id] ?? move.name : move.name;
}
