import type Phaser from 'phaser';
import type { MoveData } from '@core/index';
import { exposureIndex, type AnimeRuntimeManifest, type AttachmentPoint } from '../animations';
import { drawGear5Material } from './gear5MaterialFx1017';

export const ZORO_WIND_PRESENTATION1021 = {
  characterId: 'zoro', moveId: 'sp_dragon_twister',
  sockets: ['weapon_grip', 'weapon_tip', 'rear_weapon_tip'] as const,
};
interface LayerFraming { x: number; y: number; scaleX: number; scaleY: number }
export interface ZoroWindPose { grip: AttachmentPoint; tip: AttachmentPoint; rear: AttachmentPoint }
export interface WindBounds { x: number; y: number; width: number; height: number }

export function zoroWindActive1021(characterId: string, state: string, moveId: string | null, active: boolean): boolean {
  return characterId === 'zoro' && moveId === 'sp_dragon_twister' && state === 'attack' && active;
}
export function zoroWindPose1021(points: readonly (AttachmentPoint | null | undefined)[], framing?: LayerFraming): ZoroWindPose | null {
  if (points.length !== 3 || points.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  if (framing && (![framing.x, framing.y, framing.scaleX, framing.scaleY].every(Number.isFinite)
    || framing.scaleX === 0 || framing.scaleY === 0)) return null;
  const local = (point: AttachmentPoint): AttachmentPoint => framing
    ? { x: (point.x - framing.x) / framing.scaleX, y: (point.y - framing.y) / framing.scaleY } : { ...point };
  const [grip, tip, rear] = points.map(point => local(point!));
  if (Math.hypot(tip!.x - grip!.x, tip!.y - grip!.y) <= 0) return null;
  return { grip: grip!, tip: tip!, rear: rear! };
}

/** Explicit non-projectile wind needs actual source points in every visually active frame. */
export function zoroWindIssues1021(characterId: string, move: MoveData, runtime?: AnimeRuntimeManifest): string[] | null {
  if (characterId !== 'zoro' || move.id !== 'sp_dragon_twister') return null;
  if (move.projectiles?.length) return ['R风材质不接受新增projectile'];
  const anim = runtime?.anims[move.id];
  if (!runtime || runtime.characterId !== characterId || !anim?.exposures?.length) return ['R缺少真实身体与刀点'];
  const frames = new Set<number>(); let elapsed = 0;
  for (const frame of move.frames) {
    if (frame.hitboxes?.length) for (let offset = 0; offset < frame.duration; offset++) frames.add(exposureIndex(anim.exposures, elapsed + offset, false));
    elapsed += frame.duration;
  }
  const issues: string[] = [];
  for (const index of frames) for (const name of ZORO_WIND_PRESENTATION1021.sockets) {
    const key = `${characterId}/${move.id}/${index}`, attachment = runtime.attachments[key], point = attachment?.sockets[name];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
      || point.x < 0 || point.y < 0 || point.x >= attachment!.size.width || point.y >= attachment!.size.height) issues.push(`R缺少作者实量刀点 ${key}/${name}`);
  }
  return issues;
}

/** Existing attack bounds limit only the non-human wind field; real socket points locate its source. */
export function drawZoroWind1021(graphics: Phaser.GameObjects.Graphics, pose: ZoroWindPose, bounds: WindBounds,
  activeAge: number, facing: number, scale: number): void {
  if (![bounds.x, bounds.y, bounds.width, bounds.height, activeAge, scale].every(Number.isFinite)
    || bounds.width <= 0 || bounds.height <= 0 || scale <= 0) return;
  drawGear5Material(graphics, 'wind', pose.tip, pose.grip, activeAge, facing, scale);
  const axis = Math.atan2((pose.tip.y + pose.rear.y) / 2 - pose.grip.y, (pose.tip.x + pose.rear.x) / 2 - pose.grip.x);
  for (let index = 0; index < 3; index++) {
    const progress = ((activeAge + index * 2) % 7) / 7;
    const width = bounds.width * (0.95 - progress * 0.25), height = Math.min(bounds.height * 0.11, 6 * scale);
    const centerX = Math.max(bounds.x + width / 2, Math.min(bounds.x + bounds.width - width / 2,
      pose.grip.x + Math.cos(axis) * progress * 3 * scale));
    const centerY = Math.max(bounds.y + height / 2, Math.min(bounds.y + bounds.height - height / 2,
      bounds.y + bounds.height * (1 - progress)));
    graphics.lineStyle(0.75 * scale, index === 1 ? 0xc9fff0 : 0x73dcb2, 0.38 + progress * 0.15)
      .strokeEllipse(centerX, centerY, width, height);
  }
}
