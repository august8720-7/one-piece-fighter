import type { AttachmentPoint } from '../animations';

/** Material only; socket coordinates must come from the currently drawn real shoe. */
export const SANJI_FOOT_FIRE_PRESENTATION = {
  characterId: 'sanji', moveId: 'ult_ifrit_finale',
  tipSocket: 'attack_foot_tip', ankleSocket: 'attack_ankle',
  palette: { outer: 0x257dff, flame: 0x73dcff, alternateFlame: 0x53fff0, core: 0xf1fcff },
} as const;

export const SANJI_DIABLE_FIRE_PRESENTATION = {
  ...SANJI_FOOT_FIRE_PRESENTATION,
  moveId: 'sp_diable_combo',
  palette: { outer: 0xff5c20, flame: 0xff7e24, alternateFlame: 0xffcc53, core: 0xffef9b },
} as const;

export const SANJI_HELL_SPIN_FIRE_PRESENTATION = {
  ...SANJI_DIABLE_FIRE_PRESENTATION,
  moveId: 'sp_hell_spin',
} as const;

export function sanjiFootFirePresentation(characterId: string, moveId: string | null) {
  if (characterId !== 'sanji') return null;
  if (moveId === SANJI_FOOT_FIRE_PRESENTATION.moveId) return SANJI_FOOT_FIRE_PRESENTATION;
  if (moveId === SANJI_DIABLE_FIRE_PRESENTATION.moveId) return SANJI_DIABLE_FIRE_PRESENTATION;
  if (moveId === SANJI_HELL_SPIN_FIRE_PRESENTATION.moveId) return SANJI_HELL_SPIN_FIRE_PRESENTATION;
  return null;
}

interface LayerFraming { x: number; y: number; scaleX: number; scaleY: number }
export interface SanjiFootFirePose { tip: AttachmentPoint; ankle: AttachmentPoint }

/** Undo only camera-container framing. FighterView has already mirrored each socket. */
export function sanjiFootFirePose(characterId: string, state: string, moveId: string | null,
  active: boolean, tip: AttachmentPoint | null | undefined, ankle: AttachmentPoint | null | undefined,
  framing?: LayerFraming): SanjiFootFirePose | null {
  if (!sanjiFootFirePresentation(characterId, moveId) || state !== 'attack'
    || !active || !tip || !ankle) return null;
  if (![tip.x, tip.y, ankle.x, ankle.y].every(Number.isFinite)) return null;
  if (framing && (![framing.x, framing.y, framing.scaleX, framing.scaleY].every(Number.isFinite)
    || framing.scaleX === 0 || framing.scaleY === 0)) return null;
  const local = (point: AttachmentPoint): AttachmentPoint => framing
    ? { x: (point.x - framing.x) / framing.scaleX, y: (point.y - framing.y) / framing.scaleY }
    : { ...point };
  const pose = { tip: local(tip), ankle: local(ankle) };
  const distance = Math.hypot(pose.tip.x - pose.ankle.x, pose.tip.y - pose.ankle.y);
  return Number.isFinite(distance) && distance > 0 ? pose : null;
}
