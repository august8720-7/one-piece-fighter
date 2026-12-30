/** Offline checker. Uses the actual game gate without adding anyone to the menu. */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { rosterCandidates0929 } from '../src/characters/rosterCandidates0929';
import { luffyDef, akainuDef, labubuDef, twinkleDef } from '../src/characters';
import { releasedPcRosterIds } from '../src/characters/rosterAvailability1004';
import type { FighterDef } from '../src/core';
import type { AnimeCharacterAssets } from '../src/render/assets';
import { animeAtlasPages, DEFAULT_ANIMS, heldReactionForMove, validateAnimeRuntimeManifest,
  type AnimeRuntimeManifest } from '../src/render/animations';
import { evaluateAnimeEntry } from '../src/render/anime/entryGate';
import { validateFullCoverage } from '../src/render/anime/sampleMode';

const base = [luffyDef, akainuDef, labubuDef, twinkleDef];
export const rosterDefs = [...base, ...rosterCandidates0929.map(c => c.def)];
export const liveIds = [...base.map(def => def.id), ...releasedPcRosterIds()];
const profile = { art: 'anime', scope: 'full', quality: 'high' } as const;
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

type Atlas = { frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }> };
export interface Inspection {
  assets: AnimeCharacterAssets;
  failures: Record<string, string>;
  hashes: Record<string, string>;
}

export function inspectAtlas(runtime: AnimeRuntimeManifest, read: (name: string) => Buffer) {
  for (const page of animeAtlasPages(runtime)) {
    const data = JSON.parse(read(page.data).toString('utf8')) as Atlas;
    const png = read(page.image);
    // Local authoring masters are PNGs. Compressed web assets are checked separately at packaging.
    if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        png.toString('ascii', 12, 16) !== 'IHDR' || png.toString('ascii', png.length - 8, png.length - 4) !== 'IEND')
      throw new Error(`${page.image} 缺少 PNG 文件头`);
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    if (!width || !height || width > 4096 || height > 4096 ||
        (page.width !== undefined && page.width !== width) || (page.height !== undefined && page.height !== height))
      throw new Error(`${page.image} 图集尺寸不符`);
    if (!data.frames || !Object.keys(data.frames).length) throw new Error(`${page.data} 缺少动作帧`);
    for (const name of Object.keys(data.frames)) {
      if (!Object.hasOwn(runtime.attachments, name) || (runtime.framePages?.[name] ?? 'p0') !== page.id)
        throw new Error(`${page.data} 动作帧未声明或归属其他图页 ${name}`);
    }
    for (const [key, value] of Object.entries(runtime.attachments)) {
      if ((runtime.framePages?.[key] ?? 'p0') !== page.id) continue;
      const frame = data.frames?.[key]?.frame;
      if (!frame || ![frame.x, frame.y, frame.w, frame.h].every(Number.isInteger) ||
        frame.x < 0 || frame.y < 0 || frame.x + frame.w > width || frame.y + frame.h > height ||
        frame.w !== value.size.width || frame.h !== value.size.height)
        throw new Error(`${page.data} 贴图缺失或超出范围 ${key}`);
    }
  }
}

export function readRoster(root: string, defs: readonly FighterDef[] = rosterDefs): Inspection {
  const assets: AnimeCharacterAssets = {}, failures: Record<string, string> = {}, hashes: Record<string, string> = {};
  for (const def of defs) {
    const folder = 'public/assets/characters/' + def.id + '/anime/';
    const read = (name: string) => {
      if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) throw new Error('非法图集文件名');
      const data = readFileSync(resolve(root, folder + name));
      hashes[folder + name] = hash(data);
      return data;
    };
    if (!existsSync(resolve(root, folder + 'runtime.json'))) {
      failures[def.id] = '尚无运行动作表';
      continue;
    }
    try {
      const runtime = JSON.parse(read('runtime.json').toString('utf8')) as AnimeRuntimeManifest;
      const issues = validateAnimeRuntimeManifest(runtime, def.moves);
      if (runtime.characterId !== def.id || issues.length) throw new Error(issues.join(' / ') || '角色不匹配');
      inspectAtlas(runtime, read);
      assets[def.id] = { key: def.id, runtime };
    } catch (error) {
      failures[def.id] = error instanceof Error ? error.message : String(error);
    }
  }
  return { assets, failures, hashes };
}

export function auditRoster(defs: readonly FighterDef[], released: readonly string[], input: Inspection) {
  const ids = new Set(defs.map(d => d.id));
  const live = new Set(released);
  if (!defs.length || ids.size !== defs.length || !live.size || live.size !== released.length ||
      released.some(id => !ids.has(id))) throw new Error('名单为空、重复或含未知角色');
  const { assets, failures } = input;
  const pairs = defs.flatMap(left => defs.map(right => {
    const gate = evaluateAnimeEntry(profile, [left, right], assets, failures, 'versus');
    return { left: left.id, right: right.id, released: live.has(left.id) && live.has(right.id),
      kind: gate.kind, issues: gate.issues };
  }));
  const rows = defs.map(def => {
    const runtime = assets[def.id]?.runtime;
    const solo = runtime ? validateFullCoverage(def, runtime) : undefined;
    const skills = new Set(def.skillSlots ?? []);
    const invalid = !runtime && failures[def.id] !== '尚无运行动作表';
    // An unreadable file is not evidence that every pose needs to be remade.
    const missing = invalid ? [] : def.moves.filter(move => !runtime?.anims[move.id]);
    const triggers = defs.flatMap(attacker => attacker.moves.flatMap(move => {
      const reaction = heldReactionForMove(attacker.id, move);
      if (invalid || !reaction || runtime?.anims[reaction]) return [];
      return [{ reaction, attacker: attacker.id, move: move.id }];
    }));
    const againstLive = pairs.filter(p => (p.left === def.id && live.has(p.right)) ||
      (p.right === def.id && live.has(p.left)));
    return {
      id: def.id, name: def.name, released: live.has(def.id), soloBody: solo?.ok ?? false,
      failure: failures[def.id] ?? null,
      missingStates: invalid ? [] : Object.keys(DEFAULT_ANIMS).filter(k => k !== 'portrait' && !runtime?.anims[k]),
      missingNormals: missing.filter(m => !skills.has(m.id)).map(m => m.id),
      missingSkills: missing.filter(m => skills.has(m.id)).map(m => m.id),
      triggers, liveDirections: againstLive.length,
      blockedDirections: againstLive.filter(p => p.kind !== 'ready').length,
      blockedOpponents: [...new Set(againstLive.filter(p => p.kind !== 'ready')
        .map(p => p.left === def.id ? p.right : p.left))],
    };
  });
  return { rows, pairs, hashes: input.hashes };
}
