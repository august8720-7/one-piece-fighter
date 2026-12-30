import type { AiProfile } from '../../ai/types';

/** LABUBU AI：主动贴近，在短打、下段和抱摔间做选择，落空后保留防守退路。 */
export const labubuAi: AiProfile = {
  closeRange: 59,
  midRange: 130,
  guardOnApproach: true,
  far: [
    { weight: 7, action: { kind: 'run', frames: 20 } },
    { weight: 2, action: { kind: 'jump', dir: 1, attack: 'C', delay: 11 } },
    { weight: 1, action: { kind: 'roll', dir: 1 } },
    { weight: 1, action: { kind: 'special', motion: '22', button: 'K', cooldown: 540 } },
  ],
  mid: [
    { weight: 4, action: { kind: 'run', frames: 11 } },
    { weight: 6, action: { kind: 'roll', dir: 1 } },
    { weight: 9, action: { kind: 'special', motion: '214214', button: 'P', cooldown: 70, minMeter: 100 } },
    { weight: 2, action: { kind: 'special', motion: '236', button: 'P', cooldown: 50 } },
  ],
  close: [
    { weight: 6, action: { kind: 'normal', stance: 'crouch', button: 'D' } },
    { weight: 1, action: { kind: 'normal', stance: 'stand', button: 'C' } },
    { weight: 1, action: { kind: 'normal', stance: 'crouch', button: 'A' } },
    { weight: 4, action: { kind: 'throw' } },
    { weight: 5, action: { kind: 'special', motion: '236236', button: 'P', cooldown: 50, minMeter: 100 } },
    { weight: 1, action: { kind: 'special', motion: '623', button: 'K', cooldown: 115 } },
    { weight: 1, action: { kind: 'special', motion: '214', button: 'P', cooldown: 90 } },
  ],
  antiAir: [
    { weight: 5, action: { kind: 'special', motion: '623', button: 'P', cooldown: 80 } },
    { weight: 2, action: { kind: 'normal', stance: 'crouch', button: 'C' } },
    { weight: 1, action: { kind: 'block', frames: 18 } },
  ],
  projectileAnswer: [
    { weight: 3, action: { kind: 'roll', dir: 1 } },
    { weight: 3, action: { kind: 'block', frames: 20 } },
    { weight: 2, action: { kind: 'jump', dir: 1 } },
  ],
  okizeme: [
    { weight: 7, action: { kind: 'run', frames: 8 } },
    { weight: 3, action: { kind: 'normal', stance: 'crouch', button: 'D' } },
    { weight: 1, action: { kind: 'block', frames: 12, low: true } },
  ],
  punish: [
    { weight: 5, action: { kind: 'normal', stance: 'crouch', button: 'D' } },
    { weight: 4, action: { kind: 'throw' } },
    { weight: 4, action: { kind: 'special', motion: '236', button: 'P', cooldown: 60 } },
  ],
  armorBreak: { kind: 'special', motion: '214214', button: 'P', minMeter: 100 },
  confirmCombo: { from: 'cr_a', action: { kind: 'normal', stance: 'crouch', button: 'D' } },
  followups: [
    { from: ['st_a', 'cr_a'], options: [{ weight: 5, action: { kind: 'normal', stance: 'crouch', button: 'D' } }] },
    {
      from: ['cr_d', 'cr_b', 'st_d'],
      options: [
        { weight: 7, action: { kind: 'special', motion: '236', button: 'P' } },
        { weight: 8, action: { kind: 'special', motion: '236236', button: 'P', minMeter: 100 } },
      ],
    },
    {
      from: ['st_c', 'f_c'],
      options: [
        { weight: 4, action: { kind: 'special', motion: '236', button: 'K' } },
        { weight: 2, action: { kind: 'special', motion: '214', button: 'P' } },
      ],
    },
    {
      from: ['sp_pounce_rush', 'sp_prank_flurry'],
      options: [
        { weight: 3, action: { kind: 'special', motion: '236236', button: 'P', minMeter: 100 } },
        { weight: 1, action: { kind: 'special', motion: '236236', button: 'K', minMeter: 300 } },
      ],
    },
  ],
};
