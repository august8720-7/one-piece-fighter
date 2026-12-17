import type { AiProfile } from '../../ai/types';

/** 进身用跑、滚和跳交替。近身轻踢确认后接连踢，避免每次都以长收招的滑踢开路。 */
export const sanjiAi: AiProfile = {
  closeRange: 64,
  midRange: 165,
  guardOnApproach: true,
  far: [
    { weight: 4, action: { kind: 'run', frames: 14 } },
    { weight: 6, action: { kind: 'roll', dir: 1 } },
    { weight: 2, action: { kind: 'jump', dir: 1, attack: 'D', delay: 22 } },
  ],
  mid: [
    { weight: 3, action: { kind: 'special', motion: '236', button: 'K', cooldown: 105 } },
    { weight: 4, action: { kind: 'roll', dir: 1 } },
    { weight: 2, action: { kind: 'special', motion: '236', button: 'P', cooldown: 75 } },
    { weight: 2, action: { kind: 'normal', stance: 'crouch', button: 'D' } },
    { weight: 1, action: { kind: 'special', motion: '214214', button: 'P', minMeter: 100, cooldown: 120 } },
    { weight: 2, action: { kind: 'normal', stance: 'stand', button: 'D' } },
    { weight: 1, action: { kind: 'jump', dir: 1, attack: 'C', delay: 19 } },
  ],
  close: [
    { weight: 3, action: { kind: 'normal', stance: 'stand', button: 'A' } },
    { weight: 5, action: { kind: 'normal', stance: 'stand', button: 'B' } },
    { weight: 4, action: { kind: 'normal', stance: 'crouch', button: 'B' } },
    { weight: 2, action: { kind: 'special', motion: '214', button: 'P', cooldown: 85 } },
    { weight: 2, action: { kind: 'throw' } },
    { weight: 1, action: { kind: 'backdash' } },
  ],
  antiAir: [
    { weight: 5, action: { kind: 'special', motion: '623', button: 'P', cooldown: 85 } },
    { weight: 2, action: { kind: 'normal', stance: 'crouch', button: 'C' } },
    { weight: 1, action: { kind: 'block', frames: 16, low: false } },
  ],
  projectileAnswer: [
    { weight: 4, action: { kind: 'roll', dir: 1 } },
    { weight: 3, action: { kind: 'jump', dir: 1 } },
    { weight: 2, action: { kind: 'block', frames: 19, low: false } },
    { weight: 1, action: { kind: 'special', motion: '22', button: 'K', minMeter: 33, cooldown: 130 } },
  ],
  okizeme: [
    { weight: 4, action: { kind: 'normal', stance: 'crouch', button: 'B' } },
    { weight: 3, action: { kind: 'walk', dir: 1, frames: 6 } },
    { weight: 1, action: { kind: 'special', motion: '214', button: 'K', cooldown: 110 } },
  ],
  punish: [
    { weight: 4, action: { kind: 'normal', stance: 'stand', button: 'B' } },
    { weight: 2, action: { kind: 'special', motion: '214214', button: 'P', minMeter: 100 } },
    { weight: 4, action: { kind: 'special', motion: '236', button: 'P' } },
    { weight: 3, action: { kind: 'normal', stance: 'stand', button: 'C' } },
    { weight: 2, action: { kind: 'special', motion: '214', button: 'P' } },
    { weight: 1, action: { kind: 'special', motion: '236236', button: 'P', minMeter: 100 } },
  ],
  armorBreak: { kind: 'special', motion: '236236', button: 'K', minMeter: 300 },
  followups: [
    {
      from: ['st_b', 'cr_b'],
      options: [
        { weight: 6, action: { kind: 'special', motion: '214', button: 'P' } },
        { weight: 2, action: { kind: 'special', motion: '236', button: 'P' } },
      ],
    },
    {
      from: ['st_a', 'cr_a'],
      options: [
        { weight: 4, action: { kind: 'normal', stance: 'stand', button: 'C' } },
        { weight: 2, action: { kind: 'normal', stance: 'crouch', button: 'D' } },
      ],
    },
    {
      from: ['st_c', 'st_d', 'f_c'], confirmHitId: 1,
      options: [
        { weight: 3, action: { kind: 'special', motion: '214', button: 'P' } },
        { weight: 3, action: { kind: 'special', motion: '236', button: 'P' } },
        { weight: 3, action: { kind: 'special', motion: '214214', button: 'P', minMeter: 100 } },
      ],
    },
    {
      from: ['sp_mutton_flurry', 'sp_neck_kick', 'sp_slide_kick'], confirmHitId: 1,
      options: [
        { weight: 4, action: { kind: 'special', motion: '236236', button: 'P', minMeter: 100 } },
        { weight: 3, action: { kind: 'special', motion: '214214', button: 'P', minMeter: 100 } },
        { weight: 1, action: { kind: 'special', motion: '236236', button: 'K', minMeter: 300 } },
      ],
    },
  ],
};
