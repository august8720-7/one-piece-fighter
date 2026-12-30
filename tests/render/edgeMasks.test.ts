import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { featherAlpha, reviewedRegions } from '../../src/render/anime/edgeMasks';
import delivery from '../../src/render/deliveryManifest.json';

describe('reviewed draw-only masks', () => {
  it('feathers just green-dominant alpha, preserving every RGB value and every other pixel', () => {
    const pixels = new Uint8ClampedArray([
      7, 71, 7, 255, 30, 70, 30, 180, 230, 220, 8, 55, 4, 219, 235, 88, 50, 66, 30, 128, 1, 180, 1, 0,
    ]);
    const source = pixels.slice();
    featherAlpha(pixels);
    expect(pixels.filter((_, i) => i % 4 !== 3)).toEqual(source.filter((_, i) => i % 4 !== 3));
    expect([...pixels.filter((_, i) => i % 4 === 3)]).toEqual([0, 90, 55, 88, 128, 0]);
  });

  it('fails closed for another artwork revision or another placement with the same pose name', () => {
    const hash = delivery.records['assets/characters/twinkle/anime/atlas.webp'].sourceSha256;
    const frames = { 'twinkle/roll_fwd/1': { frame: { x: 1359, y: 2483, w: 575, h: 384 } } };
    expect(reviewedRegions(hash, frames)).toHaveLength(1);
    expect(reviewedRegions('prior-version', frames)).toHaveLength(0);
    frames['twinkle/roll_fwd/1'].frame.x++;
    expect(reviewedRegions(hash, frames)).toHaveLength(0);
  });

  it('matches every reviewed window against the production page geometry', () => {
    const counts: Record<string, number> = {};
    for (const id of ['aokiji', 'twinkle', 'labubu', 'akainu']) {
      const base = `assets/characters/${id}/anime/`;
      const catalog = new Map(Object.entries(delivery.records));
      const { sourceSha256 } = catalog.get(base + 'atlas.webp')!;
      const atlas = JSON.parse(readFileSync(resolve('public', catalog.get(base + 'atlas.json')!.file), 'utf8'));
      const rules = reviewedRegions(sourceSha256, atlas.frames);
      counts[id] = rules.length;
      for (const rule of rules) {
        const [, , w, h] = rule.rect;
        for (const [x, y, rw, rh] of [...(rule.exclude ?? []), ...(rule.green ?? [])]) {
          expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0);
          expect(x + rw).toBeLessThanOrEqual(w); expect(y + rh).toBeLessThanOrEqual(h);
          expect(rw * rh).toBeLessThan(w * h / 20);
        }
      }
    }
    expect(counts).toEqual({ aokiji: 4, twinkle: 2, labubu: 1, akainu: 13 });
  });
});
