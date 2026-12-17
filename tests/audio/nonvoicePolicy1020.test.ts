import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import policy from '../../src/audio/nonvoicePolicy1020.json';
import samples from '../../src/audio/sampleManifest.json';
import semantic from '../../src/audio/semanticDialogue1017.json';
import { withNonvoicePolicy1020 } from '../../src/audio/nonvoicePolicy1020';
import { withRosterVoiceCandidates } from '../../src/audio/rosterVoiceCandidates1003';
import { semanticAudioCatalog } from '../../vite.config';
import type { CueCatalog } from '../../src/audio/audioTypes';

const python = process.env.OPF_PYTHON ?? 'python';
describe('23-person nonvoice stage1020', () => {
  it('retains every currently adopted six-character voice, SFX and public announcement', () => {
    const actual = { ...samples.cues, ...semantic.cues } as CueCatalog;
    expect(withNonvoicePolicy1020(actual)).toBe(actual);
    expect(policy.rosterCharacterIds).toHaveLength(23);
    expect(policy.retainedVoiceCharacterIds).toHaveLength(6);
    expect(new Set(policy.rosterCharacterIds).size).toBe(23);
  });
  it('filters all deferred owners even through disabled preview; SFX are preserved', () => {
    for (const owner of policy.rosterCharacterIds.filter(id => !policy.retainedVoiceCharacterIds.includes(id))) {
      const voice = { group: 'voice' as const, files: [`assets/audio/voice/${owner}/candidate.wav`], characterId: owner };
      const sfx = { group: 'sfx' as const, files: [`assets/audio/sfx/${owner}.wav`], characterId: owner };
      const fixture: CueCatalog = { [`voice.${owner}.intro`]: voice, [`sfx.${owner}.impact`]: sfx };
      for (const enabled of [true, false]) {
        const result = withRosterVoiceCandidates(fixture, enabled, [owner]);
        expect(result[`voice.${owner}.intro`]).toBeUndefined();
        expect(result[`sfx.${owner}.impact`]).toBe(sfx);
      }
      // A renamed/mis-grouped cue cannot sneak a deferred file into a shared bank.
      expect(withNonvoicePolicy1020({ renamed: { ...voice, group: 'sfx' as const } })).toEqual({});
    }
  });
  it('Vite and Python omit selected deferred semantic bytes before reading or encoding them', () => {
    const file = 'assets/audio/voice/zoro/candidate.wav', bytes = new Uint8Array([1, 2]);
    const overlay = { schemaVersion: 1, cues: { 'voice.zoro.intro': { group: 'voice', characterId: 'zoro', files: [file] } },
      lines: [{ file, transcriptVerified: true, translation: 'synthetic parser fixture, not adopted' }],
      fileChecks: { [file]: { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length } } };
    const base = { cues: { 'sfx.zoro.impact': { group: 'sfx', characterId: 'zoro', files: ['assets/audio/sfx/impact.wav'] } } };
    const result = semanticAudioCatalog(base, overlay, ['zoro'], () => { throw new Error('must not read deferred bytes'); });
    expect(result.checks).toEqual({}); expect(Object.keys(result.cues)).toEqual(['sfx.zoro.impact']);
    const script = ['import json,sys', `sys.path.insert(0,${JSON.stringify(resolve('scripts'))})`, 'import build_delivery_assets as d',
      'c,h=d.semantic_audio_catalog(json.loads(sys.argv[1]),json.loads(sys.argv[2]),["zoro"],"missing-public-fixture"); print(json.dumps({"cues":c,"checks":h}))'].join('\n');
    const parsed = JSON.parse(execFileSync(python, ['-c', script, JSON.stringify(base), JSON.stringify(overlay)], { encoding: 'utf8', windowsHide: true }));
    expect(parsed.cues).toEqual(result.cues); expect(parsed.checks).toEqual({});
  });
  it('Node packaging exit rejects deferred logical records even in a mixed physical bank', () => {
    const script = 'import {assertStageDelivery1020,stageAudioAllowed1020} from "./scripts/nonvoicePolicy1020.mjs"; const records=JSON.parse(process.argv[1]); assertStageDelivery1020(records); console.log(stageAudioAllowed1020("sfx.zoro.impact",{group:"sfx",characterId:"zoro",files:["assets/audio/sfx/a.wav"]}));';
    const run = (records: unknown) => execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(records)], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    expect(run({ 'assets/audio/voice/luffy/a.wav': { source: 'assets/audio/voice/luffy/a.wav', file: 'shared.bin' } }).trim()).toBe('true');
    expect(() => run({ 'assets/audio/voice/zoro/a.wav': { source: 'assets/audio/voice/zoro/a.wav', file: 'shared.bin' } })).toThrow('Deferred character voice');
  });
});
