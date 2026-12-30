import { describe, expect, it } from 'vitest';
import { crewCursor, crewOpponentSlots, crewTile } from '../../src/render/ui/crewGrid';
import { characterSelectLayout } from '../../src/render/ui/characterSelectLayout';
import { startRun } from '../../src/render/ui/portRun';

describe('port expansion without synthetic characters', () => {
  it.each([14, 15, 16, 17, 18, 19, 20, 21])('fits the roster and reaches every card at %i entries', count => {
    const grid = characterSelectLayout(count, true);
    expect(grid.rosterColumns).toBe(7);
    expect(grid.rosterRows).toBe(Math.ceil(count / 7));
    const keys = Array.from({ length: count }, (_, slot) => String(slot));
    const appearances = new Map(keys.map(id => [id, 0]));
    const tiles = keys.map((_, i) => crewTile(i, count));
    for (const [i, tile] of tiles.entries()) {
      expect(tile.y - tile.height / 2 - 1).toBeGreaterThan(421);
      expect(tile.y + tile.height / 2 + 1).toBeLessThan(540);
      expect(tile.x - tile.width / 2 - 1).toBeGreaterThan(150);
      expect(tile.x + tile.width / 2 + 1).toBeLessThan(960);
      expect(tile.portrait).toBeLessThan(tile.height);
      for (const other of tiles.slice(i + 1)) {
        expect(Math.abs(tile.x - other.x) > tile.width + 2 ||
          Math.abs(tile.y - other.y) > tile.height + 2).toBe(true);
      }
      const normal = grid.rosterTiles[i]!;
      expect(normal.y + normal.height + 7).toBeLessThan(grid.statusY);
      expect(normal.y - 7).toBeGreaterThan(grid.playerPanels[0].y + grid.playerPanels[0].height);
      expect(crewCursor(i, count, 1, 0)).toBe((i + 1) % count);
      expect(crewCursor(i, count, -1, 0)).toBe((i + count - 1) % count);
      const down = crewCursor(i, count, 0, 1);
      expect(down).toBeLessThan(count);
      expect(down % 7).toBe(i % 7);
      expect(crewCursor(down, count, 0, -1)).toBe(i);
      expect(crewCursor(i, count, 1, 1)).toBe(down);
      const slots = crewOpponentSlots(i, count);
      const opponents = slots.map(slot => keys[slot]!);
      const run = startRun(keys[i]!, [keys[i]!, ...opponents]);
      expect(run.foes).toEqual(opponents);
      expect(new Set([...run.foes, run.hero]).size).toBe(7);
      for (const id of run.foes) appearances.set(id, appearances.get(id)! + 1);
      if (count === 21) {
        expect(crewCursor(i, count, 0, -1)).toBe((i + 14) % 21);
        for (const row of [0, 1, 2]) expect(slots.filter(slot => Math.floor(slot / 7) === row)).toHaveLength(2);
      }
      if (count === 14) {
        expect(slots).toEqual([2, 11, 1, 9, 4, 8].map(n => (n + i) % count));
        expect(tile).toMatchObject({ y: i < 7 ? 453 : 506, height: 45, portrait: 39 });
      }
    }
    expect([...appearances.values()]).toEqual(Array(count).fill(6));
  });

  it('rejects empty, overflowing and absent slots', () => {
    expect(() => crewTile(0, 0)).toThrow(RangeError);
    expect(() => crewTile(1, 22)).toThrow(RangeError);
    expect(() => crewCursor(15, 15, 1, 0)).toThrow(RangeError);
    expect(() => crewOpponentSlots(0, 13)).toThrow(RangeError);
  });
});
