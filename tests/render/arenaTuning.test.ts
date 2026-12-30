import { describe, expect, it } from 'vitest';
import { ARENA_IDS } from '../../src/render/stage/arenaJourney';
import { sampleAccents } from '../../src/render/stage/arenaAtmosphere';
import type { Accent } from '../../src/render/stage/arenaAtmosphere';
import { ARENA_TUNING, mirrorAccent, pictureFault, shadeBands, titleAlpha } from '../../src/render/stage/arenaTuning';
import type { ArenaTuning, PaintedArena, TitleWorld, Wash } from '../../src/render/stage/arenaTuning';

const PAINTED: readonly PaintedArena[] = ['jetty', 'belfry', 'maple', 'aurora', 'forge', 'tempest'];
const FRAMES: readonly number[] = [0, 1, 37, 300, 777, 1234, 5000];
const NONE: Wash = { color: 0, alpha: 0 };
const BLANK: ArenaTuning = { mirror: false, veil: NONE, top: NONE, zone: NONE, floor: NONE };

function luma(color: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function washesOf(tuning: ArenaTuning): readonly Wash[] {
  return [tuning.veil, tuning.top, tuning.zone, tuning.floor];
}

/** How much of the painting each design row loses to the shade, 0..1. */
function coverRows(tuning: ArenaTuning): number[] {
  const bands = shadeBands(tuning);
  return Array.from({ length: 540 }, (_, y) => {
    let through = 1;
    for (const band of bands) {
      if (y + 0.5 >= band.y && y + 0.5 < band.y + band.height) through *= 1 - band.alpha;
    }
    return 1 - through;
  });
}

function world(phase: string, phaseFrame: number, frame = phaseFrame, round = 1): TitleWorld {
  return { phase, phaseFrame, frame, round };
}

describe('ARENA_TUNING：每场托底参数', () => {
  it('六幅新图各有一份参数，旧舞台没有', () => {
    expect(Object.keys(ARENA_TUNING).sort()).toEqual([...PAINTED].sort());
    expect(ARENA_IDS.filter((id) => id !== 'marineford')).toEqual(PAINTED);
    expect('marineford' in ARENA_TUNING).toBe(false);
  });

  it('参数都在安全范围内', () => {
    for (const id of PAINTED) {
      const tuning = ARENA_TUNING[id];
      expect(typeof tuning.mirror).toBe('boolean');
      for (const wash of washesOf(tuning)) {
        expect(Number.isInteger(wash.color)).toBe(true);
        expect(wash.color).toBeGreaterThanOrEqual(0);
        expect(wash.color).toBeLessThanOrEqual(0xffffff);
        expect(Number.isFinite(wash.alpha)).toBe(true);
        expect(wash.alpha).toBeGreaterThanOrEqual(0);
        expect(wash.alpha).toBeLessThanOrEqual(0.4);
      }
    }
  });

  it('每一层要么是深色压暗，要么是浅色薄雾，没有含糊的中间色', () => {
    for (const id of PAINTED) {
      for (const wash of washesOf(ARENA_TUNING[id])) {
        const tone = luma(wash.color);
        expect(tone < 0.2 || tone > 0.4).toBe(true);
      }
    }
  });

  it('托住暗场的浅色薄雾很淡，叠在一起也不会成片发灰', () => {
    for (const id of PAINTED) {
      const pale = washesOf(ARENA_TUNING[id]).filter((wash) => luma(wash.color) > 0.4);
      let through = 1;
      for (const wash of pale) {
        expect(wash.alpha).toBeLessThanOrEqual(0.12);
        through *= 1 - wash.alpha;
      }
      expect(1 - through).toBeLessThanOrEqual(0.2);
    }
  });

  it('顶栏下方不提亮，免得血条和计时下面发白', () => {
    for (const id of PAINTED) {
      const { veil, top } = ARENA_TUNING[id];
      for (const wash of [veil, top]) {
        if (wash.alpha > 0) expect(luma(wash.color)).toBeLessThan(0.2);
      }
    }
  });
});

describe('shadeBands：托底条带', () => {
  for (const id of PAINTED) {
    it(`${id}：条带都在画面内，数量有限`, () => {
      const bands = shadeBands(ARENA_TUNING[id]);
      expect(bands.length).toBeGreaterThan(0);
      expect(bands.length).toBeLessThanOrEqual(160);
      for (const band of bands) {
        expect(band.y).toBeGreaterThanOrEqual(0);
        expect(band.height).toBeGreaterThan(0);
        expect(band.y + band.height).toBeLessThanOrEqual(540);
        expect(band.alpha).toBeGreaterThan(0);
        expect(band.alpha).toBeLessThanOrEqual(0.4);
        expect(Number.isInteger(band.color)).toBe(true);
      }
    });

    it(`${id}：原画始终看得见，最重的一行也只遮到六成以内`, () => {
      const rows = coverRows(ARENA_TUNING[id]);
      expect(Math.max(...rows)).toBeLessThanOrEqual(0.6);
    });

    it(`${id}：顶栏范围内只有整幅那一层`, () => {
      const rows = coverRows(ARENA_TUNING[id]);
      for (let y = 0; y < 72; y++) {
        expect(rows[y]).toBeCloseTo(ARENA_TUNING[id].veil.alpha, 6);
      }
    });

    it(`${id}：对抗区自上而下逐渐加重，脚线以下最重且不重复叠加`, () => {
      const rows = coverRows(ARENA_TUNING[id]);
      for (let y = 132; y < 539; y++) {
        expect(rows[y + 1]!).toBeGreaterThanOrEqual(rows[y]! - 1e-9);
      }
      const { veil, zone, floor } = ARENA_TUNING[id];
      const full = 1 - (1 - veil.alpha) * (1 - zone.alpha) * (1 - floor.alpha);
      for (const y of [460, 461, 462, 500, 539]) {
        expect(rows[y]).toBeCloseTo(full, 6);
      }
      expect(Math.max(...rows.slice(132))).toBeCloseTo(full, 6);
      expect(rows[459]!).toBeGreaterThan(rows[200]!);
    });

    it(`${id}：相邻两行之间没有看得出的台阶`, () => {
      const rows = coverRows(ARENA_TUNING[id]);
      let worst = 0;
      for (let y = 72; y < 539; y++) {
        worst = Math.max(worst, Math.abs(rows[y + 1]! - rows[y]!));
      }
      expect(worst).toBeLessThanOrEqual(0.02);
    });
  }

  it('全部为零的参数不产生任何条带', () => {
    expect(shadeBands(BLANK)).toEqual([]);
  });

  it('坏的透明度不会画出坏条带', () => {
    const bad: ArenaTuning = {
      mirror: false,
      veil: { color: 0x101010, alpha: Number.NaN },
      top: { color: 0x101010, alpha: -0.3 },
      zone: { color: 0x101010, alpha: Number.NEGATIVE_INFINITY },
      floor: { color: 0x101010, alpha: 7 },
    };
    for (const band of shadeBands(bad)) {
      expect(band.alpha).toBeGreaterThan(0);
      expect(band.alpha).toBeLessThanOrEqual(1);
    }
  });

  it('同一份参数重复计算结果一致，互不共享对象', () => {
    for (const id of PAINTED) {
      const first = shadeBands(ARENA_TUNING[id]);
      const again = shadeBands(ARENA_TUNING[id]);
      expect(again).toEqual(first);
      expect(again).not.toBe(first);
    }
  });
});

describe('mirrorAccent：风向镜像', () => {
  it('关于画面中线翻转，只改横向位置和横向分量', () => {
    const dash: Accent = { kind: 'dash', x: 120.5, y: 300, dx: 24, dy: -3, size: 1.2, color: 0xfff3d4, alpha: 0.2 };
    expect(mirrorAccent(dash)).toEqual({ ...dash, x: 839.5, dx: -24 });
    const leaf: Accent = { kind: 'leaf', x: 700, y: 180, dx: -0.6, dy: 0.8, size: 9, color: 0xd9482b, alpha: 0.4 };
    expect(mirrorAccent(leaf)).toEqual({ ...leaf, x: 260, dx: 0.6 });
  });

  it('不带横向分量的点缀不会出现负零，也不改动传入对象', () => {
    const dot: Accent = Object.freeze({ kind: 'dot', x: 480, y: 250, dx: 0, dy: 0, size: 3, color: 0xdcefff, alpha: 0.3 });
    const flipped = mirrorAccent(dot);
    expect(Object.is(flipped.dx, 0)).toBe(true);
    expect(flipped.x).toBe(480);
    expect(flipped).not.toBe(dot);
    expect(dot.x).toBe(480);
  });

  for (const id of PAINTED) {
    it(`${id}：镜像两次回到原样，镜像后不出画`, () => {
      let checked = 0;
      for (const frame of FRAMES) {
        for (const accent of sampleAccents(id, frame, false)) {
          const flipped = mirrorAccent(accent);
          expect(mirrorAccent(flipped)).toEqual(accent);
          expect(flipped.x).toBeGreaterThanOrEqual(0);
          expect(flipped.x).toBeLessThanOrEqual(960);
          expect(flipped.x + flipped.dx).toBeGreaterThanOrEqual(0);
          expect(flipped.x + flipped.dx).toBeLessThanOrEqual(960);
          expect(Math.abs(flipped.x - 480)).toBeCloseTo(Math.abs(accent.x - 480), 6);
          expect(Math.abs(flipped.x + flipped.dx - 480)).toBeCloseTo(Math.abs(accent.x + accent.dx - 480), 6);
          expect([flipped.kind, flipped.y, flipped.dy, flipped.size, flipped.color, flipped.alpha])
            .toEqual([accent.kind, accent.y, accent.dy, accent.size, accent.color, accent.alpha]);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});

describe('pictureFault：原画尺寸校验', () => {
  it('约定的 16:9 原画可以铺满', () => {
    const fine: ReadonlyArray<readonly [number, number]> = [[1672, 941], [1920, 1080], [960, 540], [1280, 720], [3840, 2160]];
    for (const [width, height] of fine) {
      expect(pictureFault(width, height)).toBeNull();
    }
  });

  it('比例相差百分之二以内算不变形，超过就不上场', () => {
    expect(pictureFault(16 * 1.019, 9)).toBeNull();
    expect(pictureFault(16, 9 * 1.019)).toBeNull();
    expect(pictureFault(16 * 1.021, 9)).toBe('ratio');
    expect(pictureFault(16, 9 * 1.021)).toBe('ratio');
  });

  it('其他画幅一律回退', () => {
    const wrong: ReadonlyArray<readonly [number, number]> = [[1024, 1024], [1536, 1024], [1080, 1920], [2560, 1080], [1600, 1200]];
    for (const [width, height] of wrong) {
      expect(pictureFault(width, height)).toBe('ratio');
    }
  });

  it('空图和坏尺寸', () => {
    const empty: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [0, 941],
      [1672, 0],
      [-16, -9],
      [Number.NaN, 941],
      [1672, Number.NaN],
      [Number.POSITIVE_INFINITY, 941],
      [1672, Number.POSITIVE_INFINITY],
    ];
    for (const [width, height] of empty) {
      expect(pictureFault(width, height)).toBe('empty');
    }
  });
});

describe('titleAlpha：开场场地名的显示时机', () => {
  it('首回合开场全程显示，开场语音让模拟停在第 0 帧时也在', () => {
    for (const phaseFrame of [0, 1, 30, 59, 79, 600]) {
      expect(titleAlpha(world('intro', phaseFrame), false)).toBe(1);
    }
  });

  it('开战后 18 帧内平滑淡出，之后不再出现', () => {
    expect(titleAlpha(world('fight', 0), false)).toBe(1);
    let previous = 1;
    for (let phaseFrame = 1; phaseFrame < 18; phaseFrame++) {
      const alpha = titleAlpha(world('fight', phaseFrame), false);
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(previous);
      previous = alpha;
    }
    for (const phaseFrame of [18, 19, 40, 600, 5940]) {
      expect(titleAlpha(world('fight', phaseFrame), false)).toBe(0);
    }
  });

  it('后面的回合、回合结束和整场结束都不显示', () => {
    for (const round of [2, 3, 4]) {
      expect(titleAlpha(world('intro', 0, 0, round), false)).toBe(0);
      expect(titleAlpha(world('fight', 0, 0, round), false)).toBe(0);
    }
    for (const phase of ['round_end', 'match_end']) {
      expect(titleAlpha(world(phase, 0), false)).toBe(0);
      expect(titleAlpha(world(phase, 0), true)).toBe(0);
    }
  });

  it('训练没有开场阶段，改为进场后两秒再淡出', () => {
    for (const frame of [0, 1, 60, 119, 120]) {
      expect(titleAlpha(world('fight', frame), true)).toBe(1);
    }
    let previous = 1;
    for (let frame = 121; frame < 138; frame++) {
      const alpha = titleAlpha(world('fight', frame), true);
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(previous);
      previous = alpha;
    }
    for (const frame of [138, 139, 600, 36000]) {
      expect(titleAlpha(world('fight', frame), true)).toBe(0);
    }
  });

  it('训练里重置站位不会让它再出现一次', () => {
    expect(titleAlpha(world('fight', 0, 900), true)).toBe(0);
    expect(titleAlpha(world('fight', 5, 900), true)).toBe(0);
  });

  it('坏输入一律不显示', () => {
    expect(titleAlpha(world('fight', Number.NaN), false)).toBe(0);
    expect(titleAlpha(world('fight', 0, Number.NaN), true)).toBe(0);
    expect(titleAlpha(world('intro', 0, 0, Number.NaN), false)).toBe(0);
    expect(titleAlpha(world('', 0), false)).toBe(0);
    expect(titleAlpha(world('void', 0), true)).toBe(0);
  });

  it('透明度始终落在 0 到 1 之间', () => {
    for (const training of [false, true]) {
      for (const phase of ['intro', 'fight', 'round_end', 'match_end']) {
        for (let frame = -5; frame < 200; frame++) {
          const alpha = titleAlpha(world(phase, frame), training);
          expect(alpha).toBeGreaterThanOrEqual(0);
          expect(alpha).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
