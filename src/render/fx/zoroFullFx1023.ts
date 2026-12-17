import type { FighterDef } from '@core/index';
import type { AnimeRuntimeManifest } from '../animations';
import { proceduralMoveIssues1021 } from './proceduralProjectileFx1021';
import { zoroWindIssues1021 } from './zoroWindFx1021';
import { zoroAsuraIssues1021 } from './zoroAsuraFx1021';

/** Actual bodies plus implemented energy materials; never a general missing-atlas exemption. */
export const ZORO_FULL_FX_CONTRACT1023 = [
  { moveId: 'sp_pound_slash', material: 'measured-projectile' },
  { moveId: 'sp_oni_giri', material: 'physical-common-contact' },
  { moveId: 'sp_dragon_twister', material: 'measured-blade-wind' },
  { moveId: 'sp_tiger_hunt', material: 'physical-common-contact' },
  { moveId: 'sp_rhino_cycle', material: 'physical-common-contact' },
  { moveId: 'sp_lion_song', material: 'physical-common-contact' },
  { moveId: 'sp_three_thousand_worlds', material: 'physical-common-contact' },
  { moveId: 'sp_great_pound_slash', material: 'measured-projectile' },
  { moveId: 'ult_asura_finale', material: 'measured-five-blade-aura' },
] as const;

export function zoroFullFxIssues1023(def: FighterDef, runtime: AnimeRuntimeManifest): string[] {
  if (def.id !== 'zoro') return [];
  if (runtime.characterId !== 'zoro') return ['索隆程序FX运行人物不匹配'];
  const issues: string[] = [];
  if (def.skillSlots?.join('|') !== ZORO_FULL_FX_CONTRACT1023.map(item => item.moveId).join('|')) {
    issues.push('索隆九技能FX合同与实际快捷槽不匹配');
  }
  for (const contract of ZORO_FULL_FX_CONTRACT1023) {
    const move = def.moves.find(item => item.id === contract.moveId);
    if (!move || !runtime.anims[contract.moveId]) {
      issues.push(`索隆FX缺少真实技能身体 ${contract.moveId}`); continue;
    }
    if (contract.material === 'physical-common-contact') {
      if (move.projectiles?.length) issues.push(`索隆FX未登记新增projectile ${move.id}`);
      continue;
    }
    const materialIssues = contract.material === 'measured-projectile'
      ? proceduralMoveIssues1021(def.id, move, runtime)
      : contract.material === 'measured-blade-wind'
        ? zoroWindIssues1021(def.id, move, runtime)
        : zoroAsuraIssues1021(def.id, move, runtime);
    issues.push(...(materialIssues ?? [`索隆FX未实现材料合同 ${move.id}`]));
  }
  return issues;
}
