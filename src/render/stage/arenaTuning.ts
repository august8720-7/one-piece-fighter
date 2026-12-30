import type { Accent } from './arenaAtmosphere';
import type { ArenaId } from './arenaJourney';

export type PaintedArena = Exclude<ArenaId, 'marineford'>;

export interface Wash {
  readonly color: number;
  readonly alpha: number;
}

/** Readability dials for one painting, in the 960x540 design space. */
export interface ArenaTuning {
  /** Flip the accents left to right when the painted flags, waves or trees lean the other way. */
  readonly mirror: boolean;
  /** Whole picture. */
  readonly veil: Wash;
  /** Just under the top bar, gone by y=132. */
  readonly top: Wash;
  /** Combat band: rises from y=150 to full strength at the foot line. */
  readonly zone: Wash;
  /** Ground contact: rises over y=432..460 and holds below. */
  readonly floor: Wash;
}

export interface ShadeBand {
  readonly y: number;
  readonly height: number;
  readonly color: number;
  readonly alpha: number;
}

export interface TitleWorld {
  readonly phase: string;
  readonly phaseFrame: number;
  readonly frame: number;
  readonly round: number;
}

export type PictureFault = 'empty' | 'ratio';

const WIDTH = 960;
const HEIGHT = 540;
const TOP_BAR = 72;
const TOP_END = 132;
const ZONE_TOP = 150;
const FLOOR_TOP = 432;
const FOOT_LINE = 460;
const MIN_ALPHA = 0.004;
const VIEW_RATIO = 16 / 9;
const RATIO_TOLERANCE = 0.02;
const TITLE_FADE = 18;
const TRAINING_HOLD = 120;

/**
 * Set from the measured brightness of each painting (0..255, noted per arena). The aim is the same
 * everywhere: a combat band near a darkish midtone, so dark fighters and bright effects both read.
 * Bright scenes are pressed down with a dark wash; the one truly dark scene gets a thin haze instead.
 */
export const ARENA_TUNING: Readonly<Record<PaintedArena, ArenaTuning>> = {
  // Zone 151, foot line 147: bright sea and warm planks.
  jetty: {
    mirror: false,
    veil: { color: 0x0a2030, alpha: 0.1 },
    top: { color: 0x0a2030, alpha: 0.12 },
    zone: { color: 0x0c2334, alpha: 0.2 },
    floor: { color: 0x0a1b28, alpha: 0.12 },
  },
  // Zone 181, foot line 171: the brightest of the six, a sea of pale cloud.
  belfry: {
    mirror: false,
    veil: { color: 0x161a2c, alpha: 0.12 },
    top: { color: 0x161a2c, alpha: 0.16 },
    zone: { color: 0x181c30, alpha: 0.3 },
    floor: { color: 0x121628, alpha: 0.08 },
  },
  // Zone 128, foot line 129: already a quiet midtone. The cool violet mostly calms the red leaves
  // that reach into the right edge of the combat zone.
  maple: {
    mirror: false,
    veil: { color: 0x1c1524, alpha: 0.06 },
    top: { color: 0x1c1524, alpha: 0.12 },
    zone: { color: 0x221a2c, alpha: 0.22 },
    floor: { color: 0x181220, alpha: 0.12 },
  },
  // Zone 151 but foot line 183: dim mist above, near-white snow below. Leave the aurora alone.
  aurora: {
    mirror: false,
    veil: { color: 0x08182e, alpha: 0.04 },
    top: { color: 0x08182e, alpha: 0.04 },
    zone: { color: 0x0a1c36, alpha: 0.34 },
    floor: { color: 0x08162a, alpha: 0.14 },
  },
  // Zone 68, foot line 55: dark enough to swallow dark clothes and contact shadows, so lift it.
  forge: {
    mirror: false,
    veil: { color: 0x120a0a, alpha: 0 },
    top: { color: 0x120a0a, alpha: 0 },
    zone: { color: 0x8f867f, alpha: 0.1 },
    floor: { color: 0x8f867f, alpha: 0.08 },
  },
  // Zone 100, foot line 81: already where the others are being steered to.
  tempest: {
    mirror: false,
    veil: { color: 0x0a141e, alpha: 0 },
    top: { color: 0x0a141e, alpha: 0.06 },
    zone: { color: 0x0a141e, alpha: 0.06 },
    floor: { color: 0x0a141e, alpha: 0.06 },
  },
};

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function ease(t: number): number {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return k * k * (3 - 2 * k);
}

function rise(t: number): number {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - (1 - k) * (1 - k);
}

/**
 * Flat strips standing in for gradients, so Canvas and WebGL draw the same thing.
 * Strip height keeps every step under two percent, which is below visible banding.
 */
export function shadeBands(tuning: ArenaTuning): ShadeBand[] {
  const bands: ShadeBand[] = [];
  const add = (y: number, height: number, wash: Wash, strength: number): void => {
    const alpha = round3(Math.min(1, wash.alpha * strength));
    if (alpha >= MIN_ALPHA) bands.push({ y, height, color: wash.color, alpha });
  };
  const ramp = (from: number, to: number, step: number, wash: Wash, curve: (t: number) => number): void => {
    for (let y = from; y < to; y += step) {
      // The last strip stops at `to`, so it never doubles up with what follows.
      const height = Math.min(step, to - y);
      add(y, height, wash, curve((y + height / 2 - from) / (to - from)));
    }
  };
  add(0, HEIGHT, tuning.veil, 1);
  ramp(TOP_BAR, TOP_END, 4, tuning.top, (t) => 1 - ease(t));
  ramp(ZONE_TOP, FOOT_LINE, 4, tuning.zone, rise);
  ramp(FLOOR_TOP, FOOT_LINE, 1, tuning.floor, ease);
  add(FOOT_LINE, HEIGHT - FOOT_LINE, tuning.zone, 1);
  add(FOOT_LINE, HEIGHT - FOOT_LINE, tuning.floor, 1);
  return bands;
}

/** Flip about the screen centre. Zone dimming and edge fades are symmetric, so they still hold. */
export function mirrorAccent(accent: Accent): Accent {
  return { ...accent, x: round3(WIDTH - accent.x), dx: accent.dx === 0 ? 0 : -accent.dx };
}

/** Filling the 16:9 view must neither crop nor visibly stretch the painting. */
export function pictureFault(width: number, height: number): PictureFault | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'empty';
  return Math.abs(width / height / VIEW_RATIO - 1) > RATIO_TOLERANCE ? 'ratio' : null;
}

/**
 * The name plate belongs to the opening: the first round's intro, then a short fade once the fight starts.
 * Training has no intro, so it borrows the first two seconds instead.
 */
export function titleAlpha(world: TitleWorld, training: boolean): number {
  if (world.round !== 1) return 0;
  if (world.phase === 'intro') return 1;
  if (world.phase !== 'fight') return 0;
  const since = training ? world.frame - TRAINING_HOLD : world.phaseFrame;
  if (!(since < TITLE_FADE)) return 0;
  return since <= 0 ? 1 : round3(1 - since / TITLE_FADE);
}
