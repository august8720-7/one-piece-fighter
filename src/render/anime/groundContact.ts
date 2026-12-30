import type Phaser from 'phaser';
import type { FighterState } from '@core/index';
import type { FrameAttachments } from '../animations';
import { RENDER_SCALE } from '../screen';
import { softShadow } from '../stage/arenaLight';

interface Footprint { x: number; y: number; width: number }
type AtlasEntry = { frame: { x: number; y: number; w: number; h: number } };
const footprints = new WeakMap<FrameAttachments, Footprint[]>();
const visibleWidths = new WeakMap<FrameAttachments, number>();
const W = 96, H = 10;
const PROFILE = 42;
type Vertex = { x: number; y: number };
const coldOutline = new WeakMap<FrameAttachments, Vertex[]>();

/** Convex boundary of visible art sampled once at atlas install. Keep the
 * corners of occupied cells to cover hats and horns in either orientation. */
export function measureOutline(bytes: Uint8ClampedArray, offset:number, pose:FrameAttachments):Vertex[] {
  const points:Vertex[]=[];
  for(let y=0;y<PROFILE;y++){
    let l=W,r=-1;
    for(let x=0;x<W;x++){
      if(bytes[offset+4*(y*W+x)+3]!<32)continue;
      l=Math.min(x,l);r=Math.max(x,r);
    }
    if(r<l)continue;
    for(const col of [l,r+1])for(const row of [y,y+1]){
      points.push({x:pose.size.width*col/W-pose.root.x,y:pose.size.height*row/PROFILE-pose.root.y});
    }
  }
  if(points.length<3)return [];
  points.sort((a,b)=>a.x-b.x||a.y-b.y);
  const half=(vertices:Vertex[])=>{
    const hull:Vertex[]=[];
    for(const point of vertices){
      while(hull.length>1) {
        const a=hull[hull.length-2]!,b=hull.at(-1)!;
        if ((b.x-a.x)*(point.y-a.y)>(b.y-a.y)*(point.x-a.x))break;
        hull.pop();
      }
      hull.push(point);
    }
    hull.pop();
    return hull;
  };
  return [...half(points),...half(points.reverse())];
}

export function iceContour(pose:FrameAttachments,scale:number,face:number):Vertex[]|undefined{
  return coldOutline.get(pose)?.map(({x,y})=>({x:face*x*scale*1.065,y:Math.min(0,y*scale*1.05)}));
}

/** Long punches can have more than a third of their canvas transparent. Ignore only
 * a large blank tail, allowing two extra columns around the sampled silhouette. */
export function occupiedWidth(bytes: Uint8ClampedArray, offset: number, width: number): number {
  for (let x = W - 1; x >= 0; x--) {
    for (let y = 0; y < PROFILE; y++) {
      if (bytes[offset + 4 * (y * W + x) + 3]! > 6) {
        return x > W * 0.85 ? width : Math.ceil(width * (x + 3) / W);
      }
    }
  }
  return width;
}

export const framingWidth = (pose: FrameAttachments): number => visibleWidths.get(pose) ?? pose.size.width;

/** Two widest opaque supports in the lowest strip. Ignore stray specks and sparse outlines.
 * Coordinates stay in drawing space, relative to the real root, before facing and scale. */
export function findSupports(data: Uint8ClampedArray, offset: number, pose: FrameAttachments, top: number, height: number): Footprint[] {
  const result: Footprint[] = [];
  const dx = pose.size.width / W;
  let left = -1, last = -1, bottom = -1;
  for (let x = 0; x <= W; x++) {
    let y = H - 1;
    if (x < W) {
      while (y >= 0 && !(data[offset + (x + y * W) * 4 + 3]! > 102)) y--;
      if (y >= 0) {
        if (left < 0) left = x;
        last = x;
        bottom = Math.max(bottom, y);
        continue;
      }
    }
    if (left < 0 || (x < W && x - last < 2)) continue;
    const width = dx * (last - left + 1);
    if (bottom >= 2 && width >= 7 && last > left) {
      result.push({ x: (left + last + 1) * 0.5 * dx - pose.root.x, y: top + (bottom + 1) * height / H - pose.root.y, width });
    }
    left = last = bottom = -1;
  }
  return result.sort((a, b) => b.width - a.width).slice(0, 2);
}

/** Read a single narrow, downsampled band per drawing at install time. Never copy a
 * body into a shadow or read the canvas inside the render loop. Metadata dies with the page. */
export function measureDrawingExtents(image: CanvasImageSource, frames: Record<string, AtlasEntry>, poses: Record<string, FrameAttachments>): void {
  if (typeof document === 'undefined') return;
  const bands: { pose: FrameAttachments; top: number; height: number; box: AtlasEntry['frame']; reaction:boolean }[] = [];
  for (const [name, { frame: box }] of Object.entries(frames)) {
    const pose = poses[name];
    if (!pose || footprints.has(pose)) continue;
    const depth = Math.min(24, Math.max(8, Math.round(box.h * 0.055)));
    const top = Math.max(0, Math.floor(pose.root.y) - depth);
    const height = Math.min(box.h, Math.ceil(pose.root.y + 4)) - top;
    if (height > 4) bands.push({ pose, top, height, box, reaction:/\/hit_(stand|crouch)\//.test(name) });
  }
  if (!bands.length) return;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  const wide = bands.filter(({ box,reaction }) => reaction || (box.w > 550 && box.w > box.h * 1.6));
  const start = H * bands.length;
  canvas.height = start + PROFILE * wide.length;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  try {
    bands.forEach(({ top, height, box }, i) => ctx.drawImage(image, box.x, box.y + top, box.w, height, 0, i * H, W, H));
    wide.forEach(({ box }, i) => ctx.drawImage(image, box.x, box.y, box.w, box.h, 0, start + i * PROFILE, W, PROFILE));
    const bytes = ctx.getImageData(0, 0, W, canvas.height).data;
    bands.forEach(({ pose, top, height }, i) => footprints.set(pose, findSupports(bytes, i * W * H * 4, pose, top, height)));
    wide.forEach(({pose,box,reaction},i)=>{
      const offset=(start+i*PROFILE)*W*4;
      if(reaction) coldOutline.set(pose,measureOutline(bytes,offset,pose));
      if(box.w>550 && box.w>box.h*1.6) visibleWidths.set(pose,occupiedWidth(bytes,offset,box.w));
    });
  } catch {
    // A browser which disallows pixel reads can still use the ambient contact shadow.
  }
}

/** Height correction about the supporting edge, in drawing pixels. No stretching. */
export function heelLift(supports: readonly Footprint[], angle: number, facing: 1 | -1): number {
  if (!angle || !supports.length) return 0;
  const s = Math.sin(angle), c = Math.cos(angle);
  let ground = -Infinity, leaned = -Infinity;
  for (const foot of supports) {
    ground = Math.max(ground, foot.y);
    leaned = Math.max(leaned, foot.y * c + facing * foot.x * s + Math.abs(s) * 0.5 * foot.width);
  }
  return leaned - ground;
}

/** One shared falloff texture, three quads per fighter. No new objects while playing. */
export class GroundContact {
  private readonly spots: Phaser.GameObjects.Image[] = [];
  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, private readonly ground: number) {
    for (let i = 0; i < 3; i++) {
      const spot = softShadow(scene);
      if (!spot) break;
      this.spots.push(spot.setVisible(false));
      layer.add(spot);
    }
  }

  owns(node: Phaser.GameObjects.GameObject): boolean { return this.spots.some(s => s === node); }
  hide(): void { for (const spot of this.spots) spot.setVisible(false); }

  draw(f: FighterState, x: number, y: number, pose: FrameAttachments | undefined, scale: number, angle = 0): number {
    const u = RENDER_SCALE;
    const lift = Math.min(1, Math.max(0, (this.ground - y) / (115 * u)));
    const prone = f.state === 'knockdown' || f.state === 'ko';
    const span = f.def.pushboxStand[2] * u * (prone ? 3.65 : 2.75) * (1 - 0.28 * lift);
    this.spots[0]?.setVisible(true).setPosition(x, this.ground - 1.2 * u)
      .setDisplaySize(span, u * (14 + 3 * lift)).setAlpha(0.49 - 0.34 * lift);
    const supports = pose && !f.airborne && f.state !== 'thrown' && f.state !== 'roll_fwd' && f.state !== 'roll_back'
      ? footprints.get(pose) : undefined;
    const rise = angle && supports ? heelLift(supports, angle, f.facing) * scale : 0;
    for (let i = 1; i < this.spots.length; i++) {
      const spot = this.spots[i]!, contact = supports?.[i - 1];
      if (!contact || lift || Math.abs(contact.x * scale) > span * 0.55) { spot.setVisible(false); continue; }
      const footLift = angle ? Math.max(0, rise - Math.sin(angle) * f.facing * contact.x * scale) : 0;
      spot.setVisible(true).setPosition(x + f.facing * contact.x * scale, this.ground + contact.y * scale - u * 0.32)
        .setDisplaySize(Math.min(span, contact.width * scale * 1.85 + 6 * u), u * 6.2).setAlpha(0.69 / (1 + footLift / u));
    }
    return rise;
  }
}
