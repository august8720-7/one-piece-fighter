import { frameAt, SUBPIXEL, type FighterDef, type HitEvent, type MoveData, type MoveType, type PlayerIndex, type WorldState } from '@core/index';
import { moveTable } from '@core/moveLookup';

/** All distances are design pixels of the 960x540 layout. The caps are hard, not targets. */
export const SHAKE_CAP = 4;
export const KO_SHAKE_CAP = 8;
export const PUNCH_CAP = 0.04;
export const KO_PUNCH_CAP = 0.07;
export const PRIM_BUDGET = 96;
const KO_SLOW_STEPS = 40;

export type ImpactKind = 'light' | 'medium' | 'heavy' | 'super' | 'block' | 'armor' | 'grab' | 'tech' | 'reflect' | 'clash' | 'ko';
export type DustKind = 'run' | 'skid' | 'jump' | 'land' | 'slam' | 'wall';

export interface ImpactInput {
  kind: HitEvent['kind'];
  /** Unscaled move damage when the move is known, so a late combo hit keeps its weight. */
  damage: number;
  moveType: MoveType | null;
  hitstop: number;
  counter: boolean;
  comboHits: number;
  projectile: boolean;
  /** Last segment of a move, a single large projectile or a throw release. */
  finisher: boolean;
  launch: boolean;
  thrown: boolean;
  dirX: 1 | -1;
  dirY: -1 | 0 | 1;
}

export interface ImpactProfile {
  kind: ImpactKind;
  counter: boolean;
  projectile: boolean;
  shake: number;
  shakeDecay: number;
  dirX: number;
  dirY: number;
  /** Extra zoom, 0.02 meaning 1.02. */
  punch: number;
  punchFrames: number;
  veil: number;
  veilColor: number;
  veilFrames: number;
  /** Horizontal tremble of the defender while its hitstop lasts. */
  jitter: number;
  tint: number | null;
  size: number;
  life: number;
}

interface Tier { shake: number; decay: number; punch: number; punchFrames: number; veil: number; veilFrames: number; jitter: number; size: number; life: number }

/** Light hits tremble the victim only; the screen starts to move at medium weight. */
export const IMPACT_TIERS: Readonly<Record<ImpactKind, Tier>> = {
  light: { shake: 0, decay: 1, punch: 0, punchFrames: 0, veil: 0, veilFrames: 0, jitter: 1.6, size: 16, life: 8 },
  medium: { shake: 1.4, decay: 2.2, punch: 0, punchFrames: 0, veil: 0, veilFrames: 0, jitter: 2.2, size: 26, life: 10 },
  heavy: { shake: 2.2, decay: 3.2, punch: 0.016, punchFrames: 12, veil: 0.1, veilFrames: 10, jitter: 1.8, size: 40, life: 13 },
  super: { shake: 2.8, decay: 4.2, punch: 0.03, punchFrames: 16, veil: 0.18, veilFrames: 14, jitter: 1.2, size: 58, life: 16 },
  block: { shake: 0.8, decay: 1.6, punch: 0, punchFrames: 0, veil: 0, veilFrames: 0, jitter: 1, size: 22, life: 9 },
  armor: { shake: 1.2, decay: 2, punch: 0, punchFrames: 0, veil: 0.06, veilFrames: 8, jitter: 0, size: 30, life: 11 },
  grab: { shake: 0, decay: 1, punch: 0.012, punchFrames: 10, veil: 0, veilFrames: 0, jitter: 0, size: 18, life: 7 },
  tech: { shake: 1, decay: 1.8, punch: 0, punchFrames: 0, veil: 0, veilFrames: 0, jitter: 0, size: 26, life: 10 },
  reflect: { shake: 1, decay: 1.8, punch: 0, punchFrames: 0, veil: 0, veilFrames: 0, jitter: 0, size: 28, life: 11 },
  clash: { shake: 1.4, decay: 2, punch: 0, punchFrames: 0, veil: 0.05, veilFrames: 8, jitter: 0, size: 30, life: 11 },
  ko: { shake: 6, decay: 7, punch: 0.06, punchFrames: 36, veil: 0.46, veilFrames: KO_SLOW_STEPS, jitter: 2, size: 96, life: 30 },
};

/** Every colour of the non-hit vocabulary stays clear of the health and meter palette. */
export const IMPACT_COLORS = {
  ink: 0x120a1e, core: 0xfff6e8, counter: 0xff5cc8, guard: 0x7d8cff, armor: 0xb8c6d8,
  reflect: 0xb9b0ff, clash: 0xdde6ff, dust: 0xd9d2c4, dustShade: 0x2a2530,
} as const;
const VEILS = { heavy: 0x0a1026, super: 0x120a2a, counter: 0x24071e, armor: 0x0e1420, clash: 0x0c1422, ko: 0x16060a } as const;
const ACCENTS: Readonly<Record<string, number>> = {
  luffy: 0xff8f7d, sanji: 0xffa15e, akainu: 0xff6a3d, aokiji: 0xa9e4ff, shanks: 0xff5f7a, labubu: 0xd29bff, twinkle: 0x8fe9ff,
};
const TAU = Math.PI * 2;
const STRIKES: readonly ImpactKind[] = ['light', 'medium', 'heavy', 'super'];

/** A timeout has no finishing blow. Rendering and stepping must use exactly the same clock. */
export function knockoutSlowMotion(w: Pick<WorldState, 'phase' | 'timer' | 'phaseFrame'>): boolean {
  return w.phase === 'round_end' && w.timer !== 0 && w.phaseFrame < KO_SLOW_STEPS;
}

/** Only a physical hit this step can supply the final point. A burn has no limb to follow. */
export function finishingContact(w: Pick<WorldState, 'phase' | 'timer' | 'roundWinner'>, hit: HitEvent): boolean {
  return w.phase === 'round_end' && w.timer !== 0 && w.roundWinner === hit.attacker
    && hit.damage > 0 && hit.kind !== 'burn' && hit.defender !== hit.attacker;
}

/** One bright signature colour per fighter, shared by contact marks and swing trails. */
export function fighterAccent(def: Pick<FighterDef, 'id' | 'color'>): number {
  return ACCENTS[def.id] ?? mixColor(def.color, 0xffffff, 0.4);
}

/** Stateless noise in [0, 1): effects never read a clock or Math.random. */
export function hash01(seed: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function mixColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const part = (shift: number) => Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * k);
  return (part(16) << 16) | (part(8) << 8) | part(0);
}

export function moveById(def: FighterDef, id: string): MoveData | null {
  return moveTable(def).locked.get(id) ?? null;
}

/** Reads the event and the post-step world only; nothing here writes to the simulation. */
export function impactInput(h: HitEvent, world: WorldState): ImpactInput {
  const attacker = world.fighters[h.attacker], defender = world.fighters[h.defender];
  // A reflected projectile still carries the move id of its first owner.
  const move = moveById(attacker.def, h.moveId) ?? moveById(defender.def, h.moveId);
  const spawn = h.projectile ? move?.projectiles?.[0] : undefined;
  const knock = spawn?.knockback ?? move?.knockback;
  const damage = Math.max(h.damage, spawn?.damage ?? move?.damage ?? 0);
  const thrown = h.kind === 'hit' && !!move?.throwData;
  let finisher = thrown;
  if (!finisher && move) {
    if (h.projectile) finisher = damage >= 150;
    else {
      const last = move.frames.reduce((id, frame) => frame.hitboxes ? Math.max(id, frame.hitId ?? 1) : id, 0);
      finisher = (attacker.moveId === move.id ? frameAt(move, attacker.stateFrame)?.hitId ?? 1 : last) >= last;
    }
  }
  const lift = knock?.y ?? 0;
  return {
    kind: h.kind, damage, moveType: move?.type ?? null, hitstop: move?.hitstop ?? 0, counter: h.counter,
    comboHits: h.comboHits, projectile: h.projectile, finisher, launch: lift !== 0 || !!move?.knockdown, thrown,
    dirX: h.projectile ? defender.x >= attacker.x ? 1 : -1 : attacker.facing,
    dirY: thrown || lift > 0 ? 1 : lift <= -6 && Math.abs(knock?.x ?? 0) <= 5 ? -1 : 0,
  };
}

export function classifyImpact(input: ImpactInput, reduced = false): ImpactProfile {
  let kind: ImpactKind;
  switch (input.kind) {
    case 'block': kind = 'block'; break;
    case 'armor': kind = 'armor'; break;
    case 'throw': kind = 'grab'; break;
    case 'tech': kind = 'tech'; break;
    case 'reflect': kind = 'reflect'; break;
    case 'clash': kind = 'clash'; break;
    default: {
      const big = input.moveType === 'super' || input.moveType === 'ultimate';
      const marked = input.hitstop >= 13 || input.moveType === 'blowback' || input.thrown;
      const weight = Math.max(input.damage / 100, marked ? 1 : 0);
      kind = big && input.finisher ? 'super' : weight >= 0.9 ? 'heavy' : weight >= 0.5 || big ? 'medium' : 'light';
    }
  }
  const tier = IMPACT_TIERS[kind], strike = STRIKES.includes(kind), counter = strike && input.counter;
  let { shake, punch, veil, jitter, size } = tier;
  let veilColor: number = kind === 'super' ? VEILS.super : kind === 'armor' ? VEILS.armor : kind === 'clash' ? VEILS.clash : VEILS.heavy;
  if (counter) {
    shake *= 1.2; punch += 0.008; veil += 0.05; jitter += 0.4; size *= 1.15;
    veilColor = VEILS.counter;
  }
  if (strike && input.projectile) { shake *= 0.6; punch = 0; veil *= 0.5; }
  // A long string keeps trembling the victim while the screen settles; closers stay at full weight.
  if ((kind === 'light' || kind === 'medium') && !input.launch) {
    const damp = Math.max(0.55, 1 - 0.09 * Math.max(0, input.comboHits - 1));
    shake *= damp; punch *= damp;
  }
  shake = Math.min(shake, SHAKE_CAP * 0.7);
  jitter = Math.min(jitter, SHAKE_CAP - shake);
  punch = Math.min(punch, PUNCH_CAP);
  let dirX: number = input.dirX, dirY = 0;
  if (input.dirY < 0) { dirX = input.dirX * 0.34; dirY = -0.94; }
  else if (input.dirY > 0) { dirX = input.thrown ? 0 : input.dirX * 0.3; dirY = input.thrown ? 1 : 0.954; }
  else if (input.launch) { dirX = input.dirX * 0.97; dirY = -0.243; }
  const tint = !strike ? null : counter ? 0xff9ad2 : kind === 'heavy' || kind === 'super' ? 0xffb09a : 0xffc8b4;
  if (reduced) return { kind, counter, projectile: input.projectile, shake: 0, shakeDecay: 1, dirX, dirY, punch: 0, punchFrames: 0,
    veil: 0, veilColor, veilFrames: 0, jitter: 0, tint: null, size, life: tier.life };
  return { kind, counter, projectile: input.projectile, shake, shakeDecay: tier.decay, dirX, dirY, punch, punchFrames: tier.punchFrames,
    veil, veilColor, veilFrames: tier.veilFrames, jitter, tint, size, life: tier.life };
}

/** Directed, damped and alternating: the first frame pushes along the blow. */
export function shakeVector(amp: number, age: number, decay: number, dirX: number, dirY: number, seed: number, out: { x: number; y: number }): void {
  const level = shakeLevel(amp, age, decay);
  if (level <= 0) { out.x = 0; out.y = 0; return; }
  const main = level * (age % 2 === 0 ? 1 : -1), side = level * 0.22 * (hash01(seed, age) * 2 - 1);
  const x = dirX * main - dirY * side, y = dirY * main + dirX * side, length = Math.hypot(x, y);
  const fit = length > level ? level / length : 1;
  out.x = x * fit; out.y = y * fit;
}

export function shakeLevel(amp: number, age: number, decay: number): number {
  const level = amp * Math.exp(-age / Math.max(0.5, decay));
  return level < 0.25 ? 0 : level;
}

/** Two frames in, then an ease out. Returns the zoom factor. */
export function punchScale(peak: number, age: number, frames: number): number {
  if (peak <= 0 || age >= frames) return 1;
  const rise = 2, rest = Math.max(1, frames - rise);
  return 1 + peak * (age < rise ? (age + 1) / (rise + 1) : (1 - (age - rise) / rest) ** 2);
}

export interface Prim {
  floor?: boolean;
  kind: 'disc' | 'ring' | 'line' | 'tri' | 'arc';
  x: number; y: number; x2: number; y2: number; x3: number; y3: number;
  r: number; a0: number; a1: number; w: number; color: number; alpha: number;
}

/** One reusable display list for every generic combat overlay, capped per rendered frame. */
export class PrimList {
  readonly items: Prim[] = [];
  count = 0;
  floor = false;
  constructor(readonly limit = PRIM_BUDGET) {}
  clear(): void { this.count = 0; }
  private next(kind: Prim['kind'], color: number, alpha: number): Prim | null {
    if (!(alpha > 0.02) || this.count >= this.limit) return null;
    let prim = this.items[this.count];
    if (!prim) {
      prim = { kind, x: 0, y: 0, x2: 0, y2: 0, x3: 0, y3: 0, r: 0, a0: 0, a1: 0, w: 0, color, alpha };
      this.items.push(prim);
    }
    this.count++;
    prim.floor = this.floor;
    prim.kind = kind; prim.color = color; prim.alpha = Math.min(1, alpha);
    return prim;
  }
  disc(x: number, y: number, r: number, color: number, alpha: number): void {
    const p = this.next('disc', color, alpha);
    if (p) { p.x = x; p.y = y; p.r = r; }
  }
  ring(x: number, y: number, r: number, w: number, color: number, alpha: number): void {
    const p = this.next('ring', color, alpha);
    if (p) { p.x = x; p.y = y; p.r = r; p.w = w; }
  }
  line(x: number, y: number, x2: number, y2: number, w: number, color: number, alpha: number): void {
    const p = this.next('line', color, alpha);
    if (p) { p.x = x; p.y = y; p.x2 = x2; p.y2 = y2; p.w = w; }
  }
  tri(x: number, y: number, x2: number, y2: number, x3: number, y3: number, color: number, alpha: number): void {
    const p = this.next('tri', color, alpha);
    if (p) { p.x = x; p.y = y; p.x2 = x2; p.y2 = y2; p.x3 = x3; p.y3 = y3; }
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, w: number, color: number, alpha: number): void {
    const p = this.next('arc', color, alpha);
    if (p) { p.x = x; p.y = y; p.r = r; p.a0 = a0; p.a1 = a1; p.w = w; }
  }
}

interface Shape {
  live: boolean; kind: ImpactKind | 'dust'; dust: DustKind; counter: boolean; projectile: boolean;
  /** World subpixels, so the camera never has to reproject a live shape. */
  x: number; y: number; dirX: number; dirY: number; size: number; life: number; age: number; seed: number; color: number;
}
interface Tremble { amp: number; total: number; tint: number | null; lean: number; age: number }
const noReaction = (): Tremble => ({ amp: 0, total: 0, tint: null, lean: 0, age: 0 });

/**
 * Combat feedback on the simulation clock. tick() runs once per real logic step, so pause,
 * frame stepping and KO slow motion hold or stretch every effect without a second timer.
 */
export class ImpactFeel {
  private readonly shapes: Shape[] = Array.from({ length: 10 }, () => ({ live: false, kind: 'light' as const, dust: 'land' as const,
    counter: false, projectile: false, x: 0, y: 0, dirX: 1, dirY: 0, size: 0, life: 1, age: 0, seed: 0, color: 0xffffff }));
  private cursor = 0;
  private readonly offset = { x: 0, y: 0 };
  private shakeAmp = 0; private shakeAge = 0; private shakeDecay = 1; private shakeX = 1; private shakeY = 0; private shakeSeed = 0;
  private punchPeak = 0; private punchAge = 0; private punchFrames = 1; private focus = 0;
  private veilStart = 0; private veilPeak = 0; private veilAge = 0; private veilFrames = 1; private veilTint = 0;
  private veilRise = 1;
  private readonly tremble: [Tremble, Tremble] = [noReaction(), noReaction()];
  private finale = false;

  reset(): void {
    for (const shape of this.shapes) shape.live = false;
    this.shakeAmp = this.punchPeak = this.veilStart = this.veilPeak = 0;
    this.shakeAge = this.punchAge = this.veilAge = 0;
    this.finale = false;
    for (const side of this.tremble) { side.amp = side.total = side.lean = side.age = 0; side.tint = null; }
  }

  tick(): void {
    this.shakeAge++; this.punchAge++; this.veilAge++;
    for (const side of this.tremble) if (side.lean && ++side.age >= 14) side.lean = 0;
    if (this.shakeLevel <= 0) this.shakeAmp = 0;
    for (const shape of this.shapes) if (shape.live && ++shape.age >= shape.life) shape.live = false;
  }

  onHit(h: HitEvent, world: WorldState, reduced: boolean): ImpactProfile | null {
    if (h.kind === 'burn') return null;
    const profile = classifyImpact(impactInput(h, world), reduced);
    const attacker = world.fighters[h.attacker], defender = world.fighters[h.defender];
    this.spawn(profile.kind, h.x, h.y, profile, fighterAccent(attacker.def), world.frame);
    this.drive(profile, h.x, world.frame);
    if (h.kind === 'hit' || h.kind === 'armor' || h.kind === 'block') {
      const side = this.tremble[h.defender];
      side.amp = profile.jitter; side.total = defender.hitstop; side.tint = profile.tint;
      // The drawing rocks as a whole over its measured soles. Low blows fold the
      // stance forward, upper hits take it back. No camera movement is needed.
      side.age = 0;
      const low = (defender.y - h.y) < defender.def.pushboxStand[3] * 0.48 * SUBPIXEL;
      const strength = Math.min(0.068, 0.018 + profile.size * 0.00086 + (h.comboHits > 1 ? 0.009 : 0));
      side.lean = !reduced && h.kind === 'hit' && defender.state === 'hit_stand'
        ? Math.sign(profile.dirX) * (low ? -0.8 : 1) * strength : 0;
      // The striker holds still through its own hitstop unless it was hit in the same step.
      if (!attacker.justHit && !attacker.justBlocked) this.tremble[h.attacker].amp = 0;
    }
    return profile;
  }

  /** The finishing blow: a dark, directed close instead of a white screen. */
  ko(x: number, y: number, dirX: 1 | -1, color: number, frame: number, reduced: boolean): void {
    const tier = IMPACT_TIERS.ko;
    const profile: ImpactProfile = { kind: 'ko', counter: false, projectile: false, shake: reduced ? 0 : tier.shake, shakeDecay: tier.decay,
      dirX: dirX * 0.94, dirY: -0.342, punch: reduced ? 0 : tier.punch, punchFrames: tier.punchFrames, veil: reduced ? 0 : tier.veil,
      veilColor: VEILS.ko, veilFrames: tier.veilFrames, jitter: 0, tint: null, size: tier.size, life: tier.life };
    this.finale = true;
    this.spawn('ko', x, y, profile, color, frame);
    this.drive(profile, x, frame);
  }

  /** Ground or wall thump without a contact shape. */
  thud(amp: number, dirX: number, dirY: number, frame: number, reduced: boolean): void {
    if (reduced) return;
    this.drive({ kind: 'medium', counter: false, projectile: false, shake: Math.min(amp, SHAKE_CAP * 0.7), shakeDecay: 2.4, dirX, dirY,
      punch: 0, punchFrames: 0, veil: 0, veilColor: 0, veilFrames: 0, jitter: 0, tint: null, size: 0, life: 0 }, 0, frame);
  }

  dust(kind: DustKind, x: number, y: number, dirX: number, size: number, frame: number): void {
    const shape = this.take();
    shape.kind = 'dust'; shape.dust = kind; shape.counter = false; shape.projectile = false;
    shape.x = x; shape.y = y; shape.dirX = dirX; shape.dirY = 0; shape.size = size; shape.life = kind === 'slam' || kind === 'wall' ? 18 : 14;
    shape.age = 0; shape.seed = frame * 31 + this.cursor; shape.color = IMPACT_COLORS.dust;
  }

  private take(): Shape {
    const shape = this.shapes[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.shapes.length;
    shape.live = true;
    return shape;
  }

  private spawn(kind: ImpactKind, x: number, y: number, profile: ImpactProfile, color: number, frame: number): void {
    const shape = this.take();
    shape.kind = kind; shape.counter = profile.counter; shape.projectile = profile.projectile;
    shape.x = x; shape.y = y; shape.dirX = profile.dirX; shape.dirY = profile.dirY;
    shape.size = profile.size; shape.life = profile.life; shape.age = 0; shape.color = color;
    shape.seed = frame * 31 + (x >> 8) * 17 + this.cursor;
  }

  /** A weaker event never interrupts a stronger motion that is still playing. */
  private drive(profile: ImpactProfile, focus: number, frame: number): void {
    if (profile.shake > 0 && profile.shake >= this.shakeLevel) {
      this.shakeAmp = profile.shake; this.shakeAge = 0; this.shakeDecay = profile.shakeDecay;
      this.shakeX = profile.dirX; this.shakeY = profile.dirY; this.shakeSeed = frame;
    }
    if (profile.punch > 0 && 1 + profile.punch >= this.punch) {
      this.punchPeak = profile.punch; this.punchAge = 0; this.punchFrames = Math.max(3, profile.punchFrames); this.focus = focus;
    }
    if (profile.veil > 0) this.darken(profile.veil, profile.veilFrames, profile.veilColor);
  }

  superStart(reduced: boolean): void {
    if (!reduced) this.darken(0.18, 16, 0x06080f);
  }

  /** One backdrop layer. Start from the current tone even on a simultaneous super and impact. */
  private darken(peak: number, frames: number, tint: number): void {
    if (this.veilAge < this.veilRise && this.veilPeak >= peak) return;
    const current = this.toneAt(this.veilAge - 1);
    if (current >= peak) return;
    this.veilStart = current;
    this.veilPeak = peak;
    this.veilAge = 0;
    this.veilFrames = frames;
    this.veilTint = tint;
    this.veilRise = Math.max(1, Math.ceil((peak - current) / 0.05));
  }

  private get cap(): number { return this.finale ? KO_SHAKE_CAP : SHAKE_CAP; }

  get shakeLevel(): number {
    return Math.min(this.cap, shakeLevel(this.shakeAmp, this.shakeAge, this.shakeDecay));
  }

  /** Shared object, valid until the next call. */
  shakeOffset(): { readonly x: number; readonly y: number } {
    shakeVector(Math.min(this.cap, this.shakeAmp), this.shakeAge, this.shakeDecay, this.shakeX, this.shakeY, this.shakeSeed, this.offset);
    return this.offset;
  }

  get punch(): number {
    return Math.min(1 + (this.finale ? KO_PUNCH_CAP : PUNCH_CAP), punchScale(this.punchPeak, this.punchAge, this.punchFrames));
  }

  /** World subpixel x the push-in leans toward. */
  get focusX(): number { return this.focus; }

  get veilAlpha(): number {
    return this.toneAt(this.veilAge);
  }

  private toneAt(age: number): number {
    if (this.veilPeak <= 0 || age >= this.veilFrames) return 0;
    if (age < this.veilRise) {
      return this.veilStart + (this.veilPeak - this.veilStart) * (age + 1) / this.veilRise;
    }
    const t = (this.veilFrames - age) / (this.veilFrames - this.veilRise + 1);
    return this.veilPeak * t * t * (3 - 2 * t);
  }

  get veilColor(): number { return this.veilTint; }

  /**
   * Screen shake and victim tremble together never exceed the cap. The tremble lives inside
   * the zoomed world layer, so the push-in is divided out of its share.
   */
  jitter(player: PlayerIndex, hitstop: number, frame: number): number {
    const side = this.tremble[player];
    if (side.amp <= 0 || hitstop <= 0 || side.total <= 0) return 0;
    const amp = side.amp * (0.35 + 0.65 * Math.min(1, hitstop / side.total));
    return Math.min(amp, Math.max(0, this.cap - this.shakeLevel) / this.punch) * (frame & 1 ? 1 : -1);
  }

  hurtTint(player: PlayerIndex, hitstop: number): number | null {
    const side = this.tremble[player];
    return side.tint !== null && hitstop > 0 && side.total - hitstop < 3 ? side.tint : null;
  }

  /** Four ticks of acceleration, then ease the weight back into the feet. */
  recoil(player: PlayerIndex): number {
    const { age, lean } = this.tremble[player];
    if (!lean) return 0;
    const t = age < 4 ? (age + 1) / 5 : (14 - age) / 10;
    return lean * t * t * (3 - 2 * t);
  }

  /** Newest first, so a crowded frame drops the oldest marks when the budget runs out. */
  emit(list: PrimList, sx: (x: number) => number, sy: (y: number) => number, unit: number, reduced: boolean): void {
    const total = this.shapes.length;
    for (let n = 1; n <= total; n++) {
      const shape = this.shapes[(this.cursor - n + total * 2) % total]!;
      if (!shape.live) continue;
      list.floor = shape.kind === 'dust' && shape.dust !== 'wall';
      paintShape(list, shape, sx(shape.x), sy(shape.y), unit, reduced);
      list.floor = false;
    }
  }
}

function paintShape(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  switch (s.kind) {
    case 'dust': if (!reduced) paintDust(l, s, cx, cy, u); break;
    case 'block': paintGuard(l, s, cx, cy, u, reduced); break;
    case 'armor': paintArmor(l, s, cx, cy, u, reduced); break;
    case 'grab': paintGrab(l, s, cx, cy, u, reduced); break;
    case 'tech': paintTech(l, s, cx, cy, u, reduced); break;
    case 'reflect': paintReflect(l, s, cx, cy, u, reduced); break;
    case 'clash': paintClash(l, s, cx, cy, u, reduced); break;
    default: paintBurst(l, s, cx, cy, u, reduced);
  }
}

/** A narrow hot core is followed by a fan of fragments travelling with the strike. */
function paintBurst(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core } = IMPACT_COLORS;
  const ko = s.kind === 'ko';
  const tier = s.kind === 'light' ? 0 : s.kind === 'medium' ? 1 : s.kind === 'heavy' ? 2 : s.kind === 'super' ? 3 : 4;
  const t = s.age / s.life, remain = 1 - t, out = 1 - remain * remain;
  const radius = s.size * u, r = radius * (ko ? 0.61 : 1);
  const main = s.counter ? IMPACT_COLORS.counter : s.color;
  const blow = Math.atan2(s.dirY, s.dirX);
  // A very small dark contact patch anchors the point even against white cloth.
  l.disc(cx, cy, r * 0.31, ink, 0.36 * remain * remain);
  if (reduced) {
    sliver(l, cx, cy, s.dirX, s.dirY, r * 0.55, r * 0.12, main, 0.94 * remain);
    sliver(l, cx, cy, -s.dirY, s.dirX, r * 0.37, r * 0.07, core, 0.94 * remain);
    return;
  }

  // Two asymmetric sweeps, not a circular target. Keep the counter colour distinct.
  if (s.counter) {
    const sweep = r * (0.35 + 0.8 * out);
    for (let sign = -1; sign <= 1; sign += 2) {
      const a = blow + sign * (1.5 + 0.4 * t);
      l.arc(cx, cy, sweep, a - 0.49 * remain, a + 0.49 * remain, Math.max(u, r * 0.043 * remain), main, 0.84 * remain);
    }
  }
  // An irregular fan with a bright facet on one side of each shard.
  // Each tip separates from the impact, decelerates, then falls away under gravity.
  const count = 5 + tier * 2 - (s.projectile ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const fraction = (i + 0.8 * hash01(s.seed, i)) / count;
    const a = blow + (fraction - 0.5) * 3.5;
    const c = Math.cos(a), sn = Math.sin(a);
    const speed = (0.65 + hash01(s.seed, i + 20)) * (0.8 + 0.5 * Math.cos(a - blow));
    const distance = r * speed * (0.15 + 1.38 * out);
    const x = cx + c * distance, y = cy + sn * distance + r * (ko ? 1.5 : 0.72) * t * t;
    const half = r * (0.36 + 0.34 * hash01(s.seed, i + 40)) * remain * remain;
    const w = r * (0.022 + 0.045 * hash01(s.seed, i + 60)) * remain;
    const bx = x - 0.28 * c * half, by = y - 0.28 * sn * half;
    const alpha = remain * (i % 3 === 0 ? 0.85 : 1);
    l.tri(x + c * half, y + sn * half, bx - sn * w, by + c * w, bx + sn * w, by - c * w, main, alpha);
    if (i % 3 !== 0) l.tri(x + c * half * 0.84, y + sn * half * 0.84, bx, by, bx + sn * w, by - c * w, core, alpha);
  }

  const hot = Math.max(0, 1 - s.age / (ko ? 6 : 3 + tier));
  if (hot > 0) {
    const a = blow + (0.2 * hash01(s.seed, 73) - 0.1);
    const c = Math.cos(a), sn = Math.sin(a);
    const span = r * (0.86 + 0.3 * out);
    sliver(l, cx, cy, c, sn, span * 1.2, r * 0.14 * hot, ink, 0.56 * hot);
    sliver(l, cx, cy, c, sn, span * 1.14, r * 0.116 * hot, main, 0.98 * hot);
    sliver(l, cx, cy, c, sn, span, r * 0.066 * hot, core, hot);
    sliver(l, cx, cy, -sn, c, span * 0.55, r * 0.045 * hot, core, 0.95 * hot);
  }

  if (ko) {
    // Keep the centre open for the two bodies. The long strokes stay at the edges.
    for (let i = 0; i < 16; i++) {
      const a = (i + hash01(s.seed, i + 300) * 0.7) * TAU / 16, c = Math.cos(a), sn = Math.sin(a);
      const r0 = radius * (2.1 + 0.8 * hash01(s.seed, i + 340) + 0.35 * out), r1 = radius * 10;
      const hw = radius * (0.06 + 0.14 * hash01(s.seed, i + 380));
      l.tri(cx + c * r0, cy + sn * r0, cx + c * r1 - sn * hw, cy + sn * r1 + c * hw, cx + c * r1 + sn * hw, cy + sn * r1 - c * hw,
        i % 2 ? ink : main, (i % 2 ? 0.44 : 0.24) * remain);
    }
  }
}

/** A two-ended wedge through the contact point. */
function sliver(l: PrimList, cx: number, cy: number, c: number, sn: number, half: number, hw: number, color: number, alpha: number): void {
  l.tri(cx + c * half, cy + sn * half, cx - sn * hw, cy + c * hw, cx + sn * hw, cy - c * hw, color, alpha);
  l.tri(cx - c * half, cy - sn * half, cx - sn * hw, cy + c * hw, cx + sn * hw, cy - c * hw, color, alpha);
}

/** Guard: a shield arc bulging toward the attacker, with ticks sliding off it. Nothing radiates. */
function paintGuard(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core, guard } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.2, out = 1 - (1 - t) ** 2, R = s.size * u;
  const ox = cx + s.dirX * R * 0.9, face = s.dirX > 0 ? Math.PI : 0, r = R * (0.95 + 0.25 * out), w = Math.max(u, R * 0.2 * (1 - t));
  l.arc(ox, cy, r, face - 0.95, face + 0.95, w + 2.5 * u, ink, 0.5 * fade);
  l.arc(ox, cy, r, face - 0.95, face + 0.95, w, guard, 0.95 * fade);
  l.arc(ox, cy, r * 0.82, face - 0.66, face + 0.66, Math.max(u, R * 0.07 * (1 - t)), core, 0.85 * fade);
  if (reduced) return;
  for (let i = -1; i <= 1; i++) {
    const a = face + i * 0.76, px = ox + Math.cos(a) * r, py = cy + Math.sin(a) * r, d = (i || 1) * R * (0.25 + 0.5 * out);
    l.line(px, py, px - Math.sin(a) * d, py + Math.cos(a) * d, Math.max(u, R * 0.06 * (1 - t)), i ? guard : core, 0.9 * fade);
  }
}

/** Armor: a hexagonal plate that holds its place while the blow is absorbed. */
function paintArmor(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core, armor } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.2, out = 1 - (1 - t) ** 2, R = s.size * u;
  l.disc(cx, cy, R * 1.05, ink, 0.3 * fade);
  for (let k = 0; k < (reduced ? 1 : 2); k++) {
    const r = R * (0.62 + 0.3 * k + 0.22 * out), w = Math.max(u, R * (0.14 - 0.05 * k) * (1 - t * 0.6));
    for (let i = 0; i < 6; i++) {
      const a0 = i * TAU / 6 + Math.PI / 6, a1 = a0 + TAU / 6;
      l.line(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, w, k ? armor : core, (k ? 0.8 : 0.95) * fade);
    }
  }
  if (reduced) return;
  for (const row of [-1, 1]) l.line(cx - R * 0.34, cy + row * R * 0.16, cx + R * 0.34, cy + row * R * 0.16, Math.max(u, R * 0.09 * (1 - t)), armor, 0.9 * fade);
}

/** Grab: a ring that closes instead of expanding. */
function paintGrab(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 0.8, R = s.size * u, r = R * (1.5 - 0.9 * (1 - (1 - t) ** 2)), w = Math.max(u, R * 0.12);
  l.ring(cx, cy, r, w + 2.5 * u, ink, 0.45 * fade);
  l.ring(cx, cy, r, w, core, 0.9 * fade);
  if (reduced) return;
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + Math.PI / 4, c = Math.cos(a), sn = Math.sin(a);
    l.line(cx + c * r * 1.35, cy + sn * r * 1.35, cx + c * r * 0.75, cy + sn * r * 0.75, Math.max(u, R * 0.1), s.color, 0.9 * fade);
  }
}

/** Throw tech: two arcs springing apart. */
function paintTech(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core, guard } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.2, out = 1 - (1 - t) ** 2, R = s.size * u, w = Math.max(u, R * 0.16 * (1 - t));
  for (const side of [-1, 1]) {
    const ox = cx + side * R * (0.2 + 0.9 * out), face = side > 0 ? 0 : Math.PI;
    l.arc(ox, cy, R * 0.8, face - 0.9, face + 0.9, w + 2.5 * u, ink, 0.45 * fade);
    l.arc(ox, cy, R * 0.8, face - 0.9, face + 0.9, w, guard, 0.95 * fade);
  }
  if (reduced) return;
  l.ring(cx, cy, R * (0.2 + 0.25 * out), Math.max(u, R * 0.08 * (1 - t)), core, 0.9 * fade);
  l.line(cx, cy - R * (0.5 + 0.6 * out), cx, cy + R * (0.5 + 0.6 * out), Math.max(u, R * 0.06 * (1 - t)), core, 0.8 * fade);
}

/** Reflect: a mirror line with an incoming stroke that turns back as an arrow. */
function paintReflect(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core, reflect } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.2, out = 1 - (1 - t) ** 2, R = s.size * u, w = Math.max(u, R * 0.12 * (1 - t * 0.7));
  const d = s.dirX > 0 ? 1 : -1, reach = R * (1.1 + 0.7 * out);
  l.line(cx, cy - R, cx, cy + R, w + 2.5 * u, ink, 0.45 * fade);
  l.line(cx, cy - R, cx, cy + R, w, reflect, 0.95 * fade);
  l.line(cx + d * reach, cy - reach * 0.45, cx, cy, w, core, 0.6 * fade);
  l.line(cx, cy, cx + d * reach, cy + reach * 0.45, w * 1.3, core, 0.95 * fade);
  if (reduced) return;
  const ax = cx + d * reach, ay = cy + reach * 0.45, head = R * 0.38;
  l.tri(ax + d * head * 0.4, ay + head * 0.18, ax - d * head, ay - head * 0.1, ax - d * head * 0.55, ay + head * 0.75, reflect, 0.95 * fade);
  l.ring(cx, cy, R * (0.25 + 0.5 * out), Math.max(u, R * 0.07 * (1 - t)), reflect, 0.7 * fade);
}

/** Clash: two half rings meeting head on, split by a vertical crack. */
function paintClash(l: PrimList, s: Shape, cx: number, cy: number, u: number, reduced: boolean): void {
  const { ink, core, clash } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.2, out = 1 - (1 - t) ** 2, R = s.size * u, w = Math.max(u, R * 0.15 * (1 - t));
  l.disc(cx, cy, R * (0.8 + 0.4 * out), ink, 0.3 * fade);
  for (const side of [-1, 1]) {
    const face = side > 0 ? 0 : Math.PI;
    l.arc(cx - side * R * 0.55 * (1 - out), cy, R * (0.6 + 0.5 * out), face - 1.1, face + 1.1, w, side > 0 ? clash : core, 0.95 * fade);
  }
  l.line(cx, cy - R * (0.6 + out), cx, cy + R * (0.6 + out), Math.max(u, R * 0.1 * (1 - t)), core, 0.95 * fade);
  if (reduced) return;
  for (let i = 0; i < 4; i++) {
    const a = (i < 2 ? -1 : 1) * Math.PI / 2 + (hash01(s.seed, i) - 0.5) * 1.4, d = R * (0.5 + 1.2 * out), size = R * 0.11 * (1 - t * 0.6);
    const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d;
    l.tri(px, py - size, px - size, py + size, px + size, py + size, clash, 0.85 * fade);
  }
}

/** Footwork: a ground streak plus a few puffs. dirX is the side the dust is thrown toward. */
function paintDust(l: PrimList, s: Shape, cx: number, cy: number, u: number): void {
  const { dust, dustShade } = IMPACT_COLORS;
  const t = s.age / s.life, fade = (1 - t) ** 1.4, out = 1 - (1 - t) ** 2, R = s.size * u, d = s.dirX >= 0 ? 1 : -1;
  const puff = (i: number, px: number, py: number, r: number) => {
    l.disc(px, py, r * 1.25, dustShade, 0.2 * fade);
    l.disc(px, py, r, dust, (0.5 - 0.05 * i) * fade);
  };
  const w = Math.max(u, R * 0.1 * (1 - t));
  if (s.dust === 'wall') {
    l.line(cx, cy - R * (0.5 + 0.9 * out), cx, cy + R * (0.5 + 0.9 * out), w * 1.4, dust, 0.7 * fade);
    for (let i = 0; i < 4; i++) {
      puff(i, cx + d * R * (0.2 + 0.7 * out) * (0.5 + hash01(s.seed, i)), cy + (i - 1.5) / 1.5 * R * (0.5 + 0.8 * out),
        R * (0.2 + 0.1 * hash01(s.seed, i + 9)) * (1 - 0.4 * t));
    }
    return;
  }
  const both = s.dust === 'jump' || s.dust === 'land' || s.dust === 'slam', span = R * (0.5 + 1.1 * out);
  if (both) l.line(cx - span, cy, cx + span, cy, w, dust, 0.6 * fade);
  else l.line(cx, cy, cx + d * span * 1.3, cy, w, dust, 0.6 * fade);
  const puffs = s.dust === 'slam' ? 6 : both ? 4 : s.dust === 'run' ? 3 : 2;
  for (let i = 0; i < puffs; i++) {
    const side = both ? i % 2 ? 1 : -1 : d;
    puff(i, cx + side * R * (0.35 + 0.75 * hash01(s.seed, i)) * (0.4 + out), cy - R * (0.08 + 0.5 * hash01(s.seed, i + 20)) * out,
      R * (0.16 + 0.12 * hash01(s.seed, i + 40)) * (1 - 0.35 * t));
  }
  if (s.dust !== 'slam') return;
  for (let i = 0; i < 3; i++) {
    const px = cx + (hash01(s.seed, i + 60) - 0.5) * R * 2.2 * out, py = cy - R * (0.9 + 0.8 * hash01(s.seed, i + 70)) * (out - t * t), size = R * 0.09 * (1 - t * 0.6);
    l.tri(px, py - size, px - size, py + size, px + size, py + size, dust, 0.8 * fade);
  }
}
