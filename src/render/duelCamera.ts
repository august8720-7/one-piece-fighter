import { SUBPIXEL, WIDE_LIMITS, type WorldState } from '@core/index';
import type { FightBounds, FightFraming, FramingViewport } from './fightFraming';
import { RENDER_SCALE } from './screen';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A shot tracks the two roots in world units, not the changing silhouette of a sword.
 * Actual artwork may force a wider shot or stop a pan. The foot line is invariant. */
export class DuelCamera {
  private center = 0;
  private scale = 0;
  private last = -1;
  private round = -1;

  reset(): void {
    this.last = -1;
    this.scale = 0;
    this.center = 0;
  }

  fit(w: WorldState, view: FramingViewport, box: FightBounds | null, reduced: boolean): FightFraming {
    const middle = w.cameraX / SUBPIXEL;
    const gap = Math.abs(w.fighters[0].x - w.fighters[1].x) / SUBPIXEL;
    const near = reduced ? .86 : .94;
    const pull = smooth(clamp((gap - 130) / 435, 0, 1));
    const desired = near - (near - .675) * pull;
    const width = view.width - 2 * view.sideMargin;
    const fit = box ? Math.min(width / Math.max(1, box.right - box.left),
      (view.groundY - view.top) / Math.max(1, view.groundY - box.top)) : 1;
    const snap = !this.scale || w.round !== this.round || w.frame < this.last || w.frame - this.last > 12;
    const dt = clamp(w.frame - this.last, 0, 5);
    const easing = 1 - Math.exp(-dt / (desired < this.scale ? 4 : 16));
    this.scale = Math.min(fit, snap ? desired : this.scale + (desired - this.scale) * easing);
    const half = view.width / (2 * RENDER_SCALE * this.scale);
    // Keep the actual wall near the edge, with room for coats and weapon backs.
    const limit = Math.max(0, WIDE_LIMITS.right / SUBPIXEL - half * .80);
    const wanted = clamp(middle, -limit, limit);
    const difference = wanted - this.center;
    const free = reduced ? 12 : 5;
    const lag = difference - clamp(difference, -free, free);
    this.center = snap ? wanted : this.center + lag * (1 - Math.exp(-dt / (reduced ? 8 : 4.5)));
    this.center = clamp(this.center, -limit, limit);
    const mid = view.width * .5;
    if (box) {
      const margin = width / (2 * this.scale);
      this.center = clamp(this.center, middle + (box.right - mid - margin) / RENDER_SCALE,
        middle + (box.left - mid + margin) / RENDER_SCALE);
    }
    this.last = w.frame;
    this.round = w.round;
    const centerX = mid + (this.center - middle) * RENDER_SCALE;
    return {zoom:this.scale, centerX, offsetX:mid - centerX * this.scale, offsetY:view.groundY * (1 - this.scale)};
  }
}

/** Include the small impact push in the ground projection, but never the HUD. */
export function groundCameraX(midpoint: number, framing: FightFraming, width: number): number {
  return midpoint + (((width*.5 - framing.offsetX) / framing.zoom) - width*.5) * SUBPIXEL / RENDER_SCALE;
}
