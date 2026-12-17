import { totalFrames } from '../../src/core';
import { luffyDef } from '../../src/characters/luffy/def';
import { luffyGear5 } from '../../src/characters/luffy/gear5';
import { DEFAULT_ANIMS, HELD_REACTION_ANIMS, type AnimeRuntimeManifest } from '../../src/render/animations';

// Synthetic metadata only. No artwork, authoring records or runtime files are generated.
export function formRuntime(): AnimeRuntimeManifest {
  const moves = [...luffyDef.moves.filter(move => move.id !== 'sp_gear2' && !Object.hasOwn(luffyGear5.replacements, move.id)), ...luffyGear5.moves, luffyGear5.awakening];
  const anims: AnimeRuntimeManifest['anims'] = {};
  const names = [...Object.keys(DEFAULT_ANIMS).filter(id => id !== 'portrait'), ...HELD_REACTION_ANIMS, ...moves.map(move => move.id)];
  for (const id of names) {
    const move = moves.find(move => move.id === id);
    anims[id] = { frames: 1, fps: 60, loop: false, pixelArt: false, exposures: [{ frame: 0, ticks: move ? totalFrames(move) : 8 }],
      ...(move?.throwData ? { throwExposures: [{ frame: 0, ticks: move.throwData.duration }] } : {}) };
  }
  const attachments = Object.fromEntries(names.map(id => [`luffy/${id}/0`, { size: { width: 40, height: 80 }, root: { x: 20, y: 80 }, sockets: { grip: { x: 30, y: 70 } } }]));
  return { schemaVersion: 2, characterId: 'luffy', formId: 'gear5', style: 'anime', continuous: true, textureDensity: 2,
    atlas: { image: 'atlas.png', data: 'atlas.json' }, pages: [{ id: 'p0', image: 'atlas.png', data: 'atlas.json', width: 512, height: 512 }],
    anims, attachments, framePages: Object.fromEntries(Object.keys(attachments).map(name => [name, 'p0'])),
    formEvidence: { review: 'full-coverage-accepted', authorManifestSha256: 'a'.repeat(64), sourceHashes: { synthetic_test: 'b'.repeat(64) },
      frameSources: Object.fromEntries(Object.keys(attachments).map(name => [name, 'synthetic_test'])),
      atlasHashes: { 'atlas.png': 'c'.repeat(64), 'atlas.json': 'd'.repeat(64) } } };
}
