import { Btn, SKILL_BUTTONS, type ControlModes } from '@core/index';
import type { KeyBinding } from './keymap';

/**
 * 手柄输入：标准映射（W3C "standard"）。手柄 0 → P1，手柄 1 → P2。
 * 按钮：X(2)=A  A(0)=B  Y(3)=C  B(1)=D  LB(4)=A+B 翻滚  RB(5)=C+D 吹飞  Start(9)=Start
 * 方向：D-Pad(12-15) 或 左摇杆（死区 0.5）
 *
 * 每逻辑帧 poll 一次。Gamepad API 是采样式的，两次 poll 之间的按下-松开无法感知，
 * 这是平台限制；60Hz 采样对手柄足够。
 */
const DEADZONE = 0.5;
const DIRECTIONS = Btn.Left | Btn.Right | Btn.Up | Btn.Down;
const denied = new WeakSet<Navigator>();
const NO_PADS: readonly (Gamepad | null)[] = [];

function readPads(): readonly (Gamepad | null)[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads || denied.has(navigator)) return NO_PADS;
  try { return navigator.getGamepads(); }
  catch (error) {
    // Permissions Policy applies to the document. Avoid another exception every frame.
    if (!(error instanceof DOMException) || error.name !== 'SecurityError') throw error;
    denied.add(navigator);
    return NO_PADS;
  }
}

type PadArray = readonly (Gamepad | null)[];
const online = (pad: Gamepad | null) => !!pad?.connected;
// Hold RT before the second button. Preserve normal controls and both stick axes.
export const PAD_SKILLS = [2, 0, 3, 1, 4, 5, 10, 11, 6] as const;
const PAD_NAMES: Readonly<Record<number, string>> = {
  0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 10: '按左摇杆', 11: '按右摇杆',
};

export function padSkillLabel(slot: number): string {
  const button = PAD_SKILLS[slot];
  return button === undefined ? '' : 'RT + ' + PAD_NAMES[button];
}

/** Display labels only. The user's keyboard bindings and saved modes are never changed. */
export const PAD_HINTS: KeyBinding = {
  Left: '←', Right: '→', Down: '↓', Up: '↑', A: 'X', B: 'A', C: 'Y', D: 'B', Roll: 'LB', Blowback: 'RB',
  ...Object.fromEntries(PAD_SKILLS.map((button, i) => ['Skill' + (i + 1), 'RT+' + (button === 10 ? 'LS' : button === 11 ? 'RS' : PAD_NAMES[button])])),
};

const BUTTON_BITS: Record<number, number> = {
  2: Btn.A,
  0: Btn.B,
  3: Btn.C,
  1: Btn.D,
  4: Btn.A | Btn.B,
  5: Btn.C | Btn.D,
  6: Btn.Awakening,
  9: Btn.Start,
  12: Btn.Up,
  13: Btn.Down,
  14: Btn.Left,
  15: Btn.Right,
};

export class GamepadInput {
  private solo = false;
  private assigned = -1;
  private readonly single: [Gamepad | null, null] = [null, null];
  private viewDown = false;
  private viewEdge = false;
  get viewPressed(): boolean { return this.viewEdge; }
  private readonly chords = [new Map<number, number>(), new Map<number, number>()] as const;
  private readonly blockedAxes: [number, number] = [0, 0];
  /** 是否有任何手柄连接 */
  get connected(): boolean {
    return this.connectedSlots !== 0;
  }

  /** A single-player session can resume after a controller is enumerated in a
   * different slot. Versus and the human training dummy always retain P1/P2. */
  setSolo(solo: boolean): void {
    if (this.solo === solo) return;
    this.solo = solo;
    this.assigned = -1;
    this.clear(false);
  }

  get connectedSlots(): number {
    const pads = readPads();
    if (!this.solo) return (pads[0]?.connected ? 1 : 0) | (pads[1]?.connected ? 2 : 0);
    this.assign(pads);
    return this.assigned < 0 ? 0 : 1 << this.assigned;
  }

  private assign(pads: PadArray): PadArray {
    if (!this.solo) return pads;
    if (!pads[this.assigned]?.connected) {
      const next = pads.findIndex(online);
      if (this.assigned !== next) {
        this.chords[0].clear();
        this.blockedAxes[0] = 0;
        this.viewDown = this.viewEdge = false;
        this.assigned = next;
      }
    }
    this.single[0] = pads[this.assigned] ?? null;
    return this.single;
  }

  /** Suppress each physical button until release, not every shortcut sharing its bits. */
  clear(preserveDirections: boolean): void {
    const pads = this.assign(readPads());
    this.viewDown = !!pads[0]?.buttons[8]?.pressed;
    this.viewEdge = false;
    for (const side of [0, 1] as const) {
      const pad = pads[side], held = this.chords[side];
      held.clear();
      this.blockedAxes[side] = 0;
      if (!pad?.connected) continue;
      pad.buttons.forEach((button, index) => {
        if (button.pressed && !(preserveDirections && ((BUTTON_BITS[index] ?? 0) & DIRECTIONS))) held.set(index, 0);
      });
      if (!preserveDirections) this.blockedAxes[side] = axisDirections(pad);
    }
  }

  /** 读取当前两名玩家的位图 */
  snapshot(modes?: ControlModes): { p1: number; p2: number } {
    const pads = this.assign(readPads());
    const view = !!pads[0]?.connected && !!pads[0]?.buttons[8]?.pressed;
    this.viewEdge = view && !this.viewDown;
    this.viewDown = view;
    const read = (side: 0 | 1) => {
      const pad = pads[side], held = this.chords[side];
      if (!pad?.connected) { held.clear(); this.blockedAxes[side] = 0; return 0; }
      const axes = axisDirections(pad);
      this.blockedAxes[side] &= axes;
      return readButtons(pad, modes?.[side] === 'simple', held) | (axes & ~this.blockedAxes[side]);
    };
    return { p1: read(0), p2: read(1) };
  }
}

function readButtons(pad: Gamepad, simple: boolean, chords: Map<number, number>): number {
  let bits = 0;
  const shifted = simple && !!pad.buttons[7]?.pressed;
  for (const index of chords.keys()) if (!pad.buttons[index]?.pressed) chords.delete(index);
  pad.buttons.forEach((b, i) => {
    if (!b.pressed) return;
    // Bind on the face-button edge. Holding a punch across RT never becomes a skill.
    if (!chords.has(i)) {
      const slot = shifted ? PAD_SKILLS.findIndex(index => index === i) : -1;
      chords.set(i, slot >= 0 ? SKILL_BUTTONS[slot]! : BUTTON_BITS[i] ?? 0);
    }
    const binding = chords.get(i)!;
    if (!shifted && SKILL_BUTTONS.some(skill => skill === binding)) chords.set(i, 0);
    else bits |= binding;
  });
  return bits;
}

function axisDirections(pad: Gamepad): number {
  let bits = 0;
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  if (ax < -DEADZONE) bits |= Btn.Left;
  else if (ax > DEADZONE) bits |= Btn.Right;
  if (ay < -DEADZONE) bits |= Btn.Up;
  else if (ay > DEADZONE) bits |= Btn.Down;
  return bits;
}
