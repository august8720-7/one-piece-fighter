import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import type Phaser from 'phaser';
import type { ArenaId } from '../../src/render/stage/arenaJourney';

type Art = typeof import('../../src/render/stage/arenaArt');

const PAINTED: readonly ArenaId[] = ['jetty', 'belfry', 'maple', 'aurora', 'forge', 'tempest'];
const FULL = { art: 'anime', scope: 'full' } as const;

/** Stands in for the browser image: the test decides when, and whether, it arrives. */
class FakeImage {
  static made: FakeImage[] = [];
  decoding = '';
  src = '';
  naturalWidth = 1672;
  naturalHeight = 941;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeImage.made.push(this);
  }
}

function stage(loaded: readonly string[] = []) {
  const keys = new Set(loaded);
  const removed: string[] = [];
  const added: string[] = [];
  const notes = new Map<string, unknown>();
  const scene = {
    textures: {
      exists: (key: string) => keys.has(key),
      remove: (key: string) => {
        keys.delete(key);
        removed.push(key);
      },
      addImage: (key: string) => {
        keys.add(key);
        added.push(key);
        return {};
      },
    },
    registry: {
      set: (key: string, value: unknown) => {
        notes.set(key, value);
      },
    },
  } as unknown as Phaser.Scene;
  return { scene, keys, removed, added, notes };
}

let art: Art;

beforeEach(async () => {
  vi.resetModules();
  FakeImage.made = [];
  vi.stubGlobal('Image', FakeImage);
  art = await import('../../src/render/stage/arenaArt');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('原画登记', () => {
  it('六幅新图各登记一个地址，旧舞台不走这条加载', () => {
    expect(Object.keys(art.ARENA_ART).sort()).toEqual([...PAINTED].sort());
    const urls = PAINTED.map((id) => art.arenaUrl(id));
    for (const url of urls) {
      expect(typeof url).toBe('string');
      expect(String(url).length).toBeGreaterThan(0);
    }
    expect(new Set(urls).size).toBe(PAINTED.length);
    expect(art.arenaUrl('marineford')).toBeUndefined();
  });

  it('原画文件就在约定的位置', () => {
    for (const id of PAINTED) {
      expect(existsSync(`assets-src/arenas/${id}.webp`)).toBe(true);
    }
  });

  it('纹理键互不相同，就绪判断只认已经装入的原画', () => {
    const keys = [...PAINTED, 'marineford' as const].map((id) => art.arenaKey(id));
    expect(new Set(keys).size).toBe(7);
    const { scene } = stage([art.arenaKey('forge')]);
    expect(art.arenaReady(scene, 'forge')).toBe(true);
    expect(art.arenaReady(scene, 'jetty')).toBe(false);
    expect(art.arenaReady(scene, 'marineford')).toBe(false);
    expect(art.arenaReady({} as Phaser.Scene, 'forge')).toBe(false);
  });
});

describe('settleWithin：等待有上限', () => {
  it('先完成的结果原样返回', async () => {
    await expect(art.settleWithin(Promise.resolve('ready'), 50, 'timeout')).resolves.toBe('ready');
  });

  it('失败不向外抛，按回退值处理', async () => {
    await expect(art.settleWithin(Promise.reject(new Error('boom')), 50, 'timeout')).resolves.toBe('timeout');
  });

  it('到了时限立即放行，迟到的结果不再改写', async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const slow = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const seen: string[] = [];
    const result = art.settleWithin(slow, 2500, 'timeout').then((value) => {
      seen.push(value);
    });
    await vi.advanceTimersByTimeAsync(2499);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(seen).toEqual(['timeout']);
    finish('ready');
    await Promise.resolve();
    expect(seen).toEqual(['timeout']);
  });

  it('按时完成后不留计时器', async () => {
    vi.useFakeTimers();
    await art.settleWithin(Promise.resolve(1), 2500, 0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('prepareArena：只加载当前一场，失败不卡比赛', () => {
  it('只加载当前这一场，并释放其他场地的原画', async () => {
    const { scene, removed, added, notes } = stage([art.arenaKey('jetty'), art.arenaKey('forge'), 'marineford-backdrop']);
    const work = art.prepareArena(scene, { ...FULL, mode: 'versus', arena: 'aurora' });
    expect([...removed].sort()).toEqual([art.arenaKey('forge'), art.arenaKey('jetty')]);
    expect(FakeImage.made).toHaveLength(1);
    expect(FakeImage.made[0]!.src).toBe(art.arenaUrl('aurora'));
    expect(added).toEqual([]);
    expect(work).not.toBeNull();
    FakeImage.made[0]!.onload?.();
    await work;
    expect(added).toEqual([art.arenaKey('aurora')]);
    expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: 'aurora', state: 'ready' });
    expect(art.arenaReady(scene, 'aurora')).toBe(true);
  });

  it('原画已经在内存里时不重复加载，也不用等', () => {
    const { scene, removed } = stage([art.arenaKey('aurora')]);
    expect(art.prepareArena(scene, { ...FULL, arena: 'aurora' })).toBeNull();
    expect(FakeImage.made).toHaveLength(0);
    expect(removed).toEqual([]);
  });

  it('旧舞台、旧版画风和动作样板不加载新原画，并放掉用不上的那幅', () => {
    const requests = [
      { ...FULL, arena: 'marineford' },
      { art: 'legacy', scope: 'full', arena: 'forge' },
      { art: 'anime', scope: 'sample', arena: 'forge' },
    ];
    for (const request of requests) {
      const { scene, removed } = stage([art.arenaKey('forge')]);
      expect(art.prepareArena(scene, request)).toBeNull();
      expect(removed).toEqual([art.arenaKey('forge')]);
    }
    expect(FakeImage.made).toHaveLength(0);
  });

  it('连战按进度取图，不看自由模式的选择', () => {
    const { scene } = stage();
    expect(art.prepareArena(scene, { ...FULL, mode: 'cpu', portRun: { wins: 4 }, arena: 'jetty' })).not.toBeNull();
    expect(FakeImage.made).toHaveLength(1);
    expect(FakeImage.made[0]!.src).toBe(art.arenaUrl('forge'));
  });

  it('加载失败不抛错，比赛照常开始', async () => {
    const { scene, added, notes } = stage();
    const work = art.prepareArena(scene, { ...FULL, arena: 'maple' });
    FakeImage.made[0]!.onerror?.();
    await expect(work).resolves.toBeUndefined();
    expect(added).toEqual([]);
    expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: 'maple', state: 'failed' });
    expect(art.arenaReady(scene, 'maple')).toBe(false);
  });

  it('画幅不对或空的图不上场', async () => {
    const cases = [
      { arena: 'maple', width: 1024, height: 1024, state: 'ratio' },
      { arena: 'belfry', width: 0, height: 0, state: 'empty' },
    ] as const;
    for (const [index, entry] of cases.entries()) {
      const { scene, added, notes } = stage();
      const work = art.prepareArena(scene, { ...FULL, arena: entry.arena });
      const image = FakeImage.made[index]!;
      image.naturalWidth = entry.width;
      image.naturalHeight = entry.height;
      image.onload?.();
      await work;
      expect(added).toEqual([]);
      expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: entry.arena, state: entry.state });
    }
  });

  it('装入纹理时出错也只是回退', async () => {
    const { scene, notes } = stage();
    Reflect.set(scene.textures, 'addImage', () => {
      throw new Error('context lost');
    });
    const work = art.prepareArena(scene, { ...FULL, arena: 'belfry' });
    FakeImage.made[0]!.onload?.();
    await expect(work).resolves.toBeUndefined();
    expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: 'belfry', state: 'failed' });
  });

  it('人物加载很久也不挤掉场地的最终等待时间', async () => {
    vi.useFakeTimers();
    const { scene, notes } = stage();
    const wait = art.beginArena(scene, { ...FULL, arena: 'tempest' })!;
    await vi.advanceTimersByTimeAsync(9000);
    expect(notes.get(art.ARENA_LOAD)).toBeUndefined();
    const ready = wait();
    await vi.advanceTimersByTimeAsync(2400);
    FakeImage.made[0]!.onload?.();
    await ready;
    expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: 'tempest', state: 'ready' });
  });

  it('迟迟不来的图在宽限期后放行，之后到了就留给下一场', async () => {
    vi.useFakeTimers();
    const { scene, added, notes } = stage();
    const entered: string[] = [];
    const work = art.prepareArena(scene, { ...FULL, arena: 'tempest' })!.then(() => {
      entered.push('fight');
    });
    await vi.advanceTimersByTimeAsync(2499);
    expect(entered).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await work;
    expect(entered).toEqual(['fight']);
    expect(notes.get(art.ARENA_LOAD)).toEqual({ arena: 'tempest', state: 'timeout' });
    expect(added).toEqual([]);
    FakeImage.made[0]!.onload?.();
    expect(added).toEqual([art.arenaKey('tempest')]);
    expect(art.prepareArena(scene, { ...FULL, arena: 'tempest' })).toBeNull();
  });

  it('玩家已经换了场地时，迟到的旧图被丢弃', async () => {
    const { scene, added } = stage();
    const first = art.prepareArena(scene, { ...FULL, arena: 'aurora' });
    const second = art.prepareArena(scene, { ...FULL, arena: 'forge' });
    expect(FakeImage.made.map((image) => image.src)).toEqual([art.arenaUrl('aurora'), art.arenaUrl('forge')]);
    FakeImage.made[0]!.onload?.();
    await first;
    expect(added).toEqual([]);
    FakeImage.made[1]!.onload?.();
    await second;
    expect(added).toEqual([art.arenaKey('forge')]);
  });

  it('同一幅图同时被要两次时只下载一次', async () => {
    const { scene, added } = stage();
    const first = art.prepareArena(scene, { ...FULL, arena: 'jetty' });
    const second = art.prepareArena(scene, { ...FULL, arena: 'jetty' });
    expect(FakeImage.made).toHaveLength(1);
    FakeImage.made[0]!.onload?.();
    await Promise.all([first, second]);
    expect(added).toEqual([art.arenaKey('jetty')]);
  });

  it('场景没有纹理管理器、或环境不能解码图片时安全跳过', () => {
    expect(art.prepareArena({} as Phaser.Scene, { ...FULL, arena: 'forge' })).toBeNull();
    vi.stubGlobal('Image', undefined);
    const { scene } = stage();
    expect(art.prepareArena(scene, { ...FULL, arena: 'forge' })).toBeNull();
    expect(FakeImage.made).toHaveLength(0);
  });
});
