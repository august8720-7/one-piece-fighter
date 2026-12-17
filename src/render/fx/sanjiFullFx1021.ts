import type { FighterDef } from '@core/index';
import { exposureIndex, type AnimeRuntimeManifest } from '../animations';
import { sanjiFootFirePresentation } from './sanjiFootFireFx1019';

/** Existing physical body/contact or explicitly implemented material, not a blanket missing-FX exception. */
export const SANJI_FULL_FX_CONTRACT1021 = [
  { moveId: 'sp_neck_kick', material: 'physical-common-contact' },
  { moveId: 'sp_mutton_flurry', material: 'physical-common-contact' },
  { moveId: 'sp_rising_kick', material: 'physical-common-contact' },
  { moveId: 'sp_slide_kick', material: 'physical-common-contact' },
  { moveId: 'sp_turn_sweep', material: 'physical-common-contact' },
  { moveId: 'sp_flash_step', material: 'real-evasion-body' },
  { moveId: 'sp_diable_combo', material: 'existing-orange-shoe-fire' },
  { moveId: 'sp_hell_spin', material: 'existing-orange-shoe-fire' },
  { moveId: 'ult_ifrit_finale', material: 'existing-blue-shoe-fire-and-Haki' },
] as const;

export function sanjiFullFxIssues1021(def: FighterDef, runtime: AnimeRuntimeManifest): string[] {
  if (def.id !== 'sanji') return [];
  const issues: string[] = [];
  if (runtime.characterId !== 'sanji') return ['山治程序FX运行人物不匹配'];
  const ids = SANJI_FULL_FX_CONTRACT1021.map(item => item.moveId);
  if (def.skillSlots?.join('|') !== ids.join('|')) issues.push('山治九技能FX合同与实际快捷槽不匹配');
  for (const contract of SANJI_FULL_FX_CONTRACT1021) {
    const move = def.moves.find(move => move.id === contract.moveId), anim = runtime.anims[contract.moveId];
    if (!move || !anim) { issues.push(`山治FX缺少真实技能身体 ${contract.moveId}`); continue; }
    if (move.projectiles?.length) issues.push(`山治FX未登记新增projectile ${move.id}`);
    const fire = sanjiFootFirePresentation('sanji', move.id);
    if (!fire) continue;
    if (!anim.exposures?.length) { issues.push(`山治脚焰缺少真实视觉时钟 ${move.id}`); continue; }
    let elapsed = 0; const frames = new Set<number>();
    for (const frame of move.frames) {
      if (frame.hitboxes?.length) for (let tick = 0; tick < frame.duration; tick++) frames.add(exposureIndex(anim.exposures, elapsed + tick, false));
      elapsed += frame.duration;
    }
    for (const index of frames) {
      const key = `sanji/${move.id}/${index}`, attachment = runtime.attachments[key];
      const tip = attachment?.sockets[fire.tipSocket], ankle = attachment?.sockets[fire.ankleSocket];
      const valid = tip && ankle && [tip.x, tip.y, ankle.x, ankle.y].every(Number.isFinite)
        && [tip, ankle].every(point => point.x >= 0 && point.y >= 0 && point.x < attachment!.size.width && point.y < attachment!.size.height)
        && Math.hypot(tip.x - ankle.x, tip.y - ankle.y) > 0;
      if (!valid) issues.push(`山治FX缺少当前真实脚点 ${key}`);
    }
  }
  return issues;
}
