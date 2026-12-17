import { readFileSync } from 'node:fs';

const policy = JSON.parse(readFileSync(new URL('../src/audio/nonvoicePolicy1020.json', import.meta.url), 'utf8'));
const retained = new Set(policy.retainedVoiceCharacterIds);
export function stageVoiceFileAllowed1020(file) {
  const owner = /^(?:\/)?assets\/audio\/voice\/([^/]+)\//.exec(file)?.[1];
  return !owner || retained.has(owner);
}
export function stageAudioAllowed1020(id, cue) {
  const owner = cue.group === 'voice' || id.startsWith('voice.')
    ? cue.characterId ?? (id.startsWith('voice.') ? id.split('.')[1] : undefined) : undefined;
  return (!owner || retained.has(owner)) && cue.files.every(stageVoiceFileAllowed1020);
}
export function assertStageDelivery1020(records) {
  for (const [logical, record] of Object.entries(records)) {
    if (!stageVoiceFileAllowed1020(logical) || !stageVoiceFileAllowed1020(record.source)) throw new Error(`Deferred character voice in delivery: ${logical}`);
  }
}
