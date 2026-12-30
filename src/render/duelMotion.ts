import { SUBPIXEL, type MoveData, type FighterState, type BoxPx } from '@core/index';

export type ActionBeat = { start:number; end:number; hit:number; boxes:readonly BoxPx[] };
interface Timing {
  beats: ActionBeat[];
  first: number;
  last: number;
  length: number;
}
const timings = new WeakMap<MoveData, Timing>();
const clamp = (t: number) => Math.max(0,Math.min(1,t));
const ease = (t: number) => t*t*(3-2*t);

/** Every blow has a real active interval. Detached attacks use their actual
 * release ticks. The attacker's recovery must not restart the last volley. */
export function moveTiming(move: MoveData): Timing {
  const cached = timings.get(move);
  if (cached) return cached;
  let frame=0;
  const beats: ActionBeat[]=[];
  for (const segment of move.frames) {
    const boxes=segment.hitboxes;
    if (boxes?.length) beats.push({start:frame, end:frame+segment.duration, hit:segment.hitId??1, boxes});
    frame+=segment.duration;
  }
  if (!beats.length && move.projectiles?.length) {
    const unique=[...new Set(move.projectiles.map(p=>p.frame))].sort((a,b)=>a-b);
    for (const start of unique) beats.push({start,end:start+1,hit:beats.length+1,boxes:[]});
  }
  const start = beats[0]?.start ?? Math.min(frame-1, Math.max(1,Math.round(frame*.22)));
  const last = beats.at(-1)?.end ?? Math.min(frame,Math.max(start+1,move.invuln??Math.round(frame*.6)));
  const timing={beats,first:start,last,length:frame};
  timings.set(move,timing);
  return timing;
}

export function beatAt(move:MoveData, tick:number):ActionBeat | undefined {
  const {beats}=moveTiming(move);
  for (let i=beats.length-1;i>=0;i--) if (beats[i]!.start<=tick) return beats[i];
  return undefined;
}

/** Rigid lean around the actual foot pivot. The existing support scan raises the
 * pivot by the rotated sole depth, so neither foot drops below the platform.
 * No deformation, new body drawings or offset to a live collision pose. */
export function weightShift(f:FighterState, rival:FighterState, move:MoveData|null|undefined, cycle:number):number {
  const t=f.stateFrame;
  const side=f.facing;
  if (f.airborne || f.hitstop || f.justHit || f.justBlocked) return 0;
  const size=Math.max(.75, Math.min(1.25,100 / f.def.pushboxStand[3]));
  const distance = Math.abs(rival.x-f.x) / SUBPIXEL;
  const close = ease(clamp((80-distance)/40));
  const still = (v:FighterState) => v.state==='idle'||v.state==='walk_fwd'||v.state==='walk_back';
  const leanBack = still(rival) ? .047*close : 0;
  if (f.state==='idle') {
    const breath = Math.sin((t+f.player*19)*Math.PI/55)*.008;
    return side*(breath-leanBack)*size;
  }
  if (f.state==='walk_fwd'||f.state==='walk_back') {
    const dir=f.state==='walk_fwd'?1:-1;
    const sway=Math.sin(cycle*Math.PI*2)*.014 + Math.sin(cycle*Math.PI*4)*.008;
    const launch=.023*(1-ease(clamp(t/8)));
    return side*size*((.019+launch)*dir+sway-leanBack*1.25);
  }
  if (f.state==='dash') return side*size*(.042+.03*Math.exp(-t/5)+Math.sin(t*.87)*.012);
  if (f.state==='backdash') return -side*.046*(1-ease(clamp(t/14)));
  if (f.state==='landing') return side*.029*(1-ease(clamp(t/3)));
  if (f.state!=='attack' || !move || move.throwData || move.reflect || move.dodge || move.install) return 0;
  const { first,last,length }=moveTiming(move);
  const power=move.type==='ultimate'?.067:move.type==='super'?.052:move.type==='special'?.036:.018;
  if (t<first && first>=3) {
    const load=(t+.25)/first;
    // Pull back through the windup and accelerate toward the authored contact.
    return -side*power*size*Math.sin(Math.PI*load)*(.5+load);
  }
  if (t>=last && length-last>4) {
    const settle=clamp((t-last+.5)/(length-last));
    const kick=move.projectiles?.length?-.8:1;
    return side*power*size*kick*Math.sin(settle*2*Math.PI)*Math.exp(-2.5*settle)*.85;
  }
  return 0;
}
