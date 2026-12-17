import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Btn, FightSim } from '../../src/core';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { KeyboardInput } from '../../src/input/keyboard';
import { InputHub } from '../../src/input/InputHub';
import { GamepadInput } from '../../src/input/gamepad';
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
