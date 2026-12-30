import { GROUND_Y, SUBPIXEL, type FighterState, type FrameData, type MoveData, type MoveType, type StateId, type WorldState } from '@core/index';
import { IMPACT_COLORS, fighterAccent, type DustKind, type ImpactFeel, type PrimList } from './impactFeel';

/** What the previous logic step looked like; the only memory footwork cues need. */
export interface Seen { state: StateId; stateFrame: number; airborne: boolean; x: number; vx: number; vy: number; facing: number }
export interface FootCue { kind: DustKind; x: number; y: number; dirX: number; size: number; thud: number; thudX: number; thudY: number }

const seen = (f: FighterState): Seen => ({ state: f.state, stateFrame: f.stateFrame, airborne: f.airborne, x: f.x, vx: f.vx, vy: f.vy, facing: f.facing });
const cue = (kind: DustKind, x: number, y: number, dirX: number, size: number, thud = 0, thudX = 0, thudY = 1): FootCue =>
  ({ kind, x, y, dirX, size, thud, thudX, thudY });
const GROUNDED_STOP: ReadonlySet<StateId> = new Set(['idle', 'crouch', 'walk_fwd', 'walk_back']);
const STRIDE: ReadonlySet<StateId> = new Set(['dash', 'walk_fwd', 'walk_back']);
const RUSH: ReadonlySet<StateId> = new Set(['dash', 'backdash', 'roll_fwd', 'roll_back', 'attack']);

/** At most one cue per fighter and step, heaviest first. Positions are world subpixels. */
export function footworkCue(prev: Seen, f: FighterState): FootCue | null {
  const half = f.def.pushboxStand[2] * SUBPIXEL / 2;
  if (prev.state === 'hit_air' && f.state === 'hit_air' && !f.justHit && prev.vx !== 0 && Math.sign(f.vx) === -Math.sign(prev.vx)) {
    const wall = Math.sign(prev.vx);
    return cue('wall', f.x + wall * half, f.y + f.def.pushboxStand[1] * SUBPIXEL / 2, -wall, 18, 2, wall, 0);
  }
  if (prev.airborne && !f.airborne) {
    if (f.state === 'ko') return cue('slam', f.x, f.y, 1, 20, 1.8);
    if (f.state === 'knockdown') return cue('slam', f.x, f.y, 1, 16, 1.2);
    // A teched fall or a long drop lands harder than a hop, but neither shakes the screen.
    return cue('land', f.x, f.y, 1, f.state === 'getup' || prev.vy >= 8.5 * SUBPIXEL ? 12 : 8);
  }
  if (prev.state === 'prejump' && f.airborne) return cue('jump', prev.x, GROUND_Y, 1, 8);
  if (f.state === 'dash' && prev.state !== 'dash') return cue('run', f.x - f.facing * half, f.y, -f.facing, 10);
  if (f.state === 'backdash' && prev.state !== 'backdash') return cue('run', f.x + f.facing * half, f.y, f.facing, 9);
  if ((f.state === 'roll_fwd' || f.state === 'roll_back') && prev.state !== f.state) {
    const travel = f.state === 'roll_fwd' ? f.facing : -f.facing;
    return cue('run', f.x - travel * half, f.y, -travel, 8);
  }
  if (prev.state === 'dash' && prev.stateFrame >= 8 && GROUNDED_STOP.has(f.state)) return cue('skid', f.x + prev.facing * half, f.y, prev.facing, 11);
  if (f.facing !== prev.facing && !f.airborne && STRIDE.has(prev.state)) return cue('skid', f.x, f.y, prev.facing, 8);
  return null;
}

/** Dashes, rolls and lunging attacks leave a trail in proportion to the distance really covered. */
export function speedGhostDue(prev: Seen, f: FighterState, frame: number): boolean {
  if (!RUSH.has(f.state) || f.hitstop > 0) return false;
  const speed = Math.abs(f.x - prev.x) / SUBPIXEL;
  // Anything faster than a screen-crossing move is a reset or a side switch, not travel.
  if (speed < 2.8 || speed > 40) return false;
  return frame % (f.state === 'attack' && speed >= 5 ? 2 : 3) === 0;
}

const LOCOMOTION: ReadonlySet<string> = new Set(['idle', 'walk_fwd', 'walk_back', 'crouch', 'dash']);
const REACTIONS: ReadonlySet<string> = new Set(['hit_stand', 'hit_crouch', 'hit_air', 'block_stand', 'block_crouch']);

/**
 * Logic frames the previous drawing lingers when a pose is replaced; 0 leaves no ghost.
 * Sparse actions get a short dissolve, while looping steps stay crisp.
 */
export function poseGhostLife(from: string, to: string, acting: boolean): number {
  if (from === to) return acting ? 2 : 0;
  if (LOCOMOTION.has(from) && LOCOMOTION.has(to)) return 0;
  if (to === 'win' || from === 'win' || to === 'ko' || from === 'knockdown') return 0;
  return REACTIONS.has(to) || acting ? 3 : 2;
}

export class MotionFlow {
  private readonly before: [Seen | null, Seen | null] = [null, null];
  private steps = 0;

  reset(): void {
    this.before[0] = this.before[1] = null;
    this.steps = 0;
  }

  /** False until a real step follows a reset, so a round or training reset never leaves a ghost. */
  get live(): boolean { return this.steps > 0; }

  /** Call once per logic step. Returns one bit per player that should drop a speed afterimage. */
  step(world: WorldState, feel: ImpactFeel, reduced: boolean): number {
    this.steps++;
    let ghosts = 0;
    for (const f of world.fighters) {
      const prev = this.before[f.player];
      if (prev && !reduced && world.phase !== 'intro') {
        const dust = footworkCue(prev, f);
        if (dust) {
          feel.dust(dust.kind, dust.x, dust.y, dust.dirX, dust.size, world.frame);
          if (dust.thud > 0) feel.thud(dust.thud, dust.thudX, dust.thudY, world.frame, reduced);
        }
        if (speedGhostDue(prev, f, world.frame)) ghosts |= 1 << f.player;
      }
      this.before[f.player] = seen(f);
    }
    return ghosts;
  }
}

const TRAIL_FRAMES = 6;
const TRAIL_POWER: Readonly<Record<MoveType, number>> = {
  normal: 0.55, command_normal: 0.7, blowback: 0.85, throw: 0, special: 0.9, super: 1, ultimate: 1,
};
const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 2;

/**
 * A brief streak along the limb's travel during active frames. Its age is the move's own
 * stateFrame, so the streak freezes with hitstop and never needs a clock of its own.
 * rootX/rootY are the fighter's foot point on screen; unit is screen pixels per design pixel.
 */
export function swingTrail(list: PrimList, f: FighterState, move: MoveData, rootX: number, rootY: number, unit: number): void {
  let start = 0, frame: FrameData | null = null;
  for (const item of move.frames) {
    if (f.stateFrame < start + item.duration) { frame = item; break; }
    start += item.duration;
  }
  const box = frame?.hitboxes?.[0], power = TRAIL_POWER[move.type];
  const age = f.stateFrame - start;
  if (!frame || !box || power <= 0 || age < 0 || age >= TRAIL_FRAMES) return;
  // Once this segment has connected, the contact mark takes over.
  const landed = (f.hitMask & (1 << (frame.hitId ?? 1))) !== 0;
  const strength = power * (move.type === 'normal' && move.hitstop <= 8 ? 0.75 : 1);
  const k = (1 - age / TRAIL_FRAMES) * (landed ? 0.5 : 1), alpha = (0.35 + 0.5 * strength) * k;
  const S = unit * 2, d = f.facing, color = fighterAccent(f.def), { ink, core } = IMPACT_COLORS;
  const [bx, by, bw, bh] = box;
  const X = (x: number) => rootX + d * x * S, Y = (y: number) => rootY + y * S;
  const mid = by + bh / 2;
  if (bw >= bh * 1.6) {
    // A connected thrust must not draw through the defender to its whiff range.
    const span = landed ? Math.min(bw, bh * 0.55) : bw;
    const head = bx + span * easeOut((age + 1) / 2), tail = bx + span * Math.min(0.85, age / TRAIL_FRAMES * 1.1);
    const w = Math.max(1.5, Math.min(5, bh * 0.12)) * unit * (0.6 + 0.6 * strength);
    list.line(X(tail), Y(mid), X(head), Y(mid), w + 2 * unit, ink, 0.26 * k);
    list.line(X(tail), Y(mid), X(head), Y(mid), w, color, alpha);
    for (const side of [-1, 1]) {
      const y = mid + side * bh * 0.32;
      list.line(X(tail + (head - tail) * 0.35), Y(y), X(head - span * 0.08), Y(y), Math.max(unit, w * 0.45), core, alpha * 0.7);
    }
    list.tri(X(head), Y(mid), X(tail), Y(mid) - w * 0.65, X(tail), Y(mid) + w * 0.65, core, alpha);
    return;
  }
  // Sweep: an arc around the torso through the far side of the box.
  const stance = move.input.stance;
  const torso = stance === 'air' ? f.def.pushboxAir[1] + f.def.pushboxAir[3] / 2
    : (stance === 'crouch' ? f.def.pushboxCrouch[1] : f.def.pushboxStand[1]) * 0.55;
  const far = bx + bw, r = Math.hypot(far, mid - torso);
  if (r < 6) return;
  const low = Math.atan2(by + bh - torso, far), high = Math.atan2(by - torso, far);
  const pad = bh >= bw * 1.25 ? 0.12 : 0.3, rising = move.knockback.y < 0 && bh >= bw;
  const from = rising ? low + pad : high - pad, to = rising ? high - pad : low + pad;
  const at = (p: number) => { const a = from + (to - from) * p; return d === 1 ? a : Math.PI - a; };
  const head = at(easeOut((age + 1) / 3)), tail = at(Math.min(0.9, age / TRAIL_FRAMES));
  const w = Math.max(1.5, Math.min(4.5, r * 0.06)) * unit * (0.6 + 0.6 * strength);
  const cx = rootX, cy = Y(torso), R = r * S;
  list.arc(cx, cy, R, tail, head, w + 2 * unit, ink, 0.26 * k);
  list.arc(cx, cy, R, tail, head, w, color, alpha);
  list.arc(cx, cy, R * 0.94, tail + (head - tail) * 0.4, head, Math.max(unit, w * 0.5), core, alpha * 0.9);
  if (strength >= 0.85) list.arc(cx, cy, R * 1.08, tail + (head - tail) * 0.2, head, Math.max(unit, w * 0.35), color, alpha * 0.6);
}
