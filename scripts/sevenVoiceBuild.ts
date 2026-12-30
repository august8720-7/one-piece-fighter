import { createHash } from 'node:crypto';
import { addLocalCrew } from './crew1230_build';
import { CREW_VOICED } from '../src/characters/crewEdition';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { AudioCue, CueCatalog } from '../src/audio/audioTypes';
import type { DeliveryDefinition } from '../src/render/deliveryFormats';

const CAST = ['luffy', 'akainu', 'aokiji', 'shanks', 'sanji', 'labubu', 'twinkle'];
const REQUIRED = ['select', 'intro', 'attack', 'effort', 'move', 'idle', 'hurt', 'ko', 'win'];
type Catalog = Record<string, DeliveryDefinition>;
type Check = { sha256: string; bytes: number };
type Line = { file: string; transcriptVerified: boolean; original: string | null; translation: string };
type Payload = {
  schemaVersion: number; scope: string; characters: string[]; base: string;
  cues: CueCatalog; lines: Line[]; fileChecks: Record<string, Check>;
  records: Catalog; replace: string[];
};
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const equals = (a: Iterable<string>, b: Iterable<string>) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** Private build only. Never relax the six-voice public policy or ship a source directory. */
export function readSevenVoiceBuild(root: URL, name: string, cast?: string) {
  if (!/^pack\d{2,3}$/.test(name)) throw new Error('Invalid local pack folder');
  const project = fileURLToPath(root);
  const dir = resolve(project, '.local-releases/voice-1228', name);
  const bytes = readFileSync(resolve(dir, 'pack.json'));
  const pack: Payload = JSON.parse(bytes.toString());
  const proof = JSON.parse(readFileSync(resolve(dir, 'audit.json'), 'utf8'));
  const journal = readFileSync(resolve(dir, 'provenance.json'));
  const origins: Record<string, { master: string; character: string; seconds: number; origin: { kind: string } }> = JSON.parse(journal.toString());
  const baseBytes = readFileSync(resolve(project, 'src/render/deliveryManifest.json'));
  const base: { records: Catalog; version: string } = JSON.parse(baseBytes.toString());
  const json = (p: string) => JSON.parse(readFileSync(resolve(project, p), 'utf8'));
  if (proof.pack !== hash(bytes) || proof.sources !== hash(journal) || pack.base !== hash(baseBytes)
    || pack.scope !== 'local-only' || pack.schemaVersion !== 1 || !equals(pack.characters, CAST)) {
    throw new Error('Invalid or stale seven-character voice inventory');
  }
  const files = new Map<string, Buffer>();
  const changed = new Set(Object.entries(base.records).filter(([k]) => k.startsWith('assets/audio/voice/')).map(([, v]) => v.file));
  if (!equals(changed, pack.replace)) throw new Error('Unexpected replacement outside the original voice banks');
  const records: Catalog = {};
  const effects = new Set<string>();
  for (const [k, v] of Object.entries(base.records)) {
    if (!changed.has(v.file)) { records[k] = v; continue; }
    if (k.startsWith('assets/audio/voice/')) continue;
    if (!k.startsWith('assets/audio/sfx/') || !v.slice) throw new Error('Cannot replace unrelated asset ' + k);
    effects.add(k);
  }
  const members = new Map<string, Array<[number, number]>>();
  const lines = new Map(pack.lines.map(l => [l.file, l]));
  const spoken = new Set<string>();
  const select = new Set<string>();
  for (const [id, cue] of Object.entries(pack.cues)) {
    const match = /^voice\.([a-z0-9_]+)\.([a-z0-9_]+)$/.exec(id);
    if (!match || !CAST.includes(match[1]!) || cue.characterId !== match[1] || cue.group !== 'voice'
      || !cue.files?.length || cue.loop || cue.fallback || !Number.isFinite(cue.gain) || cue.gain! <= 0 || cue.gain! > 1.5) {
      throw new Error('Bad private voice cue ' + id);
    }
    for (const key of cue.files) {
      if (!key.startsWith('assets/audio/voice/' + match[1] + '/') || !/^assets\/audio\/voice\/[a-z0-9]+\/pc8-[a-z0-9-]+\.wav$/.test(key)) {
        throw new Error('Wrong character or source location ' + key);
      }
      const line = lines.get(key);
      if (!line || (line.transcriptVerified && (!line.original || !line.translation.trim()))
        || (!line.transcriptVerified && (line.translation || line.original || ['select', 'intro', 'win'].includes(match[2]!)))) {
        throw new Error('Missing or incompatible caption ' + key);
      }
      if (match[2] === 'select') select.add(key);
      spoken.add(key);
    }
  }
  for (const c of CAST) for (const key of REQUIRED) {
    if (!pack.cues['voice.' + c + '.' + key]) throw new Error('Missing cue ' + c + '.' + key);
  }
  if (!equals(spoken, lines.keys()) || lines.size !== pack.lines.length || !equals(spoken, Object.keys(origins))
    || !equals(spoken, Object.keys(pack.fileChecks)) || !equals([...spoken, ...effects], Object.keys(pack.records))) {
    throw new Error('Orphaned voice, subtitle or effect');
  }
  for (const [key, v] of Object.entries(pack.records)) {
    const slice = v.slice;
    if (records[key] || v.avif || v.source !== key || v.contentType !== 'audio/ogg' || !slice
      || !Number.isSafeInteger(slice.offset) || !Number.isSafeInteger(slice.length) || slice.offset < 0 || slice.length < 20
      || (slice.offset + slice.length) > v.bytes || !/^assets\/delivery\/audio-(?:menu|character-[a-z0-9]+)-[a-f0-9]{20}\.bin$/.test(v.file)) {
      throw new Error('Bad voice bank record ' + key);
    }
    const content = files.get(v.file) ?? readFileSync(resolve(dir, 'voice', v.file.split('/').pop()!));
    if (v.sha256 !== hash(content) || v.bytes !== content.length || !v.file.endsWith(v.sha256.slice(0, 20) + '.bin')) {
      throw new Error('Changed voice bank ' + v.file);
    }
    files.set(v.file, content);
    const ranges = members.get(v.file) ?? [];
    ranges.push([slice.offset, slice.length]); members.set(v.file, ranges);
    const encoded = content.subarray(slice.offset, slice.offset + slice.length);
    if (encoded.toString('ascii', 0, 4) !== 'OggS' || !encoded.subarray(0, 100).includes('OpusHead')) throw new Error('Bad Opus member');
    if (effects.has(key)) {
      const prior = base.records[key]!;
      const from = readFileSync(resolve(project, 'public', prior.file));
      if (prior.sourceSha256 !== v.sourceSha256 || hash(from) !== prior.sha256
        || !from.subarray(prior.slice!.offset, prior.slice!.offset + prior.slice!.length).equals(encoded)) {
        throw new Error('Shared sound effect changed ' + key);
      }
    } else {
      const input = origins[key]!, expected = pack.fileChecks[key]!;
      const owner = key.split('/')[3]!;
      const bank = select.has(key) ? 'menu' : 'character-' + owner;
      if (input.character !== owner || !input.master.startsWith(owner + '-') || !/^[a-z0-9-]+\.wav$/.test(input.master)
        || !['archive', 'design', 'OmniVoice'].includes(input.origin.kind) || !v.file.startsWith('assets/delivery/audio-' + bank + '-')) {
        throw new Error('Invalid voice provenance ' + key);
      }
      const raw = readFileSync(resolve(dir, 'raw', input.master));
      if (v.sourceSha256 !== expected.sha256 || expected.bytes !== raw.length || hash(raw) !== expected.sha256
        || !encoded.equals(readFileSync(resolve(dir, 'encoded', input.master.replace(/\.wav$/, '.ogg'))))) {
        throw new Error('Voice byte identity mismatch ' + key);
      }
    }
    records[key] = v;
  }
  for (const [file, ranges] of members) {
    let pos = 0;
    for (const [start, length] of ranges.sort((a, b) => a[0] - b[0])) {
      if (pos !== start) throw new Error('Bank gap or overlap ' + file);
      pos += length;
    }
    if (pos !== files.get(file)!.length) throw new Error('Unexpected bank tail ' + file);
  }
  const delivery = { ...base, records, version: hash(base.version + proof.pack) };
  const samples = json('src/audio/sampleManifest.json') as { version: number; cues: CueCatalog };
  const general = Object.fromEntries(Object.entries(samples.cues).filter(([k]) => !k.startsWith('voice.')));
  const speech: Record<string, AudioCue> = {};
  for (const [key, cue] of Object.entries(pack.cues)) {
    if (cue.files.every(file => lines.get(file)!.transcriptVerified)) speech[key] = cue;
    else general[key] = cue;
  }
  const extra = cast ? addLocalCrew(project, cast, records, files, general, speech, pack) : undefined;
  if (extra) delivery.version = hash(delivery.version + extra.digest);
  const policy = json('src/audio/nonvoicePolicy1020.json');
  const sampleJson = JSON.stringify({ ...samples, cues: general });
  const semanticJson = JSON.stringify({ schemaVersion: 1, cues: speech, lines: pack.lines, fileChecks: pack.fileChecks });
  const existing = json('src/audio/voiceLines0922.json') as { lines: Line[] };
  const replacements = new Map([
    ['src/render/deliveryManifest.json', JSON.stringify(delivery)],
    ['src/audio/sampleManifest.json', sampleJson],
    ['src/audio/voiceLines0922.json', JSON.stringify({ lines: existing.lines.filter(l => !l.file.startsWith('assets/audio/voice/')) })],
    ['src/audio/semanticDialogue1017.json', semanticJson],
    ['src/audio/nonvoicePolicy1020.json', JSON.stringify({ ...policy, retainedVoiceCharacterIds: extra ? CREW_VOICED : CAST, stage: extra ? 'crew-local' : 'seven-voices-local', note: 'Local only' })],
    ...(extra ? [['src/render/anime/uiArtManifest.json', JSON.stringify(extra.ui)]] : []),
  ].map(([file, data]) => [resolve(project, file!).split(sep).join('/'), data!] as const));
  const loaded = new Set<string>();
  const plugin: Plugin = {
    name: 'local-seven-voice-data', enforce: 'pre',
    load(id) {
      const replacement = replacements.get(id);
      if (replacement !== undefined) { loaded.add(id); return replacement; }
    },
    generateBundle() {
      if (loaded.size !== replacements.size) throw new Error('Local voice data missing from the game');
    },
  };
  return { plugin, delivery, files, ui: extra?.ui, packSha: extra ? hash(proof.pack + extra.digest) : proof.pack as string,
    audio: { cues: { ...general, ...speech }, checks: pack.fileChecks, sha256: hash(semanticJson), baseSha256: hash(sampleJson) } };
}
