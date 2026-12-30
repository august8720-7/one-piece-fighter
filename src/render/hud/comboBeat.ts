export type ComboTier = 0 | 1 | 2 | 3;
export interface ComboBeat { tier: ComboTier; scale: number; color: string; mark: string }

const BASE = [1, 1.08, 1.18, 1.3] as const;
const COLORS = ['#f4efe4', '#ffcd55', '#ff9d4d', '#ff6fb1'] as const;
export const POP_FRAMES = 9;

/** 2 hits is a combo, 3 builds, 6 is strong and 10 is a showpiece. */
export function comboTier(hits: number): ComboTier {
  return hits >= 10 ? 3 : hits >= 6 ? 2 : hits >= 3 ? 1 : 0;
}

/**
 * Within a tier, damp a second pulse that arrives before the first settles.
 * A new tier and the first visible count still get the full accent.
 */
export function comboBeat(hits: number, beatAge: number, reduced: boolean, rapid = false): ComboBeat {
  const tier = comboTier(hits);
  const peak = rapid ? 0.10 + 0.02 * tier : 0.22 + 0.015 * tier;
  const pop = reduced || hits < 2 || beatAge >= POP_FRAMES ? 0 : peak * (1 - Math.max(0, beatAge) / POP_FRAMES) ** 2;
  return { tier, scale: BASE[tier] * (1 + pop), color: COLORS[tier], mark: tier >= 2 ? '！' : '' };
}
