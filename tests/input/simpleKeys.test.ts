import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Btn, FightSim } from '../../src/core';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { KeyboardInput } from '../../src/input/keyboard';
import { InputHub } from '../../src/input/InputHub';
import { GamepadInput, PAD_HINTS } from '../../src/input/gamepad';
import { captureTrainingInput } from '../../src/input/trainingBuffer';
import { DEFAULT_SIMPLE_P1, P2_SIMPLE_NO_NUMPAD, defaultKeyConfig, isReservedKey, keyConflicts, loadControlModes, loadKeyConfig, saveControlModes, saveKeyConfig } from '../../src/input/keymap';

vi.mock('../../src/audio/Sfx', () => ({ sfx: () => ({ unlock: vi.fn(), toggleMute: vi.fn() }) }));
let surface: EventTarget;
let saved: Map<string, string>;
function key(code: string, down: boolean, repeat = false) {
  const event = new Event(down ? 'keydown' : 'keyup', { cancelable: true });
  Object.assign(event, { code, repeat });
  surface.dispatchEvent(event);
}
beforeEach(() => {
  surface = new EventTarget(); saved = new Map();
  vi.stubGlobal('window', surface);
  vi.stubGlobal('localStorage', { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, value: string) => saved.set(name, value) });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('simple keyboard bindings', () => {
  it('keeps device legends per player, without leaking View into an attack, a new menu or a held keyboard action', () => {
    const pads = [0, 1].map(() => ({ connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const hub = new InputHub();
    const button = (side: number, index: number, pressed: boolean) => {
      pads[side]!.buttons[index]!.pressed = pressed;
      return hub.snapshot();
    };
    expect(hub.displayKeys.p1).toBe(hub.keyConfig.p1);
    expect(button(0, 8, true).p1).toBe(0);
    expect(hub.gamepad.viewPressed).toBe(true);
    expect(hub.displayKeys.p1).toBe(PAD_HINTS);
    expect(hub.displayKeys.p2).toBe(hub.keyConfig.p2);
    hub.flush();
    expect(hub.gamepad.viewPressed).toBe(false);
    button(0, 8, false);
    expect(button(1, 2, true).p2).toBe(Btn.A);
    expect(hub.displayKeys.p2).toBe(PAD_HINTS);
    key('KeyD', true); hub.snapshot();
    expect(hub.displayKeys.p1).toBe(hub.keyConfig.p1);
    expect(button(0, 3, true).p1).toBe(Btn.Right | Btn.C);
    hub.snapshot();
    expect(hub.displayKeys.p1).toBe(PAD_HINTS);
    expect(hub.keyConfig.p1.C).toBe('KeyU');
    expect(PAD_HINTS.Skill2).toBe('RT+A');
    expect(PAD_HINTS.Skill8).toBe('RT+RS');
    key('KeyD', false); hub.keyboard.destroy();
  });
  it('preserves working bindings when a corrupt save contains reserved keys and unbounded labels', () => {
    const defaults = defaultKeyConfig();
    saved.set('opf.keys.v1', JSON.stringify({ p1: {
      Left: 'Enter', Right: 'Escape', Up: 'A'.repeat(8000), A: 'KeyH', B: 'constructor', C: 'F12',
    } }));
    expect(loadKeyConfig().p1).toEqual({ ...defaults.p1, A: 'KeyH' });
  });

  it('ignores browser shortcuts but still accepts a release with a modifier and a bound Ctrl key', () => {
    const config = defaultKeyConfig();
    config.p1.C = 'ControlRight';
    const input = new KeyboardInput(config);
    const send = (code: string, type: string, modifier: string) => {
      const event = Object.assign(new Event(type, { cancelable: true }), { code, [modifier]: true });
      surface.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(send('Enter', 'keydown', 'altKey')).toBe(false);
    expect(send('KeyD', 'keydown', 'metaKey')).toBe(false);
    expect(send('KeyW', 'keydown', 'ctrlKey')).toBe(false);
    expect(input.snapshot().p1).toBe(0);
    key('KeyD', true);
    expect(input.snapshot().p1).toBe(Btn.Right);
    send('KeyD', 'keyup', 'altKey');
    expect(input.snapshot().p1).toBe(0);
    send('ControlRight', 'keydown', 'ctrlKey');
    expect(input.snapshot().p1).toBe(Btn.C);
    input.destroy();
  });

  it('drops held and pending keys on a hidden tab even without blur', () => {
    const page = Object.assign(new EventTarget(), { hidden: true });
    vi.stubGlobal('document', page);
    const input = new KeyboardInput();
    key('KeyD', true);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(input.snapshot().p1).toBe(0);
    expect(input.takeLastCode()).toBeNull();
    input.destroy();
  });

  it('keeps keyboard play available when gamepad permission is denied', () => {
    const getGamepads = vi.fn(() => { throw new DOMException('blocked', 'SecurityError'); });
    vi.stubGlobal('navigator', { getGamepads });
    const hub = new InputHub();
    hub.flush();
    key('Enter', true); key('Enter', false);
    expect(hub.edges().p1).toBe(Btn.Start);
    expect(hub.gamepad.connected).toBe(false);
    expect(hub.snapshot().p1).toBe(0);
    expect(getGamepads).toHaveBeenCalledTimes(1);
    hub.keyboard.destroy();
  });

  it('requires a fresh controller press after a menu, without swallowing overlapping buttons', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
    const pad = { connected: true, buttons, axes: [1, 0] };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    const hub = new InputHub();
    buttons[9]!.pressed = buttons[2]!.pressed = true;
    hub.flush(true);
    expect(hub.snapshot().p1).toBe(Btn.Right);
    buttons[4]!.pressed = true;
    expect(hub.edges().p1).toBe(Btn.A | Btn.B);
    buttons[4]!.pressed = buttons[2]!.pressed = buttons[9]!.pressed = false;
    expect(hub.snapshot().p1).toBe(Btn.Right);
    buttons[9]!.pressed = true;
    expect(hub.edges().p1).toBe(Btn.Start);
    hub.keyboard.destroy();
  });

  it('does not carry an RT chord across a control profile change', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
    const pad = { connected: true, buttons, axes: [0, 0] };
    vi.stubGlobal('navigator', { getGamepads: () => [null, pad] });
    const hub = new InputHub();
    hub.useMatchControls(['classic', 'simple']);
    buttons[7]!.pressed = buttons[6]!.pressed = true;
    expect(hub.snapshot().p2).toBe(Btn.Skill9);
    hub.useMatchControls(['classic', 'classic']);
    hub.flush();
    buttons[7]!.pressed = false;
    expect(hub.snapshot().p2).toBe(0);
    buttons[6]!.pressed = false;
    hub.snapshot();
    buttons[6]!.pressed = true;
    expect(hub.snapshot().p2).toBe(Btn.Awakening);
    hub.keyboard.destroy();
  });
  it.each([['KeyJ', 'KeyL', Btn.A, Btn.B], ['KeyU', 'KeyO', Btn.C, Btn.D]] as const)(
    'keeps %s held after releasing its overlapping shortcut %s', (single, shortcut, a, b) => {
      const input = new KeyboardInput();
      key(single, true);
      expect(input.snapshot().p1).toBe(a);
      key(shortcut, true);
      expect(input.snapshot()).toEqual({ p1: a | b, p2: 0 });
      key(shortcut, false);
      expect(input.snapshot().p1).toBe(a);
      key(single, false);
      expect(input.snapshot().p1).toBe(0);
      input.destroy();
    },
  );

  it('preserves a second physical press through combat and slow motion without auto-repeat', () => {
    const hub = new InputHub();
    hub.useMatchControls(['simple', 'classic']);
    const sim = new FightSim({ p1: luffyDef, p2: akainuDef, controlModes: ['simple', 'classic'], introFrames: 0 });
    key('KeyQ', true);
    const first = hub.snapshot();
    sim.step(first);
    const frame = sim.skillFeedback[0]!.frame;
    key('KeyQ', true, true);
    sim.step(hub.snapshot());
    expect(sim.skillFeedback[0]!.frame).toBe(frame);
    key('KeyQ', false); key('KeyQ', true); key('KeyQ', false);
    const tap = hub.snapshot();
    expect(tap.repressed).toEqual([Btn.Skill1, 0]);
    const saved = captureTrainingInput({ p1: 0, p2: 0 }, first, tap);
    sim.step(captureTrainingInput(saved, tap, hub.snapshot()));
    expect(sim.skillFeedback[0]!.frame).toBe(frame + 2);
    expect(hub.snapshot()).toEqual({ p1: 0, p2: 0 });
    hub.keyboard.destroy();
  });

  it('delivers consecutive menu taps, but a held direction does not scroll repeatedly', () => {
    const hub = new InputHub();
    key('KeyS', true);
    expect(hub.edges().p1).toBe(Btn.Down);
    key('KeyS', false); key('KeyS', true);
    expect(hub.edges().p1).toBe(Btn.Down);
    expect(hub.edges().p1).toBe(0);
    hub.flush();
    expect(hub.edges().p1).toBe(0);
    hub.keyboard.destroy();
  });

  it('recovers a single-player controller on a sparse device list and leaves the second seat intact in versus', () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
    const pad = { connected: true, buttons, axes: [0, 0] };
    const slots: (typeof pad | null)[] = [null, null, pad, null];
    vi.stubGlobal('navigator', { getGamepads: () => slots });
    const reader = new GamepadInput();
    reader.setSolo(true);
    expect(reader.connectedSlots).toBe(4);
    buttons[7]!.pressed = buttons[2]!.pressed = true;
    expect(reader.snapshot(['simple','classic'])).toEqual({ p1: Btn.Skill1, p2: 0 });
    slots[2] = null;
    expect(reader.connectedSlots).toBe(0);
    slots[1] = pad;
    buttons[7]!.pressed = false;
    expect(reader.snapshot().p1).toBe(Btn.A);
    expect(reader.connectedSlots).toBe(2);
    reader.setSolo(false);
    expect(reader.snapshot()).toEqual({ p1: 0, p2: 0 });
    buttons[2]!.pressed = false; reader.snapshot();
    buttons[2]!.pressed = true;
    expect(reader.snapshot()).toEqual({ p1: 0, p2: Btn.A });
  });
  it('keeps pad two on P2 after the first controller disconnects', () => {
    const pad = { connected: true, buttons: [{ pressed: true }], axes: [0, 0] };
    const slots: (typeof pad | null)[] = [pad, pad];
    vi.stubGlobal('navigator', { getGamepads: () => slots });
    const gamepad = new GamepadInput();
    expect(gamepad.snapshot()).toEqual({ p1: Btn.B, p2: Btn.B });
    slots[0] = null;
    expect(gamepad.snapshot()).toEqual({ p1: 0, p2: Btn.B });
    expect(gamepad.connected).toBe(true);
    slots[1] = null;
    expect(gamepad.connected).toBe(false);
  });

  it('both simple layouts contain every skill with no default collisions', () => {
    expect(keyConflicts(defaultKeyConfig(['simple', 'simple']))).toEqual([]);
    expect(keyConflicts({ p1: DEFAULT_SIMPLE_P1, p2: P2_SIMPLE_NO_NUMPAD })).toEqual([]);
    expect(isReservedKey('KeyF')).toBe(false);
    for (const reserved of ['Enter', 'NumpadEnter', 'Tab', 'Escape', 'F1', 'F12']) expect(isReservedKey(reserved)).toBe(true);
  });

  it('short press between snapshots is latched, long hold is not a second edge, blur releases it', () => {
    const input = new KeyboardInput(defaultKeyConfig(['simple', 'simple']));
    key('KeyQ', true); key('KeyQ', false);
    expect(input.snapshot().p1).toBe(Btn.Skill1);
    expect(input.snapshot().p1).toBe(0);
    key('KeyV', true);
    expect(input.snapshot().p1).toBe(Btn.Skill9);
    key('KeyV', true, true);
    expect(input.snapshot().p1).toBe(Btn.Skill9);
    surface.dispatchEvent(new Event('blur'));
    expect(input.snapshot()).toEqual({ p1: 0, p2: 0 });
    key('KeyV', true, true);
    expect(input.snapshot().p1).toBe(0);
    input.destroy();
  });

  it('P2 numpad and no-numpad keys emit all nine slots independently', () => {
    const input = new KeyboardInput(defaultKeyConfig(['simple', 'simple']));
    for (const [index, code] of ['Numpad7', 'Numpad8', 'Numpad9', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract', 'NumpadAdd', 'NumpadDecimal', 'Numpad0'].entries()) {
      key(code, true); key(code, false);
      expect(input.snapshot()).toEqual({ p1: 0, p2: 1 << (9 + index) }); input.snapshot();
    }
    input.setConfig({ p1: DEFAULT_SIMPLE_P1, p2: P2_SIMPLE_NO_NUMPAD });
    for (let index = 1; index <= 9; index++) {
      key(`Digit${index}`, true); key(`Digit${index}`, false);
      expect(input.snapshot().p2).toBe(1 << (8 + index)); input.snapshot();
    }
    input.destroy();
  });

  it('simple edits and defaults never overwrite classic custom keys', () => {
    const classic = defaultKeyConfig(); classic.p1.A = 'KeyH';
    saveKeyConfig(classic);
    const original = saved.get('opf.keys.v1');
    const simple = defaultKeyConfig(['simple', 'simple']); simple.p1.Skill1 = 'KeyT';
    saveKeyConfig(simple, ['simple', 'simple']);
    expect(saved.get('opf.keys.v1')).toBe(original);
    expect(loadKeyConfig().p1.A).toBe('KeyH');
    expect(loadKeyConfig(['simple', 'simple']).p1.Skill1).toBe('KeyT');
    expect(loadControlModes()).toEqual(['simple', 'simple']);
    saveControlModes(['classic', 'simple']);
    expect(loadControlModes()).toEqual(['classic', 'simple']);
  });

  it('mode preference changed in settings does not replace the current match mappings', () => {
    const hub = new InputHub();
    hub.useMatchControls(['simple', 'classic']);
    hub.setControlModes(['classic', 'simple']);
    expect(hub.controlModes).toEqual(['classic', 'simple']);
    expect(hub.keyConfig.p1.Skill1).toBe('KeyQ');
    expect(hub.keyConfig.p2.Skill1).toBeUndefined();
    hub.useMatchControls(null);
    expect(hub.keyConfig.p1.Skill1).toBeUndefined();
    expect(hub.keyConfig.p2.Skill1).toBe('Numpad7');
    hub.keyboard.destroy();
  });

  it('storage failure keeps changes available within the running game', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Unavailable'); }, setItem: () => { throw new Error('Unavailable'); } });
    const hub = new InputHub();
    const config = hub.keyConfigFor(['simple', 'simple']); config.p1.Skill1 = 'KeyT';
    hub.setKeyConfig(config, ['simple', 'simple']);
    hub.setControlModes(['classic', 'simple']); hub.setControlModes(['simple', 'simple']);
    expect(hub.keyConfig.p1.Skill1).toBe('KeyT');
    hub.keyboard.destroy();
  });
});
