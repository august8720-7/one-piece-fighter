import { describe, expect, it } from 'vitest';
import { ARENA_IDS, arenaAt, arenaFor, cycleArena, isArena } from '../../src/render/stage/arenaJourney';
import type { ArenaId } from '../../src/render/stage/arenaJourney';
import { sampleAccents } from '../../src/render/stage/arenaAtmosphere';
import type { Accent } from '../../src/render/stage/arenaAtmosphere';

const LADDER: readonly ArenaId[] = ['jetty', 'belfry', 'maple', 'aurora', 'forge', 'tempest'];
const LEGACY: ArenaId = 'marineford';
const KINDS: readonly string[] = ['dash', 'dot', 'leaf', 'glint'];
const SWEEP = 1800;
const FAR_FRAMES: readonly number[] = [-1, -7200, 216000, 5184000, 2147483665, 1000000000003];
const CHARACTER: ReadonlyArray<readonly [ArenaId, readonly string[], 'warm' | 'cool']> = [
  ['jetty', ['dash', 'glint'], 'warm'],
  ['belfry', ['dot', 'glint'], 'warm'],
  ['maple', ['dot', 'leaf'], 'warm'],
  ['aurora', ['dot', 'glint'], 'cool'],
  ['forge', ['dash', 'dot'], 'warm'],
  ['tempest', ['dash', 'dot'], 'cool'],
];

const sample = (id: ArenaId, frame: number): readonly Accent[] => sampleAccents(id, frame, false);

function rgb(color: number): readonly [number, number, number] {
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

function inField(x: number, y: number): boolean {
  return x >= 0 && x <= 960 && y >= 72 && y <= 460;
}

function inCombatZone(x: number, y: number): boolean {
  return x >= 170 && x <= 790 && y >= 200 && y <= 460;
}

function flawsOf(accents: readonly Accent[]): string[] {
  const flaws: string[] = [];
  if (accents.length > 32) flaws.push(`数量 ${accents.length} 超过 32`);
  for (const a of accents) {
    const numbers = [a.x, a.y, a.dx, a.dy, a.size, a.color, a.alpha];
    if (!numbers.every((n) => Number.isFinite(n))) flaws.push('出现非有限数');
    if (KINDS.indexOf(a.kind) === -1) flaws.push(`未知 kind ${String(a.kind)}`);
    if (!Number.isInteger(a.color) || a.color < 0 || a.color > 0xffffff) flaws.push(`颜色越界 ${a.color}`);
    if (!(a.alpha > 0 && a.alpha <= 0.5)) flaws.push(`alpha 越界 ${a.alpha}`);
    if (!(a.size > 0 && a.size <= 12)) flaws.push(`size 越界 ${a.size}`);
    if (!inField(a.x, a.y)) flaws.push(`位置进入顶栏、底栏或画外 ${a.x},${a.y}`);
    const isDash = a.kind === 'dash';
    if (isDash) {
      const length = Math.hypot(a.dx, a.dy);
      if (!(length > 0 && length <= 40)) flaws.push(`短线长度越界 ${length}`);
      if (!inField(a.x + a.dx, a.y + a.dy)) flaws.push('短线终点进入顶栏、底栏或画外');
    } else if (a.kind === 'leaf') {
      if (Math.abs(Math.hypot(a.dx, a.dy) - 1) > 0.01) flaws.push('叶子朝向不是单位向量');
    } else if (a.dx !== 0 || a.dy !== 0) {
      flaws.push('圆点或闪点带了偏移');
    }
    const [r, g, b] = rgb(a.color);
    if (Math.min(r, g, b) > 0xee) flaws.push(`颜色接近纯白 ${a.color.toString(16)}`);
    const midX = isDash ? a.x + a.dx * 0.5 : a.x;
    const midY = isDash ? a.y + a.dy * 0.5 : a.y;
    if (inCombatZone(midX, midY) && a.alpha > 0.28) flaws.push(`对抗区内过亮 ${a.alpha}`);
  }
  return flaws;
}

function coverage(accents: readonly Accent[]): number {
  let total = 0;
  for (const a of accents) {
    const area =
      a.kind === 'dash'
        ? Math.hypot(a.dx, a.dy) * a.size
        : a.kind === 'leaf'
          ? a.size * a.size * 0.5
          : a.size * a.size;
    total += area * a.alpha;
  }
  return total;
}

function hasNeighbour(a: Accent, pool: readonly Accent[]): boolean {
  return pool.some((b) => b.kind === a.kind && Math.hypot(b.x - a.x, b.y - a.y) <= 16);
}

function dashesOf(id: ArenaId): Accent[] {
  const all: Accent[] = [];
  for (let frame = 0; frame < 600; frame++) {
    for (const a of sample(id, frame)) {
      if (a.kind === 'dash') all.push(a);
    }
  }
  return all;
}

describe('arenaJourney', () => {
  it('场地表固定为六幅新图加末尾旧舞台', () => {
    expect(ARENA_IDS).toEqual([...LADDER, LEGACY]);
    expect(new Set(ARENA_IDS).size).toBe(7);
  });

  it('连战六关按顺序各用一幅，不重复也不落到旧舞台', () => {
    const route = [0, 1, 2, 3, 4, 5].map((wins) => arenaAt(wins));
    expect(route).toEqual(LADDER);
    expect(new Set(route).size).toBe(6);
    expect(route).not.toContain(LEGACY);
  });

  it('非法胜场明确报错', () => {
    const bad = [-1, 6, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const wins of bad) {
      expect(() => arenaAt(wins)).toThrow(RangeError);
    }
    expect(() => arenaAt('2' as unknown as number)).toThrow(RangeError);
  });

  it('只认列表里的七个标识', () => {
    for (const id of ARENA_IDS) {
      expect(isArena(id)).toBe(true);
    }
    const junk: readonly unknown[] = [
      '',
      'Jetty',
      ' jetty',
      'jetty ',
      'constructor',
      'toString',
      '0',
      0,
      6,
      null,
      undefined,
      true,
      {},
      ['jetty'],
      { id: 'jetty' },
    ];
    for (const value of junk) {
      expect(isArena(value)).toBe(false);
    }
  });

  it('左右切换沿列表两端循环', () => {
    expect(cycleArena('jetty', 1)).toBe('belfry');
    expect(cycleArena('tempest', 1)).toBe(LEGACY);
    expect(cycleArena(LEGACY, 1)).toBe('jetty');
    expect(cycleArena('jetty', -1)).toBe(LEGACY);
    expect(cycleArena(LEGACY, -1)).toBe('tempest');
    for (const id of ARENA_IDS) {
      expect(cycleArena(cycleArena(id, 1), -1)).toBe(id);
      expect(cycleArena(cycleArena(id, -1), 1)).toBe(id);
    }
  });

  it('朝一个方向走七步恰好看遍全部场地并回到起点', () => {
    for (const direction of [1, -1] as const) {
      for (const start of ARENA_IDS) {
        let at: ArenaId = start;
        const seen: ArenaId[] = [];
        for (let step = 0; step < 7; step++) {
          at = cycleArena(at, direction);
          seen.push(at);
        }
        expect(at).toBe(start);
        expect(new Set(seen).size).toBe(7);
      }
    }
  });

  it('运行时传入坏场地或坏方向时报错，不悄悄换场', () => {
    expect(() => cycleArena('void' as ArenaId, 1)).toThrow(RangeError);
    expect(() => cycleArena('jetty', 0 as unknown as 1)).toThrow(RangeError);
    expect(() => cycleArena('jetty', 2 as unknown as 1)).toThrow(RangeError);
  });

  it('连战中胜场优先，玩家选择不生效', () => {
    const choices: readonly unknown[] = [...ARENA_IDS, undefined, null, 'broken', 42];
    for (let wins = 0; wins < 6; wins++) {
      for (const choice of choices) {
        expect(arenaFor(wins, choice)).toBe(arenaAt(wins));
      }
    }
  });

  it('同场复练：胜场不变就始终回到同一幅', () => {
    expect(arenaFor(3, 'jetty')).toBe('aurora');
    expect(arenaFor(3, LEGACY)).toBe('aurora');
    expect(arenaFor(3, undefined)).toBe('aurora');
    expect(arenaFor(0, 'tempest')).toBe('jetty');
    expect(arenaFor(5, 'jetty')).toBe('tempest');
  });

  it('没有胜场时以合法选择为准，包含旧舞台', () => {
    for (const id of ARENA_IDS) {
      expect(arenaFor(undefined, id)).toBe(id);
    }
    expect(arenaFor(null as unknown as undefined, 'aurora')).toBe('aurora');
  });

  it('没有选择或选择损坏时回旧舞台', () => {
    const broken: readonly unknown[] = [undefined, null, '', 'JETTY', 'jetty2', 3, {}, ['maple']];
    for (const choice of broken) {
      expect(arenaFor(undefined, choice)).toBe(LEGACY);
    }
  });

  it('胜场损坏时不报错也不借用玩家选择，回旧舞台', () => {
    const corrupt = [-1, 6, 99, 2.5, Number.NaN, Number.POSITIVE_INFINITY];
    for (const wins of corrupt) {
      expect(arenaFor(wins, 'aurora')).toBe(LEGACY);
      expect(arenaFor(wins, undefined)).toBe(LEGACY);
    }
    expect(arenaFor('3' as unknown as number, 'aurora')).toBe(LEGACY);
  });
});

describe('arenaAtmosphere', () => {
  it('旧舞台不出任何点缀', () => {
    for (const frame of [0, 1, 59, 600, 123456]) {
      expect(sampleAccents(LEGACY, frame, false)).toEqual([]);
      expect(sampleAccents(LEGACY, frame, true)).toEqual([]);
    }
  });

  it('减弱动态时全部关闭', () => {
    for (const id of ARENA_IDS) {
      for (let frame = 0; frame < 240; frame += 7) {
        expect(sampleAccents(id, frame, true)).toEqual([]);
      }
    }
  });

  it('坏帧号和未知场地都安全返回空', () => {
    for (const id of LADDER) {
      expect(sample(id, Number.NaN)).toEqual([]);
      expect(sample(id, Number.POSITIVE_INFINITY)).toEqual([]);
      expect(sample(id, Number.NEGATIVE_INFINITY)).toEqual([]);
    }
    expect(sample('void' as ArenaId, 120)).toEqual([]);
  });

  it('同一输入永远得到同一结果，与调用顺序和次数无关', () => {
    for (const id of LADDER) {
      const first = sample(id, 777);
      for (let step = 0; step < 120; step++) {
        sample(id, step * 13);
      }
      sample('tempest', 1);
      const again = sample(id, 777);
      expect(again).toEqual(first);
      expect(again).not.toBe(first);
    }
  });

  it('帧不走画面就不动，帧走了画面才变', () => {
    for (const id of LADDER) {
      expect(sample(id, 300)).toEqual(sample(id, 300));
      expect(sample(id, 20)).not.toEqual(sample(id, 0));
    }
  });

  it('小数帧按所在逻辑帧处理', () => {
    for (const id of LADDER) {
      expect(sample(id, 240.9)).toEqual(sample(id, 240));
      expect(sample(id, -0.5)).toEqual(sample(id, -1));
    }
  });

  it('改动返回值不会污染下一次采样', () => {
    for (const id of LADDER) {
      const snapshot = JSON.stringify(sample(id, 300));
      const dirty = sample(id, 300) as Accent[];
      for (const a of dirty) {
        a.x = -999;
        a.alpha = 1;
      }
      dirty.length = 0;
      expect(JSON.stringify(sample(id, 300))).toBe(snapshot);
    }
  });

  for (const id of LADDER) {
    it(`${id}：半分钟内每帧都合规、不空场、不超预算、不成片发亮`, () => {
      const flaws: string[] = [];
      let peak = 0;
      for (let frame = 0; frame < SWEEP; frame++) {
        const accents = sample(id, frame);
        if (accents.length === 0) flaws.push(`第 ${frame} 帧空场`);
        for (const flaw of flawsOf(accents)) {
          flaws.push(`第 ${frame} 帧 ${flaw}`);
        }
        peak = Math.max(peak, coverage(accents));
      }
      expect(flaws.slice(0, 5)).toEqual([]);
      expect(peak).toBeLessThanOrEqual(960 * 540 * 0.001);
    });

    it(`${id}：负帧和超长对局的帧号同样合规`, () => {
      const flaws: string[] = [];
      for (const frame of FAR_FRAMES) {
        const accents = sample(id, frame);
        if (accents.length === 0) flaws.push(`第 ${frame} 帧空场`);
        for (const flaw of flawsOf(accents)) {
          flaws.push(`第 ${frame} 帧 ${flaw}`);
        }
        expect(sample(id, frame)).toEqual(accents);
      }
      expect(flaws.slice(0, 5)).toEqual([]);
    });

    it(`${id}：醒目的点缀不会凭空出现或凭空消失`, () => {
      let pops = 0;
      for (let frame = 0; frame < 900; frame++) {
        const now = sample(id, frame);
        const next = sample(id, frame + 1);
        for (const a of next) {
          if (a.alpha >= 0.3 && !hasNeighbour(a, now)) pops++;
        }
        for (const a of now) {
          if (a.alpha >= 0.3 && !hasNeighbour(a, next)) pops++;
        }
      }
      expect(pops).toBe(0);
    });
  }

  it('六场的元素组合与冷暖各不相同', () => {
    const signatures = new Set<string>();
    for (const [id, kinds, tone] of CHARACTER) {
      const seen = new Set<string>();
      let offTone = 0;
      for (let frame = 0; frame < 600; frame++) {
        for (const a of sample(id, frame)) {
          seen.add(a.kind);
          const [r, , b] = rgb(a.color);
          if (tone === 'warm' ? r <= b : b <= r) offTone++;
        }
      }
      const found = Array.from(seen).sort();
      expect(found).toEqual(kinds);
      expect(offTone).toBe(0);
      signatures.add(`${found.join('+')}/${tone}`);
    }
    expect(signatures.size).toBe(6);
  });

  it('短线方向符合各场的风、火、雨', () => {
    const breeze = dashesOf('jetty');
    expect(breeze.length).toBeGreaterThan(0);
    expect(breeze.every((a) => a.dx > 0 && Math.abs(a.dy) < a.dx * 0.5)).toBe(true);

    const sparks = dashesOf('forge');
    expect(sparks.length).toBeGreaterThan(0);
    expect(sparks.every((a) => a.dy < 0 && Math.abs(a.dx) < -a.dy)).toBe(true);

    const rain = dashesOf('tempest');
    expect(rain.length).toBeGreaterThan(0);
    expect(rain.every((a) => a.dy > 0 && a.dx < 0 && a.dy > -a.dx)).toBe(true);
  });
});
