import { Btn, type InputFrame } from '@core/index';
import { loadKeyConfig, toKeyMap, type KeyConfig } from './keymap';
import { availableAwakeningBindings, loadAwakeningBindings, type AwakeningBindings } from './awakening';

/**
 * 监听 window 键盘事件，维护两名玩家当前按下的位图。
 * 渲染层每逻辑帧调用 snapshot() 取一次。
 *
 * 锁存（latch）：一次按下-松开若发生在两次 snapshot 之间（短于一逻辑帧），
 * 仍必须在下一次 snapshot 中出现一帧，否则轻点会被吞（AGENTS.md 硬约束 8）。
 */
export class KeyboardInput {
  private held: [number, number] = [0, 0];
  private latched: [number, number] = [0, 0];
  private readonly keys = new Map<string, readonly [number, number]>();
  private previous: InputFrame = { p1: 0, p2: 0 };
  private maps: [Record<string, number>, Record<string, number>];
  private awakening: AwakeningBindings;
  /** 最近一次按下的键（键位设置界面用） */
  private lastCode: string | null = null;
  private readonly onDown: (e: KeyboardEvent) => void;
  private readonly onUp: (e: KeyboardEvent) => void;
  private readonly onBlur: () => void;

  constructor(cfg: KeyConfig = loadKeyConfig()) {
    this.maps = [toKeyMap(cfg.p1), toKeyMap(cfg.p2)];
    this.awakening = loadAwakeningBindings(cfg);
    this.onDown = this.onKey(true);
    this.onUp = this.onKey(false);
    this.onBlur = () => this.clear();
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  setConfig(cfg: KeyConfig): void {
    this.maps = [toKeyMap(cfg.p1), toKeyMap(cfg.p2)];
    this.awakening = availableAwakeningBindings(this.awakening, cfg);
    this.clear();
  }

  setAwakeningBindings(bindings: AwakeningBindings, cfg: KeyConfig): void {
    this.awakening = availableAwakeningBindings(bindings, cfg);
    this.clear();
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
  }

  clear(): void {
    this.keys.clear();
    this.previous = { p1: 0, p2: 0 };
    this.held = [0, 0];
    this.latched = [0, 0];
  }

  private onKey(down: boolean) {
    return (e: KeyboardEvent): void => {
      // repeat 只表示键还按着，不能再写 held/latch。
      // 否则场景 flush 清掉按住的确认键后，下一次 repeat 会立刻再点一次（标题进菜单直接选中对战）。
      if (down && e.repeat) return;
      if (down) this.lastCode = e.code;
      const b1 = this.maps[0][e.code];
      const b2 = this.maps[1][e.code];
      // Start：Enter → P1，NumpadEnter → P2
      const s1 = e.code === 'Enter' ? Btn.Start : 0;
      const s2 = e.code === 'NumpadEnter' ? Btn.Start : 0;
      const bits1 = (b1 ?? 0) | s1 | (e.code === this.awakening.p1 ? Btn.Awakening : 0);
      const bits2 = (b2 ?? 0) | s2 | (e.code === this.awakening.p2 ? Btn.Awakening : 0);
      if (!bits1 && !bits2) return;
      e.preventDefault();
      if (down) {
        if (this.keys.has(e.code)) return;
        this.keys.set(e.code, [bits1, bits2]);
        this.latched[0] |= bits1 & ~this.held[0];
        this.latched[1] |= bits2 & ~this.held[1];
        this.held[0] |= bits1;
        this.held[1] |= bits2;
      } else if (this.keys.delete(e.code)) {
        // A+B and C+D have dedicated bindings. Releasing one must not release another held key.
        this.held = [0, 0];
        for (const [p1, p2] of this.keys.values()) {
          this.held[0] |= p1;
          this.held[1] |= p2;
        }
      }
    };
  }

  snapshot(): InputFrame {
    const p1 = this.held[0] | this.latched[0];
    const p2 = this.held[1] | this.latched[1];
    const a = this.latched[0] & this.previous.p1, b = this.latched[1] & this.previous.p2;
    this.latched = [0, 0];
    this.previous = a || b ? { p1, p2, repressed: [a, b] } : { p1, p2 };
    return this.previous;
  }

  /** 取走最近按下的键 code（一次性），键位设置界面用 */
  takeLastCode(): string | null {
    const c = this.lastCode;
    this.lastCode = null;
    return c;
  }
}
