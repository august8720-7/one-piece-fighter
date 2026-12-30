import type { FighterDef, MoveData } from './types';

/** Definitions are immutable during play. Neither the fighter nor the per-match timers are cached. */
interface MoveTable {
  readonly locked: ReadonlyMap<string, MoveData>;
  readonly form: readonly MoveData[];
  readonly baseSlots: readonly (MoveData | null)[];
  readonly formSlots: readonly (MoveData | null)[];
}

const tables = new WeakMap<FighterDef, MoveTable>();

export function moveTable(def: FighterDef): MoveTable {
  const saved = tables.get(def);
  if (saved) return saved;
  const gear = def.gear5;
  const locked = new Map<string, MoveData>();
  for (const move of [...def.moves, ...(gear ? [...gear.moves, gear.awakening] : [])]) {
    if (!locked.has(move.id)) locked.set(move.id, move);
  }
  const form = gear ? def.moves.map(move => gear.moves.find(m => m.id === gear.replacements[move.id]) ?? move) : def.moves;
  const slots = (moves: readonly MoveData[], replacements?: Readonly<Record<string, string>>) =>
    (def.skillSlots ?? []).map(id => moves.find(move => move.id === (replacements?.[id] ?? id) && move.input.motion) ?? null);
  const baseSlots = slots(def.moves);
  const table = { locked, form, baseSlots, formSlots: gear ? slots(form, gear.replacements) : baseSlots };
  tables.set(def, table);
  return table;
}
