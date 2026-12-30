import type { FighterDef, MoveData } from '@core/index';
import type { AnimTable } from '@render/animations';
import type { AiProfile } from '../ai/types';
import { akainuAi } from './akainu/ai';
import { akainuAnims } from './akainu/animations';
import { akainuDef } from './akainu/def';
import { luffyAi } from './luffy/ai';
import { luffyAnims } from './luffy/animations';
import { luffyDef } from './luffy/def';
import { labubuAi } from './labubu/ai';
import { labubuAnims } from './labubu/animations';
import { labubuDef } from './labubu/def';
import { twinkleAi } from './twinkle/ai';
import { twinkleAnims } from './twinkle/animations';
import { twinkleDef } from './twinkle/def';
import { rosterCandidates0929 } from './rosterCandidates0929';
import { availablePcRosterIds } from './rosterAvailability1004';
import { CREW_EDITION, CREW_PLAYABLE } from './crewEdition';

export const characterAi: Record<string, AiProfile> = {
  luffy: luffyAi,
  akainu: akainuAi,
  ...(CREW_EDITION ? {} : { labubu: labubuAi, twinkle: twinkleAi }),
};

export interface CharacterEntry {
  def: FighterDef;
  anims: AnimTable;
}

export const characters: Record<string, FighterDef> = {
  luffy: luffyDef,
  akainu: akainuDef,
  ...(CREW_EDITION ? {} : { labubu: labubuDef, twinkle: twinkleDef }),
};

export const characterAnims: Record<string, AnimTable> = {
  luffy: luffyAnims,
  akainu: akainuAnims,
  ...(CREW_EDITION ? {} : { labubu: labubuAnims, twinkle: twinkleAnims }),
};

// Only explicit PC acceptance promotes a character into the normal roster.
// Requested DEV participants retain the same full resource/coverage checks.
const availableRoster = new Set(availablePcRosterIds());
for (const { def, anims, ai } of rosterCandidates0929) {
  if (!availableRoster.has(def.id)) continue;
  characters[def.id] = def;
  characterAnims[def.id] = anims;
  characterAi[def.id] = ai;
}

if (CREW_EDITION) {
  for (const id of Object.keys(characters)) if (!CREW_PLAYABLE.includes(id)) {
    delete characters[id]; delete characterAnims[id]; delete characterAi[id];
  }
  for (const id of CREW_PLAYABLE) if (!characters[id] || !characterAnims[id] || !characterAi[id]) {
    throw new Error('角色资料不完整 ' + id);
  }
}

/** 同时覆盖逻辑 sprite 和显式连续视觉序列，保证占位回退完整。 */
export function moveFrameCounts(def: FighterDef): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of def.moves) out[m.id] = Math.max(maxSprite(m) + 1, characterAnims[def.id]?.[m.id]?.frames ?? 0);
  return out;
}

function maxSprite(m: MoveData): number {
  return m.frames.reduce((n, f) => Math.max(n, f.sprite), 0);
}

export { luffyDef, akainuDef, labubuDef, twinkleDef };
