/** Logical coordinates for the 960x540 port screen. Only approved fighters have tiles. */
export const CREW_COLUMNS = 7;
export const CREW_CAPACITY = 3 * CREW_COLUMNS;

function validSlot(index: number, count: number): void {
  if (!Number.isInteger(index) || !Number.isInteger(count) || count < 1 || count > CREW_CAPACITY ||
    index < 0 || index >= count) throw new RangeError('invalid port roster position');
}

export function crewTile(index: number, count: number) {
  validSlot(index, count);
  const row = Math.floor(index / CREW_COLUMNS);
  const compact = count > CREW_COLUMNS * 2;
  return {
    x: 211 + (index % CREW_COLUMNS) * 113,
    // Leave room below the third row for the separate audio-credits link.
    y: compact ? 440 + row * 35 : 453 + row * 53,
    width: 105, height: compact ? 32 : 45, portrait: compact ? 29 : 39,
  };
}

/** Vertical input skips absent slots while preserving the column. Horizontal input visits the entire roster. */
export function crewCursor(index: number, count: number, dx: number, dy: number): number {
  validSlot(index, count);
  if (dy) {
    const col = index % CREW_COLUMNS;
    const filled = Math.ceil((count - col) / CREW_COLUMNS);
    const next = (Math.floor(index / CREW_COLUMNS) + Math.sign(dy) + filled) % filled;
    return next * CREW_COLUMNS + col;
  }
  return (index + Math.sign(dx) + count) % count;
}

/** Every fighter has six opponents and appears on six routes. Never change the 14-person time trial. */
export function crewOpponentSlots(index: number, count: number): number[] {
  validSlot(index, count);
  if (count < 2 * CREW_COLUMNS) throw new RangeError('incomplete port roster');
  const offsets = count === CREW_CAPACITY ? [2, 11, 16, 4, 9, 18]
    : count === 14 ? [2, 11, 1, 9, 4, 8] : [2, 11, count - 2, 4, 9, count - 1];
  return offsets.map(offset => (index + offset) % count);
}
