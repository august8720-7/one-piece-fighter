import { SUBPIXEL, type BoxPx, type FighterState, type HitEvent } from '@core/index';
import type { FrameAttachments } from '../animations';

type Striker = Pick<FighterState, 'x' | 'y' | 'facing'>;

/** Confine a visible spark to the actual pre-reaction collision, even in a trade.
 * Never substitute a new contact in the simulation, score, sound or replay. */
function inside(hit: HitEvent, x: number, y: number): HitEvent {
  const box = hit.overlap;
  if (!box || box.w <= 0 || box.h <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return hit;
  const wx = Math.max(box.x, Math.min(box.x + box.w, Math.round(x)));
  const wy = Math.max(box.y, Math.min(box.y + box.h, Math.round(y)));
  return wx === hit.x && wy === hit.y ? hit : { ...hit, x: wx, y: wy };
}

/** The shin crosses a close opponent before the toe. Project the front of the
 * shoe back into the intersection, on the same side as the real striking foot. */
export function kickContact(hit: HitEvent, actor: Striker, pose: FrameAttachments | undefined, density: number): HitEvent {
  if (!pose || !hit.overlap || hit.projectile || !Number.isFinite(density) || density <= 0) return hit;
  const { attack_foot_tip: tip, attack_ankle: ankle } = pose.sockets;
  if (!tip || !ankle || (tip.x === ankle.x && tip.y === ankle.y)) return hit;
  const unit = SUBPIXEL / (density * 2);
  return inside(hit, actor.x + actor.facing * unit * ((tip.x + ankle.x) / 2 - pose.root.x),
    actor.y + unit * ((tip.y + ankle.y) / 2 - pose.root.y));
}

/**
 * A stretched punch can cross the defender before the wrist. Project the already
 * resolved contact X onto this frame's shoulder–wrist segment. Keep the visual
 * spark inside the active box, never alter simulation events or estimate missing art.
 */
const EXTENDED = new Set(['sp_gatling', 'st_c', 'sp_bazooka', 'sp_rifle', 'sp_storm', 'sp_gigant_pistol', 'ult_red_hawk',
  'sp_daifunka', 'sp_daifunka_ren']);
export const extendedPunch = (id: string): boolean => EXTENDED.has(id);

export function armContact(hit: HitEvent, striker: Striker,
  pose: FrameAttachments | undefined, density: number, boxes?: readonly BoxPx[]): HitEvent {
  if (!pose || hit.projectile || !extendedPunch(hit.moveId) || !(density > 0) || !Number.isFinite(density)) return hit;
  const { shoulder, wrist, fist, palm, fist_tip } = pose.sockets;
  if (!shoulder || !wrist || !(wrist.x > shoulder.x)) return hit;
  const relativeX = (hit.x - striker.x) * striker.facing / SUBPIXEL;
  const relativeY = (hit.y - striker.y) / SUBPIXEL;
  const box = boxes?.find(([x, y, width, height]) => relativeX >= x && relativeX <= x + width
    && relativeY >= y && relativeY <= y + height);
  if (!box) return hit;
  const authoredEnd = fist ?? palm ?? wrist;
  if (hit.overlap && (hit.moveId === 'sp_gatling' || hit.moveId === 'sp_storm' || (hit.moveId === 'st_c' && fist)) && (palm || fist)) {
    const unit = SUBPIXEL / (2 * density);
    return inside(hit, striker.x + (authoredEnd.x - pose.root.x) * unit * striker.facing,
      striker.y + (authoredEnd.y - pose.root.y) * unit);
  }
  const local = relativeX * 2 * density + pose.root.x;
  // A palm socket marks the centre, not the knuckles. Accept the painted tip
  // beyond the palm, but never project onto open air outside its source frame.
  const end = Math.min(pose.size.width, fist_tip?.x ?? authoredEnd.x + (palm || fist ? 28 : 4) * density);
  if (local > end || local < shoulder.x) return hit;
  const t = Math.min(1, (local - shoulder.x) / (wrist.x - shoulder.x));
  const line = (shoulder.y + (wrist.y - shoulder.y) * t - pose.root.y) / (2 * density);
  if (!Number.isFinite(line)) return hit;
  // A magma fist has a substantial radius. Keep a low parry near its guard point
  // rather than moving the spark all the way up to the centre of the drawing.
  const height = fist_tip || hit.kind === 'block' ? relativeY + Math.max(-11, Math.min(11, line - relativeY)) : line;
  const y = Math.max(box[1], Math.min(box[1] + box[3], height));
  const py = striker.y + Math.round(y * SUBPIXEL);
  return hit.overlap ? inside(hit, hit.x, py) : { ...hit, y: py };
}
