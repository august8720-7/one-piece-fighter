import type { ArenaId } from './arenaJourney';

export type Accent = {
  kind: 'dash' | 'dot' | 'leaf' | 'glint';
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: number;
  alpha: number;
};

type Life = { readonly cycle: number; readonly local: number; readonly t: number };

type GlintSpec = {
  readonly box: readonly [number, number, number, number];
  readonly drift: readonly [number, number];
  readonly beat: readonly [number, number];
  readonly size: readonly [number, number];
  readonly alpha: readonly [number, number];
  readonly colors: readonly number[];
};

const WIDTH = 960;
const SAFE_TOP = 76;
const SAFE_BOTTOM = 456;
const EDGE = 20;
const ZONE_LEFT = 170;
const ZONE_RIGHT = 790;
const ZONE_TOP = 200;
const ZONE_SOFT = 60;
const ZONE_DIM = 0.45;
const MIN_ALPHA = 0.02;
const MAX_ALPHA = 0.5;
const MAX_ACCENTS = 32;
const TAU = Math.PI * 2;
const NEUTRAL = 0x8f98a3;
const NONE: readonly Accent[] = [];

const JETTY_BREEZE: readonly number[] = [0xfff3d4, 0xffe9bd];
const JETTY_GLINT: readonly number[] = [0xfff6dc, 0xffeeb8];
const BELFRY_MOTE: readonly number[] = [0xfff0d2, 0xffe2b0];
const BELFRY_GLINT: readonly number[] = [0xffd98a, 0xffe7a8];
const MAPLE_LEAF: readonly number[] = [0xd9482b, 0xe8742a, 0xf2a23a, 0xb5321e];
const MAPLE_DUST: readonly number[] = [0xffc27a, 0xffd59a];
const AURORA_SNOW: readonly number[] = [0xdcefff, 0xc4e2ff, 0xeaf4ff];
const AURORA_GLINT: readonly number[] = [0xa8f0e0, 0xb9d8ff];
const FORGE_HOT = 0xffc04a;
const FORGE_COOL = 0xe2501c;
const FORGE_SPARK: readonly number[] = [0xffa23a, 0xff7a2a];
const TEMPEST_RAIN: readonly number[] = [0xb8cfe6, 0x9fb9d6, 0xcfe0f0];
const TEMPEST_MIST: readonly number[] = [0xcfdfee, 0xb4c8dc];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(from: number, to: number, v: number): number {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function topBias(r: number): number {
  return r * Math.sqrt(r);
}

function rand(seed: number, slot: number, cycle: number, salt: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (slot + 0x7f4a7c15), 0xc2b2ae35);
  h = Math.imul(h ^ (cycle + 0x165667b1), 0x27d4eb2f);
  h = Math.imul(h ^ (salt + 0x2545f491), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function pick(colors: readonly number[], r: number): number {
  const color = colors[Math.floor(r * colors.length)];
  return color === undefined ? NEUTRAL : color;
}

function mixColor(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const red = Math.round(lerp((a >> 16) & 0xff, (b >> 16) & 0xff, k));
  const green = Math.round(lerp((a >> 8) & 0xff, (b >> 8) & 0xff, k));
  const blue = Math.round(lerp(a & 0xff, b & 0xff, k));
  return (red << 16) | (green << 8) | blue;
}

function lifeOf(seed: number, slot: number, count: number, period: number, frame: number): Life {
  const offset = Math.floor(((slot + rand(seed, slot, 0, 97)) * period) / count);
  const shifted = frame + offset;
  const cycle = Math.floor(shifted / period);
  const local = shifted - cycle * period;
  return { cycle, local, t: local / period };
}

function envelope(t: number, rampIn: number, rampOut: number): number {
  return smooth(0, rampIn, t) * (1 - smooth(1 - rampOut, 1, t));
}

function twinkle(local: number, period: number, phase: number): number {
  return 0.25 + 0.375 * (1 + Math.sin((TAU * local) / period + phase));
}

function edgeFade(x: number, y: number): number {
  return (
    smooth(0, EDGE, x) *
    smooth(0, EDGE, WIDTH - x) *
    smooth(SAFE_TOP, SAFE_TOP + EDGE, y) *
    smooth(0, EDGE, SAFE_BOTTOM - y)
  );
}

function zoneDim(x: number, y: number): number {
  const inside =
    smooth(ZONE_LEFT - ZONE_SOFT, ZONE_LEFT, x) *
    smooth(0, ZONE_SOFT, ZONE_RIGHT + ZONE_SOFT - x) *
    smooth(ZONE_TOP - ZONE_SOFT, ZONE_TOP, y);
  return 1 - ZONE_DIM * inside;
}

function push(
  out: Accent[],
  kind: Accent['kind'],
  x: number,
  y: number,
  dx: number,
  dy: number,
  size: number,
  color: number,
  alpha: number,
): void {
  if (out.length >= MAX_ACCENTS) return;
  const isDash = kind === 'dash';
  let visible = alpha * edgeFade(x, y) * zoneDim(isDash ? x + dx * 0.5 : x, isDash ? y + dy * 0.5 : y);
  if (isDash) visible *= edgeFade(x + dx, y + dy);
  if (!(visible >= MIN_ALPHA)) return;
  out.push({
    kind,
    x: round3(x),
    y: round3(y),
    dx: round3(dx),
    dy: round3(dy),
    size: round3(size),
    color,
    alpha: round3(Math.min(MAX_ALPHA, visible)),
  });
}

function glints(
  out: Accent[],
  seed: number,
  count: number,
  period: number,
  frame: number,
  spec: GlintSpec,
): void {
  for (let i = 0; i < count; i++) {
    const { cycle, local, t } = lifeOf(seed, i, count, period, frame);
    const pace = lerp(0.7, 1.3, rand(seed, i, cycle, 3));
    const spark = twinkle(
      local,
      lerp(spec.beat[0], spec.beat[1], rand(seed, i, cycle, 4)),
      TAU * rand(seed, i, cycle, 5),
    );
    push(
      out,
      'glint',
      lerp(spec.box[0], spec.box[1], rand(seed, i, cycle, 1)) + spec.drift[0] * pace * local,
      lerp(spec.box[2], spec.box[3], topBias(rand(seed, i, cycle, 2))) + spec.drift[1] * pace * local,
      0,
      0,
      lerp(spec.size[0], spec.size[1], rand(seed, i, cycle, 6)) * (0.6 + 0.4 * spark),
      pick(spec.colors, rand(seed, i, cycle, 8)),
      lerp(spec.alpha[0], spec.alpha[1], rand(seed, i, cycle, 7)) * envelope(t, 0.25, 0.3) * spark,
    );
  }
}

function jetty(out: Accent[], frame: number): void {
  const breeze = 0x1101;
  for (let i = 0; i < 7; i++) {
    const { cycle, local, t } = lifeOf(breeze, i, 7, 150, frame);
    const env = envelope(t, 0.25, 0.35);
    const wave = (TAU * local) / 150 + TAU * rand(breeze, i, cycle, 5);
    const vx = lerp(1.4, 2.2, rand(breeze, i, cycle, 3));
    const lift = lerp(-0.12, -0.04, rand(breeze, i, cycle, 4));
    const vy = lift + 6 * (TAU / 150) * Math.cos(wave);
    const reach =
      (lerp(22, 38, rand(breeze, i, cycle, 6)) * (0.55 + 0.45 * env)) / Math.hypot(vx, vy);
    push(
      out,
      'dash',
      lerp(30, 560, rand(breeze, i, cycle, 1)) + vx * local,
      lerp(130, 420, topBias(rand(breeze, i, cycle, 2))) + lift * local + 6 * Math.sin(wave),
      vx * reach,
      vy * reach,
      lerp(1, 1.6, rand(breeze, i, cycle, 7)),
      pick(JETTY_BREEZE, rand(breeze, i, cycle, 9)),
      lerp(0.16, 0.26, rand(breeze, i, cycle, 8)) * env,
    );
  }
  glints(out, 0x1102, 8, 210, frame, {
    box: [40, 820, 104, 428],
    drift: [0.35, 0],
    beat: [70, 110],
    size: [3, 5],
    alpha: [0.3, 0.42],
    colors: JETTY_GLINT,
  });
}

function belfry(out: Accent[], frame: number): void {
  const mote = 0x2201;
  for (let i = 0; i < 12; i++) {
    const { cycle, local, t } = lifeOf(mote, i, 12, 420, frame);
    const breath = 0.8 + 0.2 * Math.sin((TAU * local) / 150 + TAU * rand(mote, i, cycle, 6));
    push(
      out,
      'dot',
      lerp(50, 890, rand(mote, i, cycle, 1)) +
        0.05 * local +
        14 * Math.sin(TAU * 0.8 * t + TAU * rand(mote, i, cycle, 5)),
      lerp(170, 430, rand(mote, i, cycle, 2)) - lerp(0.06, 0.16, rand(mote, i, cycle, 3)) * local,
      0,
      0,
      lerp(2, 4.5, rand(mote, i, cycle, 4)),
      pick(BELFRY_MOTE, rand(mote, i, cycle, 8)),
      lerp(0.14, 0.24, rand(mote, i, cycle, 7)) * envelope(t, 0.3, 0.3) * breath,
    );
  }
  glints(out, 0x2202, 6, 300, frame, {
    box: [60, 900, 124, 420],
    drift: [0, -0.05],
    beat: [90, 140],
    size: [3, 5.5],
    alpha: [0.28, 0.4],
    colors: BELFRY_GLINT,
  });
}

function maple(out: Accent[], frame: number): void {
  const leaf = 0x3301;
  for (let i = 0; i < 11; i++) {
    const { cycle, local, t } = lifeOf(leaf, i, 11, 330, frame);
    const swing =
      (TAU * local) / lerp(95, 130, rand(leaf, i, cycle, 6)) + TAU * rand(leaf, i, cycle, 7);
    const angle =
      TAU * rand(leaf, i, cycle, 8) +
      lerp(-0.02, 0.02, rand(leaf, i, cycle, 9)) * local +
      0.9 * Math.cos(swing);
    push(
      out,
      'leaf',
      lerp(215, 910, rand(leaf, i, cycle, 1)) +
        lerp(-0.5, -0.2, rand(leaf, i, cycle, 4)) * local +
        lerp(18, 30, rand(leaf, i, cycle, 5)) * Math.sin(swing),
      lerp(100, 150, rand(leaf, i, cycle, 2)) +
        lerp(0.55, 0.85, rand(leaf, i, cycle, 3)) * local +
        3 * Math.sin(2 * swing),
      Math.cos(angle),
      Math.sin(angle),
      lerp(7, 11, rand(leaf, i, cycle, 10)),
      pick(MAPLE_LEAF, rand(leaf, i, cycle, 11)),
      lerp(0.34, 0.46, rand(leaf, i, cycle, 12)) * envelope(t, 0.12, 0.2),
    );
  }
  const dust = 0x3302;
  for (let i = 0; i < 7; i++) {
    const { cycle, local, t } = lifeOf(dust, i, 7, 360, frame);
    push(
      out,
      'dot',
      lerp(80, 900, rand(dust, i, cycle, 1)) + lerp(-0.12, -0.05, rand(dust, i, cycle, 3)) * local,
      lerp(116, 420, topBias(rand(dust, i, cycle, 2))) +
        lerp(-0.05, 0.04, rand(dust, i, cycle, 4)) * local,
      0,
      0,
      lerp(2, 3.5, rand(dust, i, cycle, 5)),
      pick(MAPLE_DUST, rand(dust, i, cycle, 7)),
      lerp(0.12, 0.2, rand(dust, i, cycle, 6)) * envelope(t, 0.3, 0.3),
    );
  }
}

function aurora(out: Accent[], frame: number): void {
  const snow = 0x4401;
  for (let i = 0; i < 18; i++) {
    const { cycle, local, t } = lifeOf(snow, i, 18, 390, frame);
    const depth = rand(snow, i, cycle, 3);
    const top = lerp(100, 180, rand(snow, i, cycle, 2));
    const fall = lerp(0.45, Math.min(0.8, (430 - top) / 390), depth);
    push(
      out,
      'dot',
      lerp(40, 800, rand(snow, i, cycle, 1)) +
        lerp(0.1, 0.3, rand(snow, i, cycle, 4)) * local +
        lerp(6, 12, rand(snow, i, cycle, 5)) *
          Math.sin((TAU * local) / lerp(120, 170, rand(snow, i, cycle, 6)) + TAU * rand(snow, i, cycle, 7)),
      top + fall * local,
      0,
      0,
      lerp(2, 4, depth),
      pick(AURORA_SNOW, rand(snow, i, cycle, 8)),
      lerp(0.22, 0.4, depth) * envelope(t, 0.15, 0.2),
    );
  }
  glints(out, 0x4402, 6, 260, frame, {
    box: [50, 910, 100, 412],
    drift: [0, 0.06],
    beat: [100, 150],
    size: [3, 5],
    alpha: [0.26, 0.38],
    colors: AURORA_GLINT,
  });
}

function forge(out: Accent[], frame: number): void {
  const ember = 0x5501;
  for (let i = 0; i < 14; i++) {
    const { cycle, local, t } = lifeOf(ember, i, 14, 240, frame);
    const base = lerp(300, 430, rand(ember, i, cycle, 2));
    const rise = lerp(0.5, Math.min(1, (base - 104) / 240), rand(ember, i, cycle, 3));
    const flicker =
      0.85 +
      0.15 *
        Math.sin((TAU * local) / lerp(22, 34, rand(ember, i, cycle, 7)) + TAU * rand(ember, i, cycle, 8));
    push(
      out,
      'dot',
      lerp(80, 860, rand(ember, i, cycle, 1)) +
        lerp(-0.15, 0.25, rand(ember, i, cycle, 4)) * local +
        lerp(5, 10, rand(ember, i, cycle, 5)) *
          Math.sin((TAU * local) / lerp(50, 80, rand(ember, i, cycle, 6)) + TAU * rand(ember, i, cycle, 9)),
      base - rise * local,
      0,
      0,
      lerp(2, 3.6, rand(ember, i, cycle, 10)) * (1 - 0.45 * t),
      mixColor(FORGE_HOT, FORGE_COOL, t),
      lerp(0.34, 0.5, rand(ember, i, cycle, 11)) * envelope(t, 0.15, 0.4) * flicker,
    );
  }
  const spark = 0x5502;
  for (let i = 0; i < 6; i++) {
    const { cycle, local, t } = lifeOf(spark, i, 6, 75, frame);
    const env = envelope(t, 0.15, 0.45);
    const base = lerp(330, 430, rand(spark, i, cycle, 2));
    const rise = lerp(1.8, Math.min(2.8, (base - 120) / 75), rand(spark, i, cycle, 3));
    const vx = lerp(-0.4, 0.6, rand(spark, i, cycle, 4));
    const reach = (lerp(8, 14, rand(spark, i, cycle, 5)) * (0.6 + 0.4 * env)) / Math.hypot(vx, rise);
    push(
      out,
      'dash',
      lerp(80, 860, rand(spark, i, cycle, 1)) + vx * local,
      base - rise * local,
      vx * reach,
      -rise * reach,
      lerp(1.2, 1.8, rand(spark, i, cycle, 6)),
      pick(FORGE_SPARK, rand(spark, i, cycle, 8)),
      lerp(0.3, 0.42, rand(spark, i, cycle, 7)) * env,
    );
  }
}

function tempest(out: Accent[], frame: number): void {
  const rain = 0x6601;
  for (let i = 0; i < 20; i++) {
    const { cycle, local, t } = lifeOf(rain, i, 20, 30, frame);
    const top = lerp(100, 190, rand(rain, i, cycle, 2));
    const vx = lerp(-4.2, -3.2, rand(rain, i, cycle, 3));
    const vy = lerp(7.5, Math.min(9, (410 - top) / 29), rand(rain, i, cycle, 4));
    const reach = lerp(16, 26, rand(rain, i, cycle, 5)) / Math.hypot(vx, vy);
    push(
      out,
      'dash',
      lerp(170, 935, rand(rain, i, cycle, 1)) + vx * local,
      top + vy * local,
      vx * reach,
      vy * reach,
      lerp(1, 1.5, rand(rain, i, cycle, 6)),
      pick(TEMPEST_RAIN, rand(rain, i, cycle, 8)),
      lerp(0.2, 0.32, rand(rain, i, cycle, 7)) * envelope(t, 0.2, 0.25),
    );
  }
  const mist = 0x6602;
  for (let i = 0; i < 8; i++) {
    const { cycle, local, t } = lifeOf(mist, i, 8, 110, frame);
    push(
      out,
      'dot',
      lerp(380, 930, rand(mist, i, cycle, 1)) + lerp(-3, -2, rand(mist, i, cycle, 3)) * local,
      lerp(125, 375, rand(mist, i, cycle, 2)) +
        lerp(-0.2, 0.5, rand(mist, i, cycle, 4)) * local +
        3 * Math.sin((TAU * local) / 55 + TAU * rand(mist, i, cycle, 5)),
      0,
      0,
      lerp(2, 4, rand(mist, i, cycle, 6)),
      pick(TEMPEST_MIST, rand(mist, i, cycle, 8)),
      lerp(0.14, 0.22, rand(mist, i, cycle, 7)) * envelope(t, 0.25, 0.35),
    );
  }
}

export function sampleAccents(id: ArenaId, frame: number, reduced: boolean): readonly Accent[] {
  if (reduced || id === 'marineford' || !Number.isFinite(frame)) return NONE;
  const logicFrame = Math.floor(frame);
  const out: Accent[] = [];
  switch (id) {
    case 'jetty':
      jetty(out, logicFrame);
      break;
    case 'belfry':
      belfry(out, logicFrame);
      break;
    case 'maple':
      maple(out, logicFrame);
      break;
    case 'aurora':
      aurora(out, logicFrame);
      break;
    case 'forge':
      forge(out, logicFrame);
      break;
    case 'tempest':
      tempest(out, logicFrame);
      break;
    default:
      return NONE;
  }
  return out;
}
