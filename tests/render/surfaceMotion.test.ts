import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { paintDriftingLeaves, paintRain, paintWater } from '../../src/render/stage/surfaceMotion';

type Paint = typeof paintWater;
function record(paint: Paint, t: number): number[][] {
  const batch: number[][] = [];
  let alpha = 1;
  const g = {
    fillStyle(_color: number, value: number) { alpha = value; return this; },
    lineStyle(_size: number, _color: number, value: number) { alpha = value; return this; },
    lineBetween(...args: number[]) { batch.push([alpha, ...args]); return this; },
    fillTriangle(...args: number[]) { batch.push([alpha, ...args]); return this; },
    fillEllipse(...args: number[]) { batch.push([alpha, ...args]); return this; },
  };
  paint(g as unknown as Phaser.GameObjects.Graphics, t);
  return batch;
}

describe('surface and weather motion', () => {
  it.each([paintWater, paintRain, paintDriftingLeaves])('holds %s on a single combat tick, including after a long session', paint => {
    for (const t of [0, 1, 27, 58, 213, 528, 3600, 432000, 1728000]) {
      const visible = record(paint, t);
      expect(visible).toEqual(record(paint, t));
      expect(visible.length).toBeGreaterThan(0);
      expect(visible.length).toBeLessThan(160);
      expect(visible.every(row => row[0]! >= 0 && row[0]! <= 1 && row.every(Number.isFinite))).toBe(true);
      expect(visible).not.toEqual(record(paint, t + 1));
    }
  });

  it('keeps water highlights out of the rigging, the planks and the skyline for the full length of a bout', () => {
    for (let t = 0; t < 60 * 99; t++) {
      for (const mark of record(paintWater, t)) {
        for (let i = 1; i < mark.length; i += 2) {
          const x = mark[i]!, y = mark[i + 1]!;
          if (!(x >= 166 && x <= 775 && y > 260 && y < 351)) throw Error('Highlight left the sea at tick ' + t);
        }
      }
    }
  });

  it('follows the wind, landing on stone with sprays that never go through the floor', () => {
    let splashes = 0;
    for (let t = 0; t < 3600; t++) {
      let landingY = -1;
      for (const row of record(paintRain, t)) {
        if (!row[0]) continue; // A newly seeded drop has a zero-length trail and zero opacity.
        const [, x, y, right, tip, tail, bottom] = row;
        if (row.length === 7 && bottom! === y) {
          if (y! < 360 || y! > 455) throw Error('Rain in open air');
          landingY = y!;
          splashes++;
        } else if (row.length === 7) {
          if (tail! < x! || bottom! > y! || right! <= x!) throw Error('Wrong wind direction');
        } else if (y! > landingY || tip! > landingY) throw Error('Spray penetrated the floor');
      }
    }
    expect(splashes).toBeGreaterThan(5000);
  });
});
