import { afterEach, describe, expect, it, vi } from 'vitest';

type Motion = typeof import('../../src/render/motionPrefs');

const KEY = 'opf.motion.v1';

function browser(options: { stored?: string; system?: boolean } = {}) {
  const values = new Map<string, string>();
  if (options.stored !== undefined) values.set(KEY, options.stored);
  const listeners: (() => void)[] = [];
  const media = {
    matches: options.system ?? false,
    addEventListener: (_type: string, listener: () => void) => {
      listeners.push(listener);
    },
  };
  let reads = 0;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      reads++;
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  });
  vi.stubGlobal('matchMedia', () => media);
  return {
    values,
    reads: () => reads,
    systemChanged: (matches: boolean) => {
      media.matches = matches;
      for (const listener of listeners) listener();
    },
  };
}

async function load(): Promise<Motion> {
  vi.resetModules();
  return import('../../src/render/motionPrefs');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('环境动效开关', () => {
  it('没有保存过时跟随系统', async () => {
    browser({ system: false });
    const calm = await load();
    expect(calm.motionPreference()).toBe('system');
    expect(calm.reducedMotion()).toBe(false);

    browser({ system: true });
    const still = await load();
    expect(still.motionPreference()).toBe('system');
    expect(still.reducedMotion()).toBe(true);
  });

  it('保存过的开或关优先于系统设置', async () => {
    browser({ stored: 'full', system: true });
    const on = await load();
    expect(on.motionPreference()).toBe('full');
    expect(on.reducedMotion()).toBe(false);

    browser({ stored: 'reduced', system: false });
    const off = await load();
    expect(off.motionPreference()).toBe('reduced');
    expect(off.reducedMotion()).toBe(true);
  });

  it('认不出的存储值按跟随系统处理', async () => {
    const motion = await load();
    const junk: readonly unknown[] = ['', 'REDUCED', 'Full', 'system', 'on', 'true', '0', 0, 1, true, null, undefined, {}, ['full']];
    for (const value of junk) {
      expect(motion.parseMotion(value)).toBe('system');
    }
    expect(motion.parseMotion('full')).toBe('full');
    expect(motion.parseMotion('reduced')).toBe('reduced');

    browser({ stored: 'REDUCED', system: true });
    const loaded = await load();
    expect(loaded.motionPreference()).toBe('system');
    expect(loaded.reducedMotion()).toBe(true);
  });

  it('切换立即生效并写入存储；回到跟随系统时清掉存储', async () => {
    const page = browser({ system: true });
    const motion = await load();
    motion.setMotionPreference('full');
    expect(motion.reducedMotion()).toBe(false);
    expect(page.values.get(KEY)).toBe('full');
    motion.setMotionPreference('reduced');
    expect(motion.reducedMotion()).toBe(true);
    expect(page.values.get(KEY)).toBe('reduced');
    motion.setMotionPreference('system');
    expect(motion.motionPreference()).toBe('system');
    expect(page.values.has(KEY)).toBe(false);
    expect(motion.reducedMotion()).toBe(true);
  });

  it('保存的选择下次打开还在', async () => {
    const page = browser();
    const first = await load();
    first.setMotionPreference('reduced');
    const second = await load();
    expect(second.motionPreference()).toBe('reduced');
    expect(second.reducedMotion()).toBe(true);
    expect(page.values.get(KEY)).toBe('reduced');
  });

  it('原有的 setReducedMotion 照旧可用', async () => {
    const page = browser();
    const motion = await load();
    motion.setReducedMotion(true);
    expect(motion.reducedMotion()).toBe(true);
    expect(motion.motionPreference()).toBe('reduced');
    expect(page.values.get(KEY)).toBe('reduced');
    motion.setReducedMotion(false);
    expect(motion.reducedMotion()).toBe(false);
    expect(motion.motionPreference()).toBe('full');
    expect(page.values.get(KEY)).toBe('full');
  });

  it('跟随系统时，系统设置中途变化，下一次读取就跟上', async () => {
    const page = browser({ system: false });
    const motion = await load();
    expect(motion.reducedMotion()).toBe(false);
    page.systemChanged(true);
    expect(motion.reducedMotion()).toBe(true);
    page.systemChanged(false);
    expect(motion.reducedMotion()).toBe(false);
  });

  it('明确选了开或关之后，不再受系统设置影响', async () => {
    const page = browser({ system: false });
    const motion = await load();
    expect(motion.reducedMotion()).toBe(false);
    motion.setMotionPreference('full');
    page.systemChanged(true);
    expect(motion.reducedMotion()).toBe(false);
    motion.setMotionPreference('reduced');
    page.systemChanged(false);
    expect(motion.reducedMotion()).toBe(true);
  });

  it('答案有缓存：每帧询问不会反复读存储', async () => {
    const page = browser({ stored: 'reduced' });
    const motion = await load();
    for (let frame = 0; frame < 600; frame++) {
      expect(motion.reducedMotion()).toBe(true);
    }
    expect(page.reads()).toBe(1);
  });

  it('存储和系统查询都抛错时，本次会话仍然可用', async () => {
    const denied = (): never => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied });
    vi.stubGlobal('matchMedia', denied);
    const motion = await load();
    expect(motion.motionPreference()).toBe('system');
    expect(motion.reducedMotion()).toBe(false);
    expect(() => motion.setMotionPreference('reduced')).not.toThrow();
    expect(motion.reducedMotion()).toBe(true);
    expect(() => motion.setMotionPreference('system')).not.toThrow();
    expect(motion.reducedMotion()).toBe(false);
  });

  it('不在浏览器里，或系统查询不支持监听时，也不报错', async () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('matchMedia', undefined);
    const bare = await load();
    expect(bare.motionPreference()).toBe('system');
    expect(bare.reducedMotion()).toBe(false);

    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const old = await load();
    expect(old.reducedMotion()).toBe(true);
  });

  it('三态按固定顺序循环', async () => {
    const motion = await load();
    expect(motion.cycleMotionPreference('system', 1)).toBe('full');
    expect(motion.cycleMotionPreference('full', 1)).toBe('reduced');
    expect(motion.cycleMotionPreference('reduced', 1)).toBe('system');
    expect(motion.cycleMotionPreference('system', -1)).toBe('reduced');
    expect(motion.cycleMotionPreference('reduced', -1)).toBe('full');
    expect(motion.cycleMotionPreference('full', -1)).toBe('system');
    for (const start of ['system', 'full', 'reduced'] as const) {
      expect(motion.cycleMotionPreference(motion.cycleMotionPreference(start, 1), -1)).toBe(start);
    }
  });
});
