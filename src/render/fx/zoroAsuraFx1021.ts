import type Phaser from 'phaser';
import type { MoveData } from '@core/index';
import { exposureIndex, type AnimeRuntimeManifest, type AttachmentPoint } from '../animations';
import { proceduralEmitterPoint1021 } from './proceduralProjectileFx1021';
export const ZORO_ASURA1021 = { characterId: 'zoro', moveId: 'ult_asura_finale',
  sockets: ['weapon_grip', 'weapon_tip'] as const, color: 0xb68aff, core: 0xece0ff };
export interface AsuraPhase1021 { index: number; age: number; final: boolean }
interface LayerFraming { x: number; y: number; scaleX: number; scaleY: number }
export interface AsuraPose1021 { grip: AttachmentPoint; tip: AttachmentPoint }
export function zoroAsuraPhase1021(characterId: string, state: string, move: MoveData | null, tick: number): AsuraPhase1021 | null {
  if (characterId !== ZORO_ASURA1021.characterId || state !== 'attack' || move?.id !== ZORO_ASURA1021.moveId || !Number.isFinite(tick)) return null;
  const count = move.frames.filter(frame => frame.hitboxes?.length).length;
  let elapsed = 0, index = 0;
  for (const frame of move.frames) {
    if (tick >= elapsed && tick < elapsed + frame.duration) return frame.hitboxes?.length ? { index, age: tick - elapsed, final: index === count - 1 } : null;
    if (frame.hitboxes?.length) index++;
    elapsed += frame.duration;
  }
  return null;
}
export function zoroAsuraPose1021(grip: AttachmentPoint | null | undefined, tip: AttachmentPoint | null | undefined,
  framing?: LayerFraming): AsuraPose1021 | null {
  const a = proceduralEmitterPoint1021(grip, framing), b = proceduralEmitterPoint1021(tip, framing);
  if (!a || !b) return null;
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  return Number.isFinite(distance) && distance > 0 ? { grip: a, tip: b } : null;
}
export function zoroAsuraIssues1021(characterId: string, move: MoveData, runtime?: AnimeRuntimeManifest): string[] | null {
  if (characterId !== ZORO_ASURA1021.characterId || move.id !== ZORO_ASURA1021.moveId) return null;
  if (move.projectiles?.length || move.frames.filter(frame => frame.hitboxes?.length).length !== 5) return ['V紫气势只接受原五段近身有效窗口'];
  const anim = runtime?.anims[move.id];
  if (!runtime || runtime.characterId !== characterId || !anim?.exposures?.length) return ['V缺少真实五段身体与刀点'];
  const indices = new Set<number>(); let elapsed = 0;
  for (const frame of move.frames) {
    if (frame.hitboxes?.length) for (let offset = 0; offset < frame.duration; offset++) indices.add(exposureIndex(anim.exposures, elapsed + offset, false));
    elapsed += frame.duration;
  }
  const issues: string[] = [];
  for (const index of indices) {
    const key = `${characterId}/${move.id}/${index}`, attachment = runtime.attachments[key];
    for (const socket of ZORO_ASURA1021.sockets) {
      const point = attachment?.sockets[socket];
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.y < 0
        || point.x >= attachment!.size.width || point.y >= attachment!.size.height) issues.push(`V缺少作者实量刀点 ${key}/${socket}`);
    }
    const grip = attachment?.sockets.weapon_grip, tip = attachment?.sockets.weapon_tip;
    if (grip && tip && grip.x === tip.x && grip.y === tip.y) issues.push(`V刀柄刀尖重合 ${key}`);
  }
  return issues;
}
/** Thin energy arcs on the actual selected weapon; no extra steel, body, hit field or residual image. */
export function drawZoroAsura1021(graphics: Phaser.GameObjects.Graphics, pose: AsuraPose1021, phase: AsuraPhase1021, scale: number): void {
  const dx = pose.tip.x - pose.grip.x, dy = pose.tip.y - pose.grip.y, distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(scale) || scale <= 0) return;
  const nx = -dy / distance, ny = dx / distance;
  for (const direction of [-1, 1]) {
    graphics.lineStyle((direction < 0 ? 1.1 : 0.55) * scale, direction < 0 ? ZORO_ASURA1021.color : ZORO_ASURA1021.core,
      direction < 0 ? 0.28 : 0.55).beginPath();
    for (let step = 0; step <= 8; step++) {
      const t = step / 8, bend = Math.sin(t * Math.PI) * (2.2 + Math.sin(phase.age * 1.2) * 0.5) * scale * direction;
      const x = pose.grip.x + dx * t + nx * bend, y = pose.grip.y + dy * t + ny * bend;
      if (step === 0) graphics.moveTo(x, y); else graphics.lineTo(x, y);
    }
    graphics.strokePath();
  }
  if (phase.final) for (let index = -1; index <= 1; index++) {
    const angle = Math.atan2(dy, dx) + index * 0.6;
    graphics.lineStyle(0.65 * scale, ZORO_ASURA1021.color, 0.42)
      .lineBetween(pose.tip.x + Math.cos(angle) * 2 * scale, pose.tip.y + Math.sin(angle) * 2 * scale,
        pose.tip.x + Math.cos(angle) * 6 * scale, pose.tip.y + Math.sin(angle) * 6 * scale);
  }
}
