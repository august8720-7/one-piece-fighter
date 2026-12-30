import type { CueCatalog } from './audioTypes';

/** Keep the familiar opening highlights. A new speaker only needs a reviewed voice bank. */
export function auditionOrder(
  actor: string, catalog: CueCatalog, captioned: (file: string) => boolean,
  highlights: readonly string[] = [],
): string[] {
  const prefix = `voice.${actor}.`;
  const ownedFile = `assets/audio/voice/${actor}/`;
  const moves = Object.keys(catalog).filter(key => key.startsWith(prefix))
    .map(key => key.slice(prefix.length)).filter(event => /^(sp_|ult_|g5_)/.test(event));
  // Several legacy skills share the exact select, intro or win clip. Reserve the
  // dialog for its original purpose, even when that move is earlier in the bank.
  const reserved = new Set(['select', 'intro', 'win'].flatMap(event => catalog[prefix + event]?.files ?? []));
  const first = highlights.length ? highlights : ['intro', ...moves.slice(0, 1), ...moves.filter(m => m.startsWith('ult_')), 'win'];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const event of new Set([...first, 'intro', ...moves, 'win'])) {
    const cue = catalog[prefix + event];
    if (!cue || cue.characterId !== actor || cue.group !== 'voice' || cue.loop || cue.fallback ||
      !cue.files.length || !cue.files.every(file => file.startsWith(ownedFile) && captioned(file)) ||
      cue.files.every(file => seen.has(file) || (moves.includes(event) && reserved.has(file)))) continue;
    result.push(event);
    for (const file of cue.files) seen.add(file);
  }
  return result;
}
