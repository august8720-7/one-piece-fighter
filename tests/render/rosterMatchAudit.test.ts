import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { auditRoster, inspectAtlas, liveIds, readRoster, rosterDefs } from '../../scripts/rosterMatchAudit';
import { labubuDef, luffyDef, twinkleDef } from '../../src/characters';
import { HELD_LEG_FLIP, frameName } from '../../src/render/animations';

const open = rosterDefs.filter(def => liveIds.includes(def.id));
const files = readRoster(process.cwd(), open);

it('checks every ordered pair of released fighters including mirrors with the actual entry gate', () => {
  expect(files.failures).toEqual({});
  expect(rosterDefs).toHaveLength(23);
  const report = auditRoster(open, liveIds, files);
  expect(report.pairs).toHaveLength(liveIds.length ** 2);
  expect(report.pairs.filter(p => !p.released || p.kind !== 'ready')).toEqual([]);
  expect(report.rows.every(row => row.liveDirections === 2 * liveIds.length - 1)).toBe(true);
});

it('finds a missing victim pose even when solo coverage passes and the victim is not selectable', () => {
  const input = structuredClone(files);
  const actor = input.assets.luffy!.runtime;
  const frame = frameName('luffy', HELD_LEG_FLIP, 0);
  delete actor.anims[HELD_LEG_FLIP];
  delete actor.attachments[frame];
  delete actor.framePages![frame];
  const report = auditRoster([luffyDef, labubuDef, twinkleDef], ['labubu', 'twinkle'], input);
  const row = report.rows.find(r => r.id === 'luffy')!;
  expect(row.soloBody).toBe(true);
  expect(row.triggers).toEqual([{ reaction: HELD_LEG_FLIP, attacker: 'labubu', move: 'sp_leg_flip' }]);
  expect(row.blockedOpponents).toEqual(['labubu']);
  expect(row.blockedDirections).toBe(2);
  expect(report.pairs.filter(p => p.kind !== 'ready').map(p => [p.left, p.right])).toEqual([
    ['luffy', 'labubu'], ['labubu', 'luffy'],
  ]);
});

it('distinguishes a damaged grip from a missing animation', () => {
  const input = structuredClone(files);
  const runtime = input.assets.luffy!.runtime;
  const geometry = runtime.attachments[frameName('luffy', HELD_LEG_FLIP, 0)]!;
  delete geometry.sockets.grip;
  const report = auditRoster([luffyDef, labubuDef], ['labubu'], input);
  expect(report.rows[0]!.triggers).toEqual([]);
  expect(report.rows[0]!.soloBody).toBe(false);
  expect(report.pairs.find(p => p.left === 'luffy' && p.right === 'labubu')!.issues.join(' ')).toContain('grip');
});

it('blocks page shadowing, missing frames and truncated PNGs before pairing', () => {
  const runtime = files.assets.luffy!.runtime;
  const read = (name: string) => readFileSync(resolve('public/assets/characters/luffy/anime', name));
  for (const mode of ['shadow', 'missing', 'truncated']) {
    expect(() => inspectAtlas(runtime, name => {
      const raw = read(name);
      if (mode === 'truncated' && name === 'atlas.png') return raw.subarray(0, 128);
      if (name !== 'atlas.json') return raw;
      const atlas = JSON.parse(raw.toString('utf8'));
      const first = Object.keys(atlas.frames)[0]!;
      if (mode === 'shadow') atlas.frames['luffy/wrong/0'] = atlas.frames[first];
      if (mode === 'missing') delete atlas.frames[first];
      return Buffer.from(JSON.stringify(atlas));
    })).toThrow(/图集|图页|贴图|PNG/);
  }
});

it('does not report hundreds of new drawings when only an existing atlas needs repair', () => {
  const report = auditRoster([luffyDef], ['luffy'], { assets: {}, failures: { luffy: 'invalid PNG' }, hashes: {} });
  expect(report.pairs[0]!.kind).toBe('load-error');
  expect(report.rows[0]!.missingSkills).toEqual([]);
  expect(report.rows[0]!.failure).toBe('invalid PNG');
  expect(() => auditRoster([luffyDef], ['labubu'], files)).toThrow();
});
