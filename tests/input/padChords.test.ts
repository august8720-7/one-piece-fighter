import { afterEach, expect, it, vi } from 'vitest';
import { Btn, SKILL_BUTTONS } from '../../src/core';
import { GamepadInput } from '../../src/input/gamepad';

afterEach(() => vi.unstubAllGlobals());
function rig() {
  const controller = new GamepadInput();
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
  const pad = { buttons, connected: true, axes: [0.8, 0] };
  vi.stubGlobal('navigator', { getGamepads: () => [pad, pad] });
  return (...pressed: number[]) => {
    buttons.forEach((button, i) => { button.pressed = pressed.includes(i); });
    return controller.snapshot(['simple', 'classic']);
  };
}
it('RT 覆盖九技能，方向与经典手柄独立', () => {
  const read = rig();
  [2, 0, 3, 1, 4, 5, 10, 11, 6].forEach((key, i) => {
    read(7);
    const state = read(7, key);
    expect(state.p1).toBe(Btn.Right | SKILL_BUTTONS[i]!);
    if (key === 6) expect(state.p2).toBe(Btn.Right | Btn.Awakening);
    expect(read(key).p1).toBe(Btn.Right);
    expect(read(7, key).p1).toBe(Btn.Right);
    read();
  });
});
it('先按拳再连续切换 RT 不能偷发技能', () => {
  const read = rig();
  for (const held of [[2], [7, 2], [2], [7, 2]]) expect(read(...held).p1).toBe(Btn.Right | Btn.A);
});
