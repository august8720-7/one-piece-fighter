import policy from './nonvoicePolicy1020.json';
import type { AudioPreloadReport } from './audioTypes';

const retained = new Set(policy.retainedVoiceCharacterIds);
interface StageCue { group?: string; characterId?: string; files: readonly string[] }

/** Shared JSON defines the stage; this adapter never grants character availability. */
export function stageAudioAllowed1020(id: string, cue: StageCue): boolean {
  const voiceOwner = cue.group === 'voice' || id.startsWith('voice.')
    ? cue.characterId ?? (id.startsWith('voice.') ? id.split('.')[1] : undefined) : undefined;
  if (voiceOwner && !retained.has(voiceOwner)) return false;
  return cue.files.every(file => stageVoiceFileAllowed1020(file));
}

export function stageVoiceFileAllowed1020(file: string): boolean {
  const owner = /^(?:\/)?assets\/audio\/voice\/([^/]+)\//.exec(file)?.[1];
  return !owner || retained.has(owner);
}

export function withNonvoicePolicy1020<T extends StageCue>(catalog: Record<string, T>): Record<string, T> {
  const entries = Object.entries(catalog);
  const allowed = entries.filter(([id, cue]) => stageAudioAllowed1020(id, cue));
  return entries.length === allowed.length ? catalog : Object.fromEntries(allowed);
}

/** Only the audio branch is optional. Art/presentation failures retain their hard gate. */
export async function preloadOptionalAudio1020(load: () => Promise<AudioPreloadReport>): Promise<AudioPreloadReport & { error?: string }> {
  try { return await load(); }
  catch (error) { return { fetched: 0, decoded: 0, failed: [], error: error instanceof Error ? error.message : String(error) }; }
}
