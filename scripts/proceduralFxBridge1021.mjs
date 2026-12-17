/** Python encoder and Pages packager both call this same live TS receipt verifier. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function verifyProceduralFxReceipt1021(file, root = ROOT) {
  const absolute = path.resolve(file), bytes = readFileSync(absolute);
  const stdout = execFileSync(process.execPath, [path.join(root, 'node_modules/vite-node/vite-node.mjs'),
    path.join(root, 'scripts/proceduralFx1021.ts'), 'verify', '--receipt', absolute],
    { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  const marker = stdout.split(/\r?\n/).find(line => line.startsWith('PROCEDURAL_FX1021='));
  if (!marker) throw new Error('Live TS procedural validation returned no receipt');
  const verified = JSON.parse(marker.slice('PROCEDURAL_FX1021='.length));
  if (hash(readFileSync(absolute)) !== hash(bytes)) throw new Error('Procedural receipt changed during verification');
  return { ...verified, receiptFile: absolute, receiptSha256: hash(bytes) };
}
export function proceduralFxSummary1021(receipt) {
  return { characterId: receipt.characterId, contractId: receipt.contractId, receiptSha256: receipt.receiptSha256, materialMode: receipt.materialMode };
}
export function loadProceduralFxReceipts1021(paths, root = ROOT, verify = verifyProceduralFxReceipt1021) {
  const entries = {};
  for (const file of paths) {
    const receipt = verify(file, root);
    if (receipt.characterId !== 'sanji' || receipt.kind !== 'verified-procedural-character-fx1021'
      || receipt.materialMode !== 'procedural-no-private-atlas' || entries[receipt.characterId]) throw new Error('Unknown or duplicate explicit procedural FX receipt');
    entries[receipt.characterId] = receipt;
  }
  return entries;
}
export function assertProceduralFxChoice1021(id, fxUrls, summary, receipt, records, rawRoot) {
  if (!receipt) {
    if (summary) throw new Error(`Missing explicit live-verified procedural FX receipt: ${id}`);
    if (!fxUrls.some(url => url.endsWith('.json')) || !fxUrls.some(url => /\.(png|webp)$/.test(url))) throw new Error(`Incomplete declared FX bundle: ${id}`);
    return;
  }
  const expected = proceduralFxSummary1021(receipt);
  if (id !== receipt.characterId || !summary || Object.keys(summary).length !== Object.keys(expected).length
    || Object.entries(expected).some(([key, value]) => summary[key] !== value)) throw new Error(`Procedural FX delivery summary mismatch: ${id}`);
  if (fxUrls.length) throw new Error(`Procedural character must not add a fake private FX atlas: ${id}`);
  for (const dependency of receipt.commonDependencies) {
    if (records[dependency.logical]?.sourceSha256 !== dependency.sha256) throw new Error(`Stale procedural common dependency: ${dependency.logical}`);
  }
  const runtime = `assets/characters/${id}/anime/runtime.json`;
  if (records[runtime]?.sourceSha256 !== receipt.runtime.sha256) throw new Error(`Procedural body runtime differs from encoded input: ${id}`);
  if (rawRoot) for (const file of receipt.publicFiles) {
    const relative = file.file.slice('public/'.length);
    if (hash(readFileSync(path.join(rawRoot, relative))) !== file.sha256) throw new Error(`Raw procedural bundle changed: ${relative}`);
  }
}
export function assertProceduralFxSnapshot1021(receipt, root = ROOT) {
  if (hash(readFileSync(receipt.receiptFile)) !== receipt.receiptSha256) throw new Error('Procedural receipt changed after verification');
  for (const item of receipt.boundFiles) {
    const file = path.resolve(root, item.file);
    if (!file.startsWith(root + path.sep) || hash(readFileSync(file)) !== item.sha256) throw new Error(`Procedural source snapshot changed: ${item.file}`);
  }
  for (const item of [receipt.localAcceptance, ...receipt.localAcceptance.evidence])
    if (hash(readFileSync(item.file)) !== item.sha256) throw new Error(`Procedural acceptance changed: ${path.basename(item.file)}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[3]) throw new Error('Explicit receipt path required');
    if (process.argv[2] === 'verify') console.log(JSON.stringify(verifyProceduralFxReceipt1021(process.argv[3])));
    else if (process.argv[2] === 'snapshot') {
      const bytes = readFileSync(process.argv[3]);
      if (hash(bytes) !== process.argv[4]) throw new Error('Procedural receipt SHA mismatch');
      assertProceduralFxSnapshot1021({ ...JSON.parse(bytes), receiptFile: path.resolve(process.argv[3]), receiptSha256: process.argv[4] });
      console.log(JSON.stringify({ verified: true }));
    } else throw new Error('Expected verify or snapshot command');
  } catch (error) { console.error(error?.stderr?.toString()?.trim() || error.message); process.exitCode = 1; }
}
