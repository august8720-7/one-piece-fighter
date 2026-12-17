import { ANY_ATTACK, ANY_SKILL, Btn, type InputFrame } from '@core/index';

/** 慢放或逐帧等待期间，保存最后一次新按攻击键时的方向组合。 */
export function captureTrainingInput(pending: InputFrame, previous: InputFrame, current: InputFrame): InputFrame {
  const actions = ANY_ATTACK | ANY_SKILL | Btn.Awakening;
  const capture = (side: 'p1' | 'p2', index: 0 | 1) =>
    (current[side] & (~previous[side] | (current.repressed?.[index] ?? 0)) & actions) || !(pending[side] & actions)
      ? current : pending;
  const first = capture('p1', 0), second = capture('p2', 1);
  const a = first.repressed?.[0] ?? 0, b = second.repressed?.[1] ?? 0;
  return { p1: first.p1, p2: second.p2, ...(a || b ? { repressed: [a, b] as const } : {}) };
}
