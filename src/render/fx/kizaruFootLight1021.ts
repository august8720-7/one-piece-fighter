import type Phaser from 'phaser';
import type { MoveData } from '@core/index';
import { exposureIndex, type AnimeRuntimeManifest, type AttachmentPoint } from '../animations';
import { proceduralEmitterPoint1021 } from './proceduralProjectileFx1021';

export const KIZARU_FOOT_LIGHT1021 = { characterId: 'kizaru', moveId: 'sp_heaven_kick',
  sockets: ['attack_foot_tip', 'attack_ankle'] as const, color: 0xffe16c, core: 0xfff9d7 };
export const kizaruFootLightApplies1023 = (characterId: string, moveId: string | null): boolean =>
  characterId === 'kizaru' && (moveId === 'sp_heaven_kick' || moveId === 'sp_rising_kick');
interface LayerFraming { x: number; y: number; scaleX: number; scaleY: number }
export interface KizaruFootLightPose { tip: AttachmentPoint; ankle: AttachmentPoint }
export function kizaruFootLightPose1021(characterId: string, state: string, moveId: string | null, active: boolean,
  tip: AttachmentPoint | null | undefined, ankle: AttachmentPoint | null | undefined, framing?: LayerFraming): KizaruFootLightPose | null {
  if (!kizaruFootLightApplies1023(characterId, moveId) || state !== 'attack' || !active) return null;
  const a = proceduralEmitterPoint1021(tip, framing), b = proceduralEmitterPoint1021(ankle, framing);
  if (!a || !b || !Number.isFinite(Math.hypot(a.x - b.x, a.y - b.y)) || Math.hypot(a.x - b.x, a.y - b.y) <= 0) return null;
  return { tip: a, ankle: b };
}
export function kizaruFootLightIssues1021(characterId: string, move: MoveData, runtime?: AnimeRuntimeManifest): string[] | null {
  if (!kizaruFootLightApplies1023(characterId, move.id)) return null;
  const label = move.id === KIZARU_FOOT_LIGHT1021.moveId ? 'C' : 'R';
  if (move.projectiles?.length) return [`${label}鞋光不接受新增projectile`];
  const anim = runtime?.anims[move.id];
  if (!runtime || runtime.characterId !== characterId || !anim?.exposures?.length) return [`${label}缺少真实身体与鞋点`];
  const active = new Set<number>(); let elapsed = 0;
  for (const frame of move.frames) {
    if (frame.hitboxes?.length) for (let tick = 0; tick < frame.duration; tick++) active.add(exposureIndex(anim.exposures, elapsed + tick, false));
    elapsed += frame.duration;
  }
  const issues: string[] = [];
  for (const index of active) {
    const key = `${characterId}/${move.id}/${index}`, attachment = runtime.attachments[key];
    for (const socket of KIZARU_FOOT_LIGHT1021.sockets) {
      const point = attachment?.sockets[socket];
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.y < 0
        || point.x >= attachment!.size.width || point.y >= attachment!.size.height) issues.push(`${label}缺少作者实量鞋点 ${key}/${socket}`);
    }
    const tip = attachment?.sockets.attack_foot_tip, ankle = attachment?.sockets.attack_ankle;
    if (tip && ankle && tip.x === ankle.x && tip.y === ankle.y) issues.push(`${label}鞋尖与踝点重合 ${key}`);
  }
  return issues;
}
/** Small non-human shoe light only; no flame shape, limb or detached projectile. */
export function drawKizaruFootLight1021(graphics: Phaser.GameObjects.Graphics, pose: KizaruFootLightPose, age: number, scale: number): void {
  if (!Number.isFinite(age) || !Number.isFinite(scale) || scale <= 0) return;
  const dx = pose.tip.x - pose.ankle.x, dy = pose.tip.y - pose.ankle.y, distance = Math.hypot(dx, dy);
  const nx = -dy / distance, ny = dx / distance;
  graphics.lineStyle(3.2 * scale, KIZARU_FOOT_LIGHT1021.color, 0.22)
    .lineBetween(pose.ankle.x, pose.ankle.y, pose.tip.x, pose.tip.y);
  graphics.lineStyle(0.65 * scale, KIZARU_FOOT_LIGHT1021.core, 0.75)
    .lineBetween(pose.ankle.x + nx * scale, pose.ankle.y + ny * scale, pose.tip.x + nx * scale, pose.tip.y + ny * scale);
  const pulse = 1 + Math.sin(age * 1.5) * 0.12;
  graphics.lineStyle(0.65 * scale, KIZARU_FOOT_LIGHT1021.color, 0.43)
    .strokeCircle(pose.tip.x, pose.tip.y, 3 * scale * pulse);
}
