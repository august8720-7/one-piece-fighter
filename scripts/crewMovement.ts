import type { CueCatalog } from '../src/audio/audioTypes';

// Existing CC BY shoe recordings and the common air swish, never a character voice.
const heavySteps = new Set(['blackbeard', 'whitebeard', 'bigmom', 'kaido', 'garp', 'sengoku', 'rocks', 'roger', 'beckman']);
const mediumSteps = new Set(['gaban', 'shiki', 'fujitora', 'ryokugyu']);

export function crewMovementCues(base: CueCatalog, roster: readonly string[]): CueCatalog {
  const added: CueCatalog = {};
  for (const actor of roster) {
    for (const event of ['footstep', 'movement']) {
      const key = `sfx.${actor}.${event}`;
      if (base[key]) continue;
      const heavy = event === 'footstep' && (heavySteps.has(actor) || mediumSteps.has(actor));
      const source = base[`sfx.${heavy ? 'akainu' : 'luffy'}.${event}`];
      const expected = event === 'movement' ? ['assets/audio/sfx/whoosh-1-0912.wav'] :
        [0, 1, 2].map(i => `assets/audio/sfx/${heavy ? 'akainu' : 'luffy'}-step-${i}-0914.wav`);
      if (source?.group !== 'sfx' || source.loop || source.files.length !== expected.length ||
        !source.files.every((file, i) => file === expected[i])) throw Error('Invalid movement sample: ' + key);
      const gain = event === 'movement' ? 0.22 : heavySteps.has(actor) ? 0.56 : mediumSteps.has(actor) ? 0.45 : 0.43;
      added[key] = { ...source, characterId: actor, gain };
    }
  }
  return added;
}
