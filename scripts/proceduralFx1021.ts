/** One live TS authority for the explicitly registered procedural production FX contract. */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { FighterDef } from '../src/core';
import { sanjiDef } from '../src/characters/sanji/def';
import { validateAnimeRuntimeManifest, type AnimeRuntimeManifest } from '../src/render/animations';
import { validateFullCoverage } from '../src/render/anime/sampleMode';
import { SANJI_FULL_FX_CONTRACT1021, sanjiFullFxIssues1021 } from '../src/render/fx/sanjiFullFx1021';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROCEDURAL_DELIVERY_CONTRACT1021 = 'sanji-physical-orange-blue-haki-nine1021';
export function proceduralDeliveryIssues1021(def: FighterDef, runtime: AnimeRuntimeManifest, commonFrames: readonly string[]): string[] {
  if (def.id !== 'sanji') return ['No explicit procedural production contract for this character'];
  const coverage = validateFullCoverage(def, runtime);
  return [...validateAnimeRuntimeManifest(runtime, def.moves), ...sanjiFullFxIssues1021(def, runtime),
    ...coverage.errors, ...coverage.missingStates.map(id => `Missing state ${id}`), ...coverage.missingMoves.map(id => `Missing body ${id}`),
    ...['impact', 'rebound', 'smoke'].filter(id => !commonFrames.includes(id)).map(id => `Missing common FX ${id}`)];
}
interface FileReceipt { file: string; sha256: string }
interface ReceiptInputs { characterId: string; authorManifest: string; acceptance: string; sourceCatalog: string; uiSourceKey: string }
const digest = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
function sourcePath(relative: string): string {
  if (typeof relative !== 'string' || !relative || relative.includes('\\') || path.isAbsolute(relative) || relative.split('/').includes('..')) throw new Error(`Unsafe source path ${relative}`);
  return path.resolve(ROOT, relative);
}
function record(relative: string): FileReceipt { return { file: relative, sha256: digest(readFileSync(sourcePath(relative))) }; }
function evidencePath(file: string): string {
  const absolute = path.resolve(file);
  const historical = path.resolve('D:/one-piece-fighter-crossover-0922');
  const current = path.resolve(ROOT, '../one-piece-fighter-crossover-0922');
  const relocated = absolute.startsWith(historical + path.sep)
    ? path.resolve(current, path.relative(historical, absolute)) : absolute;
  if (!relocated.startsWith(current + path.sep) || realpathSync.native(relocated) !== relocated)
    throw new Error('Acceptance evidence outside declared local D release root');
  return relocated;
}
export function buildProceduralReceipt1021(inputs: ReceiptInputs) {
  if (inputs.characterId !== 'sanji') throw new Error('Only explicitly registered Sanji procedural FX may use this channel');
  const author = JSON.parse(readFileSync(sourcePath(inputs.authorManifest), 'utf8')) as { characters?: Record<string, { sources?: Record<string, { file: string; sha256: string; prompt?: FileReceipt; sourceEvidence?: FileReceipt }> }> };
  const authorConfig = author.characters?.sanji;
  if (!authorConfig?.sources) throw new Error('Missing explicit Sanji author sources');
  const runtimeFile = 'public/assets/characters/sanji/anime/runtime.json';
  const runtime = JSON.parse(readFileSync(sourcePath(runtimeFile), 'utf8')) as AnimeRuntimeManifest;
  const commonData = 'public/assets/fx/common/atlas.json';
  const common = JSON.parse(readFileSync(sourcePath(commonData), 'utf8')) as { frames: Record<string, unknown> };
  const issues = proceduralDeliveryIssues1021(sanjiDef, runtime, Object.keys(common.frames));
  if (issues.length) throw new Error(issues.join('; '));
  const acceptanceFile = evidencePath(inputs.acceptance), acceptanceRaw = readFileSync(acceptanceFile);
  const accepted = JSON.parse(acceptanceRaw.toString()) as { status?: string; runtimeSha256?: string; authorSha256?: string;
    artifacts?: FileReceipt[]; previousPassedReceipt?: FileReceipt; engineeringReadyReceipt?: FileReceipt };
  if (accepted.status !== 'sanji-local-nonvoice-complete-await-unified-production-release'
    || accepted.runtimeSha256 !== record(runtimeFile).sha256 || accepted.authorSha256 !== record(inputs.authorManifest).sha256)
    throw new Error('Local nonvoice completion receipt does not bind this exact runtime/author');
  if (!accepted.artifacts?.length || !accepted.previousPassedReceipt || !accepted.engineeringReadyReceipt) throw new Error('Missing concrete local completion evidence closure');
  const evidence = [...accepted.artifacts, accepted.previousPassedReceipt, accepted.engineeringReadyReceipt].map(item => {
    const file = evidencePath(item.file), sha256 = digest(readFileSync(file));
    if (sha256 !== item.sha256) throw new Error(`Changed local acceptance artifact ${path.basename(file)}`);
    return { file, sha256 };
  });
  const catalog = JSON.parse(readFileSync(sourcePath(inputs.sourceCatalog), 'utf8')) as { sources?: Record<string, { file: string; sha256: string; prompt?: FileReceipt; sourceEvidence?: FileReceipt }> };
  const uiSource = catalog.sources?.[inputs.uiSourceKey];
  if (!uiSource) throw new Error('Explicit UI source key missing from selected catalog');
  const bound = new Set([inputs.authorManifest, inputs.sourceCatalog, runtimeFile, 'public/assets/characters/sanji/anime/build-report.json',
    'src/characters/sanji/def.ts', 'src/characters/sanji/moves.ts', 'src/render/animations.ts', 'src/render/fx/sanjiFullFx1021.ts',
    'src/render/fx/sanjiFootFireFx1019.ts', 'src/render/fx/sanjiHakiFx1019.ts', 'src/render/fx/gear5MaterialFx1017.ts',
    'src/render/fx/SkillEffects.ts', 'src/render/resourcePlan.ts', 'src/render/anime/entryGate.ts',
    'scripts/proceduralFx1021.ts', 'scripts/proceduralFxBridge1021.mjs', 'scripts/build_delivery_assets.py', 'scripts/packagePages.mjs',
    'scripts/portAssets.mjs', 'package-lock.json']);
  for (const source of [...Object.values(authorConfig.sources), uiSource]) {
    if (record(source.file).sha256 !== source.sha256) throw new Error(`Changed original source ${source.file}`);
    bound.add(source.file);
    for (const item of [source.prompt, source.sourceEvidence]) if (item) {
      if (record(item.file).sha256 !== item.sha256) throw new Error(`Changed original source evidence ${item.file}`);
      bound.add(item.file);
    }
  }
  const publicFiles = [runtimeFile, ...runtime.pages!.flatMap(page => ['image', 'data'].map(field => `public/assets/characters/sanji/anime/${page[field as 'image' | 'data']}`)),
    'public/assets/fx/common/atlas.png', commonData];
  publicFiles.forEach(file => bound.add(file));
  return { schemaVersion: 1, kind: 'verified-procedural-character-fx1021', inputs, characterId: 'sanji',
    contractId: PROCEDURAL_DELIVERY_CONTRACT1021, materialMode: 'procedural-no-private-atlas',
    skillContract: SANJI_FULL_FX_CONTRACT1021, moveDataSha256: digest(JSON.stringify(sanjiDef)),
    runtime: record(runtimeFile), authorManifest: record(inputs.authorManifest), sourceCatalog: record(inputs.sourceCatalog),
    uiSources: { [inputs.uiSourceKey]: uiSource },
    localAcceptance: { file: acceptanceFile, sha256: digest(acceptanceRaw), evidence },
    commonDependencies: ['public/assets/fx/common/atlas.png', commonData].map(file => ({ logical: file.slice(7), ...record(file) })),
    publicFiles: publicFiles.map(record), boundFiles: [...bound].sort().map(record),
    checks: { schema: 'passed', fullBodyCoverage: 'passed', nineSkillsAndActualActivePoints: 'passed', commonFrames: ['impact', 'rebound', 'smoke'] },
    scope: 'Exact local engineering/evidence closure only. Formal UI, production selected-byte validation and release remain separate.' };
}
function argument(flag: string): string { const at = process.argv.indexOf(flag); const value = at < 0 ? undefined : process.argv[at + 1]; if (!value || value.startsWith('--')) throw new Error(`Missing ${flag}`); return value; }
const mode = process.argv[2];
if (mode === 'create' || mode === 'verify') {
  try {
    if (mode === 'create') {
      const payload = buildProceduralReceipt1021({ characterId: argument('--character'), authorManifest: argument('--author'), acceptance: argument('--acceptance'), sourceCatalog: argument('--catalog'), uiSourceKey: argument('--ui-source-key') });
      writeFileSync(argument('--output'), JSON.stringify(payload, null, 2) + '\n', { flag: 'wx' });
      console.log(JSON.stringify({ created: true, output: argument('--output'), characterId: payload.characterId, contractId: payload.contractId }));
    } else {
      const actual = JSON.parse(readFileSync(argument('--receipt'), 'utf8')) as ReturnType<typeof buildProceduralReceipt1021>;
      const expected = buildProceduralReceipt1021(actual.inputs);
      if (!isDeepStrictEqual(actual, expected)) throw new Error('Procedural FX receipt is stale or its validation/body/source closure changed');
      console.log('PROCEDURAL_FX1021=' + JSON.stringify(expected));
    }
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
