import type { FrameAttachments } from './animations';
import { framingWidth } from './anime/groundContact';
import { SUBPIXEL, type FighterState } from '@core/index';

/** Keep a crossing roll or a short grounded fighter in front of a taller body.
 * Throws use their own explicit foreground layers. Only the paint order changes. */
export function prioritizeSilhouette(f: FighterState, rival: FighterState, poseHeight?: number): boolean {
  if (f.state === 'thrown' || f.state === 'throw' || rival.state === 'thrown' || rival.state === 'throw') return false;
  const gap = Math.abs(f.x - rival.x);
  // The continuous magma extends behind a guard. Keep the guard arm and face visible
  // while the contact spark in front still locates the strike. Do not reorder misses.
  if (gap > 49 * SUBPIXEL && rival.def.id === 'akainu' && rival.state === 'attack' && rival.hitMask
    && (rival.moveId === 'sp_daifunka' || rival.moveId === 'sp_daifunka_ren' || rival.moveId === 'st_c')
    && (f.state === 'block_stand' || f.state === 'block_crouch' || f.state === 'hit_stand' || f.state === 'hit_crouch')) return true;
  if (gap > 49 * SUBPIXEL || f.airborne || rival.airborne) return false;
  // Some guards are drawn almost upright. Putting those coats above the incoming
  // arm hides the attacker. A truly low roll keeps its existing crossover layer.
  if (rival.state === 'attack' && (f.state === 'block_stand' || f.state === 'block_crouch'
    || f.state === 'hit_stand' || f.state === 'hit_crouch' || f.state === 'crouch') && poseHeight !== undefined) {
    return poseHeight + 12 < rival.def.pushboxStand[3];
  }
  return silhouetteHeight(f) + 12 < silhouetteHeight(rival);
}

function silhouetteHeight(f: FighterState): number {
  switch (f.state) {
    case 'roll_fwd': case 'roll_back': case 'knockdown': case 'ko': return 30;
    case 'getup': case 'crouch': case 'hit_crouch': case 'block_crouch': return f.def.pushboxCrouch[3];
    default: return f.def.pushboxStand[3];
  }
}

export interface FightBounds { left: number; top: number; right: number; bottom: number }
export interface FightFraming { zoom: number; centerX: number; offsetX: number; offsetY: number }
export interface FramingViewport { width: number; groundY: number; top: number; sideMargin: number; preferredZoom?: number }

/** Bounds in the unscaled fight display. Mirroring uses the same explicit foot root as the sprite. */
export function frameFramingBounds(frame: FrameAttachments, x: number, y: number, facing: 1 | -1, scale: number): FightBounds {
  const firstX = -frame.root.x * scale * facing;
  const lastX = (framingWidth(frame) - frame.root.x) * scale * facing;
  return {
    left: x + Math.min(firstX, lastX), right: x + Math.max(firstX, lastX),
    top: y - frame.root.y * scale, bottom: y + (frame.size.height - frame.root.y) * scale,
  };
}

export function unionFightBounds(bounds: readonly FightBounds[]): FightBounds | null {
  if (!bounds.length) return null;
  return {
    left: Math.min(...bounds.map(box => box.left)), right: Math.max(...bounds.map(box => box.right)),
    top: Math.min(...bounds.map(box => box.top)), bottom: Math.max(...bounds.map(box => box.bottom)),
  };
}

/** Fits artwork, not collision boxes. Pulling out is immediate enough to preserve edges; returning is gradual. */
export function fitFightFraming(bounds: FightBounds | null, view: FramingViewport, previous?: FightFraming, elapsedFrames = 1): FightFraming {
  const center = view.width / 2;
  if (!bounds) return { zoom: 1, centerX: center, offsetX: 0, offsetY: 0 };
  const usableWidth = Math.max(1, view.width - view.sideMargin * 2);
  const upperHeight = Math.max(1, view.groundY - view.top);
  const preferred = view.preferredZoom ?? 1;
  const required = Math.min(preferred, usableWidth / Math.max(1, bounds.right - bounds.left), upperHeight / Math.max(1, view.groundY - bounds.top));
  const blend = 1 - Math.exp(-Math.max(0, Math.min(6, elapsedFrames)) / 12);
  const zoom = previous ? Math.min(required, previous.zoom + (preferred - previous.zoom) * blend) : required;
  const halfWidth = usableWidth / (2 * zoom);
  const lowerCenter = bounds.right - halfWidth;
  const upperCenter = bounds.left + halfWidth;
  const preferredCenter = previous ? previous.centerX + (center - previous.centerX) * blend : center;
  const centerX = Math.max(lowerCenter, Math.min(upperCenter, preferredCenter));
  return { zoom, centerX, offsetX: center - centerX * zoom, offsetY: view.groundY * (1 - zoom) };
}

/**
 * A brief lean toward a contact, applied on top of the fitted framing for display only.
 * focusX is a coordinate inside the world layer. The foot line stays where it is, and the
 * push-in gives way before any fitted artwork would leave the screen or climb under the HUD.
 */
export function punchFraming(framing: FightFraming, punch: number, focusX: number, view: FramingViewport, bounds: FightBounds | null): FightFraming {
  if (!(punch > 1)) return framing;
  const focus = Math.max(view.sideMargin, Math.min(view.width - view.sideMargin, focusX * framing.zoom + framing.offsetX));
  let scale = punch;
  if (bounds) {
    const left = bounds.left * framing.zoom + framing.offsetX, right = bounds.right * framing.zoom + framing.offsetX;
    const top = bounds.top * framing.zoom + framing.offsetY;
    if (left < focus) scale = Math.min(scale, focus / (focus - left));
    if (right > focus) scale = Math.min(scale, (view.width - focus) / (right - focus));
    if (top < view.groundY) scale = Math.min(scale, (view.groundY - view.top) / (view.groundY - top));
  }
  if (!(scale > 1)) return framing;
  const zoom = framing.zoom * scale;
  return { zoom, centerX: framing.centerX, offsetX: focus - (focus - framing.offsetX) * scale, offsetY: view.groundY * (1 - zoom) };
}
