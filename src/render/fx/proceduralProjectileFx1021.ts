import type Phaser from 'phaser';
import { CREW_SHOTS, castByKind, drawCrewShot, type CrewMaterial } from './crewMaterials';
import type { MoveData } from '@core/index';
import { exposureIndex, type AnimeRuntimeManifest, type AttachmentPoint } from '../animations';

export interface ProceduralProjectileStyle {
  characterId: string; moveId: string; kind: string; material: 'slash' | 'beam' | CrewMaterial;
  color: number; core: number;
}
export const PROCEDURAL_PROJECTILES1021: Readonly<Record<string, ProceduralProjectileStyle>> = {
  ...castByKind,
  zoro_pound_slash: { characterId: 'zoro', moveId: 'sp_pound_slash', kind: 'zoro_pound_slash', material: 'slash', color: 0x70e59b, core: 0xeafff1 },
  zoro_great_pound_slash: { characterId: 'zoro', moveId: 'sp_great_pound_slash', kind: 'zoro_great_pound_slash', material: 'slash', color: 0x8af2ba, core: 0xf4fff8 },
  kizaru_finger_beam: { characterId: 'kizaru', moveId: 'sp_finger_beam', kind: 'kizaru_finger_beam', material: 'beam', color: 0xffdf63, core: 0xfffbe4 },
  kizaru_beam_barrage: { characterId: 'kizaru', moveId: 'sp_beam_barrage', kind: 'kizaru_beam_barrage', material: 'beam', color: 0xffdc52, core: 0xffffe8 },
  kizaru_radiant_beam: { characterId: 'kizaru', moveId: 'ult_radiant_finale', kind: 'kizaru_radiant_beam', material: 'beam', color: 0xffef82, core: 0xffffff },
};
export const PROJECTILE_EMITTER_SOCKET1021 = 'projectile_emit';
export const PROJECTILE_EMITTER_TICKS1021 = 3;
export const proceduralProjectileStyle1021 = (kind: string): ProceduralProjectileStyle | undefined => PROCEDURAL_PROJECTILES1021[kind];
export const proceduralMoveStyle1021 = (characterId: string, moveId: string): ProceduralProjectileStyle | undefined =>
  CREW_SHOTS.find(s => s.characterId === characterId && s.moveId === moveId) ??
  Object.values(PROCEDURAL_PROJECTILES1021).find(style => style.characterId === characterId && style.moveId === moveId);

/** Null means the move does not belong to this small explicit procedural contract. */
export function proceduralMoveIssues1021(characterId: string, move: MoveData, runtime?: AnimeRuntimeManifest): string[] | null {
  const style = proceduralMoveStyle1021(characterId, move.id);
  if (!style) return null;
  const issues: string[] = [];
  if (!move.projectiles?.length) return [`程序弹道缺少真实projectile ${characterId}/${move.id}`];
  for (const spawn of move.projectiles) if (spawn.kind !== style.kind) issues.push(`未声明程序弹道类型 ${spawn.kind}`);
  const anim = runtime?.anims[move.id];
  if (!runtime || runtime.characterId !== characterId || !anim?.exposures?.length) {
    issues.push(`缺少真实发射帧与${PROJECTILE_EMITTER_SOCKET1021} ${characterId}/${move.id}`); return issues;
  }
  const frames = new Set(move.projectiles.flatMap(spawn => Array.from({ length: PROJECTILE_EMITTER_TICKS1021 },
    (_, offset) => exposureIndex(anim.exposures!, spawn.frame + offset, false))));
  for (const frame of frames) {
    const key = `${characterId}/${move.id}/${frame}`, attachment = runtime.attachments[key];
    const point = attachment?.sockets[PROJECTILE_EMITTER_SOCKET1021];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
      || point.x < 0 || point.y < 0 || point.x > attachment!.size.width || point.y > attachment!.size.height) {
      issues.push(`缺少作者实量发射点 ${key}/${PROJECTILE_EMITTER_SOCKET1021}`);
    }
  }
  return issues;
}

export function proceduralEmitterActive1021(characterId: string, move: MoveData | null, stateFrame: number): boolean {
  const style = move && proceduralMoveStyle1021(characterId, move.id);
  return !!style && !!move?.projectiles?.some(spawn => spawn.kind === style.kind
    && stateFrame >= spawn.frame && stateFrame < spawn.frame + PROJECTILE_EMITTER_TICKS1021);
}

interface LayerFraming { x: number; y: number; scaleX: number; scaleY: number }
/** The caller supplies an already mirrored actual sprite socket; no root/box-derived fallback. */
export function proceduralEmitterPoint1021(point: AttachmentPoint | null | undefined, framing?: LayerFraming): AttachmentPoint | null {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  if (framing && (![framing.x, framing.y, framing.scaleX, framing.scaleY].every(Number.isFinite)
    || framing.scaleX === 0 || framing.scaleY === 0)) return null;
  return framing ? { x: (point.x - framing.x) / framing.scaleX, y: (point.y - framing.y) / framing.scaleY } : { ...point };
}

export interface ProceduralProjectilePose { x: number; y: number; width: number; height: number; facing: number; reflected: boolean }

/** Detached energy only. The caller gets its rectangle from the real live/end projectile, never a fighter emitter. */
export function drawProceduralProjectile1021(graphics: Phaser.GameObjects.Graphics, style: ProceduralProjectileStyle,
  pose: ProceduralProjectilePose, age: number, alpha = 1): void {
  const { x, y, width, height } = pose;
  if (![x, y, width, height, age, alpha].every(Number.isFinite) || width <= 0 || height <= 0 || alpha <= 0) return;
  if (style.material !== 'beam' && style.material !== 'slash') {
    drawCrewShot(graphics, style, pose, age, alpha);
    return;
  }
  const facing = pose.facing < 0 ? -1 : 1;
  const accent = pose.reflected ? 0x89dfff : style.color;
  if (style.material === 'beam') {
    const pulse = 0.92 + Math.sin(age * 1.3) * 0.08;
    for (const [thickness, color, opacity] of [[0.80, accent, 0.20], [0.38, style.color, 0.86], [0.12, style.core, 0.98]] as const) {
      graphics.lineStyle(height * thickness * pulse, color, alpha * opacity);
      graphics.lineBetween(x - width * 0.43 * facing, y, x + width * 0.43 * facing, y);
    }
    return;
  }
  for (const [thickness, color, opacity] of [[0.23, accent, 0.20], [0.11, style.color, 0.84], [0.035, style.core, 0.98]] as const) {
    graphics.lineStyle(width * thickness, color, alpha * opacity).beginPath();
    for (let step = 0; step <= 12; step++) {
      const t = step / 6 - 1;
      const px = x + facing * width * (0.35 - 0.62 * t * t), py = y + height * 0.46 * t;
      if (step === 0) graphics.moveTo(px, py); else graphics.lineTo(px, py);
    }
    graphics.strokePath();
  }
}

export function drawProceduralEmitter1021(graphics: Phaser.GameObjects.Graphics, style: ProceduralProjectileStyle,
  point: AttachmentPoint, scale: number): void {
  graphics.fillStyle(style.color, 0.32).fillCircle(point.x, point.y, 2.4 * scale);
  graphics.fillStyle(style.core, 0.75).fillCircle(point.x, point.y, 0.85 * scale);
}
