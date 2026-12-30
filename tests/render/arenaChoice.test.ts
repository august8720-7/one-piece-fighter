import { describe, expect, it } from 'vitest';
import { ARENA_IDS, arenaAt, isArena } from '../../src/render/stage/arenaJourney';
import type { ArenaId } from '../../src/render/stage/arenaJourney';
import { ArenaChoice, DEFAULT_ARENA, matchArena, playableArena } from '../../src/render/stage/arenaChoice';
import type { ArenaRequest, ArenaStorage } from '../../src/render/stage/arenaChoice';

const KEY = 'opf.arena.v1';
const LEGACY: ArenaId = 'marineford';
const PAINTED: readonly ArenaId[] = ['jetty', 'belfry', 'maple', 'aurora', 'forge', 'tempest'];
const FULL = { art: 'anime', scope: 'full' } as const;
const JUNK: readonly string[] = [
  '',
  'JETTY',
  ' jetty',
  'jetty ',
  'jetty2',
  '0',
  'null',
  'undefined',
  '"jetty"',
  '{"id":"forge"}',
  '["forge"]',
  'constructor',
  '__proto__',
];

function memory(initial?: string) {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(KEY, initial);
  const writes: string[] = [];
  const storage: ArenaStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
      writes.push(`${key}=${value}`);
    },
  };
  return { storage, values, writes };
}

describe('ArenaChoice：自由模式记住的场地', () => {
  it('第一次进入从一幅新图开始', () => {
    expect(isArena(DEFAULT_ARENA)).toBe(true);
    expect(DEFAULT_ARENA).not.toBe(LEGACY);
    expect(new ArenaChoice(memory().storage).get()).toBe(DEFAULT_ARENA);
    expect(new ArenaChoice(null).get()).toBe(DEFAULT_ARENA);
  });

  it('读回上次保存的任意场地，包含旧舞台', () => {
    for (const id of ARENA_IDS) {
      expect(new ArenaChoice(memory(id).storage).get()).toBe(id);
    }
  });

  it('存储内容损坏时回到默认，不报错也不改写存储', () => {
    for (const junk of JUNK) {
      const store = memory(junk);
      expect(new ArenaChoice(store.storage).get()).toBe(DEFAULT_ARENA);
      expect(store.writes).toEqual([]);
      expect(store.values.get(KEY)).toBe(junk);
    }
  });

  it('读取返回怪值或直接抛错时同样安全', () => {
    const odd: readonly unknown[] = [42, true, {}, ['forge'], undefined];
    for (const value of odd) {
      const storage = { getItem: () => value, setItem: () => undefined } as unknown as ArenaStorage;
      expect(new ArenaChoice(storage).get()).toBe(DEFAULT_ARENA);
    }
    const broken: ArenaStorage = {
      getItem: () => {
        throw new Error('storage disabled');
      },
      setItem: () => {
        throw new Error('storage disabled');
      },
    };
    const choice = new ArenaChoice(broken);
    expect(choice.get()).toBe(DEFAULT_ARENA);
    expect(choice.set('aurora')).toBe('aurora');
    expect(choice.get()).toBe('aurora');
    expect(choice.cycle(1)).toBe('forge');
  });

  it('没有存储时，选择在本次会话里保留', () => {
    const choice = new ArenaChoice(null);
    expect(choice.set('forge')).toBe('forge');
    expect(choice.get()).toBe('forge');
    expect(choice.cycle(-1)).toBe('aurora');
  });

  it('切换后立刻保存，下次打开读到同一场地', () => {
    const store = memory();
    const choice = new ArenaChoice(store.storage);
    expect(choice.cycle(1)).toBe('belfry');
    expect(store.values.get(KEY)).toBe('belfry');
    expect(new ArenaChoice(store.storage).get()).toBe('belfry');
    expect(choice.set(LEGACY)).toBe(LEGACY);
    expect(new ArenaChoice(store.storage).get()).toBe(LEGACY);
  });

  it('朝一个方向切七次看遍全部场地并回到起点，每一步都落盘', () => {
    for (const direction of [1, -1] as const) {
      const store = memory('maple');
      const choice = new ArenaChoice(store.storage);
      const seen: ArenaId[] = [];
      for (let step = 0; step < ARENA_IDS.length; step++) {
        const next = choice.cycle(direction);
        seen.push(next);
        expect(store.values.get(KEY)).toBe(next);
      }
      expect(choice.get()).toBe('maple');
      expect(new Set(seen).size).toBe(ARENA_IDS.length);
      expect(store.writes).toHaveLength(ARENA_IDS.length);
    }
  });

  it('非法值不改变当前选择，也不写存储', () => {
    const store = memory('aurora');
    const choice = new ArenaChoice(store.storage);
    const bad: readonly unknown[] = ['void', 'AURORA', '', 3, null, undefined, {}, ['jetty']];
    for (const value of bad) {
      expect(choice.set(value)).toBe('aurora');
    }
    expect(choice.get()).toBe('aurora');
    expect(store.writes).toEqual([]);
  });

  it('验收链接指定的场地只在本次会话生效，不写回存储', () => {
    const store = memory('maple');
    const visiting = new ArenaChoice(store.storage, 'tempest');
    expect(visiting.get()).toBe('tempest');
    expect(store.writes).toEqual([]);
    expect(new ArenaChoice(store.storage).get()).toBe('maple');
    expect(visiting.cycle(1)).toBe(LEGACY);
    expect(store.values.get(KEY)).toBe(LEGACY);
  });

  it('验收链接里的坏值被忽略', () => {
    const bad: readonly unknown[] = ['TEMPEST', '', 'void', null, undefined, 42, {}];
    for (const visit of bad) {
      expect(new ArenaChoice(memory('maple').storage, visit).get()).toBe('maple');
      expect(new ArenaChoice(null, visit).get()).toBe(DEFAULT_ARENA);
    }
  });
});

describe('matchArena：这一场用哪一幅', () => {
  it('连战六战按进度锁定，指定的场地和记住的场地都不生效', () => {
    const asked: readonly unknown[] = [...ARENA_IDS, undefined, null, 'broken'];
    const remembered: readonly unknown[] = [...ARENA_IDS, undefined, 'broken', 7];
    for (let wins = 0; wins < 6; wins++) {
      for (const arena of asked) {
        for (const memo of remembered) {
          expect(matchArena({ ...FULL, mode: 'cpu', portRun: { wins }, arena }, memo)).toBe(arenaAt(wins));
        }
      }
    }
  });

  it('连战路线不重复，也不落到旧舞台', () => {
    const route = [0, 1, 2, 3, 4, 5].map((wins) => matchArena({ ...FULL, portRun: { wins } }, LEGACY));
    expect(route).toEqual(PAINTED);
  });

  it('复练同场：进度不变，反复进入都是同一幅', () => {
    for (let wins = 0; wins < 6; wins++) {
      const run = { wins };
      const first = matchArena({ ...FULL, mode: 'cpu', portRun: run }, 'jetty');
      for (const memo of ARENA_IDS) {
        expect(matchArena({ ...FULL, mode: 'cpu', portRun: run }, memo)).toBe(first);
      }
    }
  });

  it('连战进度损坏时回旧舞台，不借用玩家的选择', () => {
    const corrupt: readonly unknown[] = [-1, 6, 99, 2.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined];
    for (const wins of corrupt) {
      const request: ArenaRequest = { ...FULL, portRun: { wins: wins as number }, arena: 'aurora' };
      expect(matchArena(request, 'forge')).toBe(LEGACY);
    }
  });

  it('打完连战回到自由模式，原来的选择原样还在', () => {
    const store = memory('forge');
    const choice = new ArenaChoice(store.storage);
    expect(matchArena({ ...FULL, mode: 'cpu' }, choice.get())).toBe('forge');
    for (let wins = 0; wins < 6; wins++) {
      expect(matchArena({ ...FULL, mode: 'cpu', portRun: { wins } }, choice.get())).toBe(arenaAt(wins));
    }
    expect(store.writes).toEqual([]);
    expect(choice.get()).toBe('forge');
    expect(matchArena({ ...FULL, mode: 'cpu' }, choice.get())).toBe('forge');
  });

  it('自由模式没有指定场地时用记住的选择，重赛因此回到同一场', () => {
    for (const mode of ['versus', 'cpu', 'training'] as const) {
      for (const id of ARENA_IDS) {
        expect(matchArena({ ...FULL, mode }, id)).toBe(id);
        expect(matchArena({ ...FULL, mode }, id)).toBe(id);
      }
    }
  });

  it('显式指定的合法场地优先于记住的选择', () => {
    for (const id of ARENA_IDS) {
      expect(matchArena({ ...FULL, mode: 'versus', arena: id }, 'forge')).toBe(id);
    }
  });

  it('指定值损坏时退回记住的选择，两者都坏才回旧舞台', () => {
    const broken: readonly unknown[] = ['broken', 'JETTY', '', 4, null, {}];
    for (const arena of broken) {
      expect(matchArena({ ...FULL, arena }, 'aurora')).toBe('aurora');
      expect(matchArena({ ...FULL, arena }, 'broken')).toBe(LEGACY);
      expect(matchArena({ ...FULL, arena }, undefined)).toBe(LEGACY);
    }
  });

  it('旧版画风和动作样板始终用旧舞台', () => {
    const requests: readonly ArenaRequest[] = [
      { art: 'legacy', scope: 'full', arena: 'aurora' },
      { art: 'legacy', scope: 'full', portRun: { wins: 2 } },
      { art: 'anime', scope: 'sample', arena: 'aurora' },
      { art: 'anime', scope: 'sample', mode: 'training' },
      { scope: 'full', arena: 'aurora' },
      {},
    ];
    for (const request of requests) {
      expect(matchArena(request, 'forge')).toBe(LEGACY);
    }
  });
});

describe('playableArena：缺图回退', () => {
  it('原画就绪才上新场地，否则由旧舞台顶上', () => {
    for (const id of PAINTED) {
      expect(playableArena(id, true)).toBe(id);
      expect(playableArena(id, false)).toBe(LEGACY);
    }
  });

  it('旧舞台不依赖任何新原画', () => {
    expect(playableArena(LEGACY, true)).toBe(LEGACY);
    expect(playableArena(LEGACY, false)).toBe(LEGACY);
  });

  it('连战中缺图也只是换成旧舞台，下一战照常按进度取图', () => {
    const wanted = matchArena({ ...FULL, portRun: { wins: 3 } }, 'jetty');
    expect(playableArena(wanted, false)).toBe(LEGACY);
    expect(matchArena({ ...FULL, portRun: { wins: 4 } }, 'jetty')).toBe('forge');
  });
});
