import type { ControlModes, InputFrame } from '@core/index';
import { sfx } from '../audio/Sfx';
import { GamepadInput, PAD_HINTS } from './gamepad';
import { availableAwakeningBindings, loadAwakeningBindings, saveAwakeningBindings, type AwakeningBindings } from './awakening';
import { isBrowserShortcut, KeyboardInput } from './keyboard';
import { loadControlModes, loadKeyConfig, muteShortcutAvailable, saveControlModes, saveKeyConfig, type KeyConfig } from './keymap';

/**
 * 输入总线：键盘 + 手柄按位或，全局单例（跨场景保留监听与键位）。
 * 场景每逻辑帧调用 snapshot()。菜单用 edges() 取"刚按下"。
 */
export class InputHub {
  readonly keyboard: KeyboardInput;
  readonly gamepad = new GamepadInput();
  private config: KeyConfig;
  private awakening: AwakeningBindings;
  private checkedAwakening: AwakeningBindings | null = null;
  private modes: ControlModes;
  private matchModes: ControlModes | null = null;
  private profiles: Record<'classic' | 'simple', KeyConfig>;
  private prev: InputFrame = { p1: 0, p2: 0 };
  private hints?: KeyConfig;
  private lastPad: InputFrame = { p1: 0, p2: 0 };
  private lastKeys: InputFrame = { p1: 0, p2: 0 };

  constructor() {
    this.modes = loadControlModes();
    this.profiles = { classic: loadKeyConfig(), simple: loadKeyConfig(['simple', 'simple']) };
    this.config = this.keyConfigFor(this.modes);
    this.awakening = loadAwakeningBindings(this.config);
    this.keyboard = new KeyboardInput(this.config);
    // 第一次用户手势解锁音频；M 键静音
    const unlock = () => sfx().unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && !isBrowserShortcut(e) && muteShortcutAvailable(this.config)
        && !Object.values(this.awakeningBindings).includes('KeyM')) sfx().toggleMute();
    });
  }

  get keyConfig(): KeyConfig {
    return this.config;
  }

  /** Each side follows its most recent new input, even if a stick is held on the other device. */
  get displayKeys(): KeyConfig {
    return this.hints ??= { ...this.config };
  }

  get controlModes(): ControlModes { return this.modes; }

  get awakeningBindings(): AwakeningBindings {
    return this.checkedAwakening ??= Object.freeze(availableAwakeningBindings(this.awakening, this.config));
  }
  get awakeningPreferences(): AwakeningBindings { return { ...this.awakening }; }

  setAwakeningBindings(bindings: AwakeningBindings, modes: ControlModes = this.modes): { saved: boolean; conflicts: string[] } {
    const result = saveAwakeningBindings(bindings, this.keyConfigFor(modes));
    if (result.conflicts.length === 0) {
      this.awakening = { ...bindings };
      this.checkedAwakening = null;
      this.keyboard.setAwakeningBindings(bindings, this.config);
    }
    return result;
  }

  keyConfigFor(modes: ControlModes): KeyConfig {
    return { p1: { ...this.profiles[modes[0]].p1 }, p2: { ...this.profiles[modes[1]].p2 } };
  }

  setControlModes(modes: ControlModes): void {
    this.modes = [...modes];
    saveControlModes(this.modes);
    this.refreshConfig();
  }

  useMatchControls(modes: ControlModes | null): void {
    this.matchModes = modes ? [...modes] : null;
    this.refreshConfig();
  }

  setKeyConfig(cfg: KeyConfig, modes: ControlModes = this.modes): void {
    this.profiles[modes[0]].p1 = { ...cfg.p1 };
    this.profiles[modes[1]].p2 = { ...cfg.p2 };
    saveKeyConfig(cfg, modes);
    this.refreshConfig();
  }

  private refreshConfig(): void {
    this.config = this.keyConfigFor(this.matchModes ?? this.modes);
    this.checkedAwakening = null;
    if (this.hints) {
      if (this.hints.p1 !== PAD_HINTS) this.hints.p1 = this.config.p1;
      if (this.hints.p2 !== PAD_HINTS) this.hints.p2 = this.config.p2;
    }
    this.keyboard.setConfig(this.config);
    this.keyboard.setAwakeningBindings(this.awakening, this.config);
  }

  snapshot(): InputFrame {
    const k = this.keyboard.snapshot();
    const g = this.gamepad.snapshot(this.matchModes ?? this.modes);
    const hints = this.displayKeys;
    if (k.p1 & ~this.lastKeys.p1 || k.repressed?.[0]) hints.p1 = this.config.p1;
    else if (g.p1 & ~this.lastPad.p1 || this.gamepad.viewPressed) hints.p1 = PAD_HINTS;
    if (k.p2 & ~this.lastKeys.p2 || k.repressed?.[1]) hints.p2 = this.config.p2;
    else if (g.p2 & ~this.lastPad.p2) hints.p2 = PAD_HINTS;
    this.lastKeys = k;
    this.lastPad = g;
    const cur: InputFrame = { ...k, p1: k.p1 | g.p1, p2: k.p2 | g.p2 };
    this.prev = cur;
    return cur;
  }

  /**
   * 菜单用：返回本次快照相对上次的"刚按下"位。
   * 注意每帧只能调用一次（内部会推进 prev）。
   */
  edges(): InputFrame {
    const before = this.prev;
    const cur = this.snapshot();
    return { p1: (cur.p1 & ~before.p1) | (cur.repressed?.[0] ?? 0), p2: (cur.p2 & ~before.p2) | (cur.repressed?.[1] ?? 0) };
  }

  /** 场景切换时清空锁存，避免上一个界面的确认键漏到下一个界面 */
  flush(preserveDirections = false): void {
    this.keyboard.clear(preserveDirections);
    this.gamepad.clear(preserveDirections);
    this.snapshot();
  }
}

let hub: InputHub | null = null;
export function getInputHub(): InputHub {
  hub ??= new InputHub();
  return hub;
}
