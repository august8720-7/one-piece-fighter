import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanjiDef } from '../src/characters/sanji/def';
import { kizaruDef } from '../src/characters/kizaru/def';
import type { AnimeRuntimeManifest } from '../src/render/animations';
import { proceduralDeliveryIssues1021 } from '../scripts/proceduralFx1021';
import { assertProceduralFxChoice1021, assertProceduralFxSnapshot1021, loadProceduralFxReceipts1021,
  proceduralFxSummary1021, type ProceduralReceipt1021 } from '../scripts/proceduralFxBridge1021.mjs';
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const runtime = () => JSON.parse(readFileSync('public/assets/characters/sanji/anime/runtime.json', 'utf8')) as AnimeRuntimeManifest;
function receipt(): ProceduralReceipt1021 {
  // Offline routing fixture only; actual receipts must pass the live TS bridge.
  return { characterId: 'sanji', contractId: 'fixture-contract', kind: 'verified-procedural-character-fx1021', materialMode: 'procedural-no-private-atlas',
    receiptFile: 'fixture.json', receiptSha256: 'a'.repeat(64), runtime: { file: 'public/assets/characters/sanji/anime/runtime.json', sha256: 'b'.repeat(64) },
    authorManifest: { file: 'fixture-author.json', sha256: 'c'.repeat(64) }, commonDependencies: [
      { logical: 'assets/fx/common/atlas.png', file: 'public/assets/fx/common/atlas.png', sha256: 'd'.repeat(64) },
      { logical: 'assets/fx/common/atlas.json', file: 'public/assets/fx/common/atlas.json', sha256: 'e'.repeat(64) }],
    publicFiles: [], boundFiles: [], localAcceptance: { file: 'fixture-local.json', sha256: 'f'.repeat(64), evidence: [] } };
}
function python(code: string): unknown {
  return JSON.parse(execFileSync(process.env.OPF_PYTHON ?? 'python', ['-c', 'import sys,json;sys.path.insert(0,"scripts");import build_delivery_assets as d\n' + code],
    { encoding: 'utf8', windowsHide: true })) as unknown;
}
describe('explicit procedural delivery production contract1021', () => {
  it('uses current full9 body/point authority and rejects missing point, unknown role or common frame', () => {
    expect(proceduralDeliveryIssues1021(sanjiDef, runtime(), ['impact', 'rebound', 'smoke'])).toEqual([]);
    const missing = runtime(); delete missing.attachments['sanji/sp_hell_spin/1']!.sockets.attack_foot_tip;
    expect(proceduralDeliveryIssues1021(sanjiDef, missing, ['impact', 'rebound', 'smoke']).join(' ')).toContain('真实脚点');
    expect(proceduralDeliveryIssues1021(kizaruDef, runtime(), ['impact', 'rebound', 'smoke']).join(' ')).toContain('No explicit');
    expect(proceduralDeliveryIssues1021(sanjiDef, runtime(), ['impact', 'rebound']).join(' ')).toContain('smoke');
  });
  it('allows only one explicitly verified registered identity and rejects duplicates/unknown', () => {
    const fixture = receipt();
    expect(Object.keys(loadProceduralFxReceipts1021(['fixture.json'], '.', () => fixture))).toEqual(['sanji']);
    expect(() => loadProceduralFxReceipts1021(['a', 'b'], '.', () => fixture)).toThrow('duplicate');
    expect(() => loadProceduralFxReceipts1021(['a'], '.', () => ({ ...fixture, characterId: 'zoro' }))).toThrow('Unknown');
  });
  it('keeps legacy atlas requirements and binds procedural summary/body/common dependencies without fake atlas', () => {
    const fixture = receipt(), summary = proceduralFxSummary1021(fixture);
    const records: Record<string, { sourceSha256?: string }> = Object.fromEntries(fixture.commonDependencies.map(item => [item.logical, { sourceSha256: item.sha256 }]));
    records['assets/characters/sanji/anime/runtime.json'] = { sourceSha256: fixture.runtime.sha256 };
    expect(() => assertProceduralFxChoice1021('luffy', ['assets/fx/luffy.png', 'assets/fx/luffy.json'], undefined, undefined, {})).not.toThrow();
    expect(() => assertProceduralFxChoice1021('zoro', [], undefined, undefined, {})).toThrow('Incomplete');
    expect(() => assertProceduralFxChoice1021('sanji', [], summary, fixture, records)).not.toThrow();
    expect(() => assertProceduralFxChoice1021('sanji', [], summary, undefined, records)).toThrow('Missing explicit');
    expect(() => assertProceduralFxChoice1021('sanji', ['assets/fx/sanji/fake.png'], summary, fixture, records)).toThrow('fake private');
    expect(() => assertProceduralFxChoice1021('sanji', [], { ...summary, receiptSha256: 'wrong' }, fixture, records)).toThrow('summary mismatch');
    delete records['assets/fx/common/atlas.json'];
    expect(() => assertProceduralFxChoice1021('sanji', [], summary, fixture, records)).toThrow('common dependency');
  });
  it('checks the exact source snapshot before copying and rejects later input changes', () => {
    const folder = mkdtempSync(resolve(tmpdir(), 'opf-procedural-source-'));
    writeFileSync(resolve(folder, 'README.md'), 'Offline hash fixture; no production files, retained for diagnosis.');
    const fixture = receipt(), local = resolve(folder, 'local.json'), file = resolve(folder, 'receipt.json');
    writeFileSync(resolve(folder, 'input.txt'), 'before'); writeFileSync(local, 'local'); writeFileSync(file, 'receipt');
    fixture.receiptFile = file; fixture.receiptSha256 = sha('receipt'); fixture.boundFiles = [{ file: 'input.txt', sha256: sha('before') }];
    fixture.localAcceptance = { file: local, sha256: sha('local'), evidence: [] };
    expect(() => assertProceduralFxSnapshot1021(fixture, folder)).not.toThrow();
    writeFileSync(resolve(folder, 'input.txt'), 'changed'); expect(() => assertProceduralFxSnapshot1021(fixture, folder)).toThrow('snapshot changed');
  });
  it('keeps legacy content version unchanged, binds program code digest, and exposes only public-safe summary', () => {
    const result = python('records={"fixture":{"sha256":"a"}}\nold=d.delivery_definition1021(records)\nf={"characterId":"sanji","contractId":"fixture","receiptSha256":"a"*64,"materialMode":"procedural-no-private-atlas","receiptFile":"D:/PRIVATE/source.json"}\nnew=d.delivery_definition1021(records,[f])\nf["receiptSha256"]="b"*64\nchanged=d.delivery_definition1021(records,[f])\nprint(json.dumps({"oldStable":old["version"]==d.digest(d.encode_json(records)),"new":new,"different":changed["version"]!=new["version"]}))') as { oldStable: boolean; new: unknown; different: boolean };
    expect(result.oldStable).toBe(true); expect(result.different).toBe(true); expect(JSON.stringify(result.new)).not.toContain('PRIVATE');
  });
});
