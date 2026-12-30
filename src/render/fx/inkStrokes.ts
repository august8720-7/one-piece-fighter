import type Phaser from 'phaser';
import type { Style } from './duelStyle';

export type Brush = Phaser.GameObjects.Graphics;
export type Vec = {x:number; y:number};
export const TAU = Math.PI*2;
export const unit = (n:number) => Math.max(0,Math.min(1,n));
export const out = (n:number) => 1-(1-unit(n))**3;
export function noise(seed:number, i:number) {
  const v=Math.sin(32.429*seed+48.347*i)*17339.2;
  return v-Math.floor(v);
}

/** Two triangles per span, sharing the tangent at each joint. The open ends
 * taper to zero. A coloured underpaint, narrow ink edge and hot core share
 * the same curve, so a highlight can't separate when the direction flips. */
export function ribbon(g:Brush, points:Vec[], width:number, color:number, alpha:number, bias=.3) {
  if (points.length<2 || alpha<=.012 || width<=.04) return;
  g.fillStyle(color,unit(alpha));
  let lx=points[0]!.x, ly=points[0]!.y, rx=lx, ry=ly;
  const last=points.length-1;
  for(let i=1;i<=last;i++){
    const prev=points[i-1]!, curr=points[i]!, next=points[Math.min(i+1,last)]!;
    const dx=next.x-prev.x, dy=next.y-prev.y;
    const u=i/last, edge=i===last?0:Math.sin(Math.PI*u)**.72;
    const k=.5*width*edge*(1+bias*(u*2-1))/Math.max(.001,Math.sqrt(dx*dx+dy*dy));
    const ax=curr.x-dy*k, ay=curr.y+dx*k, bx=curr.x+dy*k, by=curr.y-dx*k;
    if(i>1)g.fillTriangle(lx,ly,rx,ry,ax,ay);
    if(i<last)g.fillTriangle(rx,ry,bx,by,ax,ay);
    lx=ax;ly=ay;rx=bx;ry=by;
  }
}
export function trace(fn:(t:number)=>Vec, from=0,to=1,count=14):Vec[] {
  const result:Vec[]=[];
  for(let i=0;i<=count;i++)result.push(fn(from+(to-from)*i/count));
  return result;
}

export function stroke(g:Brush, curve:Vec[], width:number, style:Style, strength:number) {
  ribbon(g,curve,width*2.3,style.color,.16*strength);
  ribbon(g,curve,width*1.18,style.edge,.91*strength);
  ribbon(g,curve,width*.88,style.color,.97*strength);
  ribbon(g,curve,width*.32,style.core,strength);
}

/** Tapered spark, with the pointed end aligned to its trajectory. */
export function streak(g:Brush,x:number,y:number,dx:number,dy:number,size:number,c:number,a:number) {
  if(a<.02 || size<=0)return;
  const k = size / Math.max(1, Math.hypot(dx,dy));
  g.fillStyle(c,unit(a)).fillTriangle(x-dy*k,y+dx*k,x+dy*k,y-dx*k,x+dx,y+dy);
}

export function glint(g:Brush, x:number, y:number, radius:number, style:Style, alpha:number, angle=0) {
  if(radius<.3 || alpha<.03)return;
  for(let i=0;i<4;i++){
    const theta=angle+TAU*i/4, len=radius*(i%2===0?1:.56);
    streak(g,x,y,Math.cos(theta)*len,Math.sin(theta)*len,radius*.098,style.color,alpha*.76);
    streak(g,x,y,Math.cos(theta)*len*.90,Math.sin(theta)*len*.9,radius*.052,style.core,alpha);
  }
  g.fillStyle(style.core,alpha).fillCircle(x,y,radius*.102);
}

/** Deterministic branched lightning with a stable fork while the game is frozen. */
export function lightning(g:Brush,x:number,y:number,dx:number,dy:number,style:Style,seed:number,alpha:number,width=1.55) {
  const path=trace(t=>{
    const offset=(noise(seed,Math.floor(t*7+.5))-.5)*Math.sin(Math.PI*t)*.48;
    return {x:x+t*dx-dy*offset,y:y+t*dy+dx*offset};
  },0,1,7);
  ribbon(g,path,width*3.4,style.color,.37*alpha);
  ribbon(g,path,width*1.55,style.edge,alpha);
  ribbon(g,path,width*.75,style.core,.96*alpha);
  const fork=path[3]!;
  const sign=seed%2===0?-1:1;
  const branch=trace(t=>({x:fork.x+t*dx*.36-sign*dy*t*t*.33,y:fork.y+t*dy*.36+sign*dx*t*t*.33}),0,1,3);
  ribbon(g,branch,width*.78,style.color,alpha*.86);
}

export function isVoltage(style:Style) {
  return ['haki','rift','royal','storm','thunder','gravity'].includes(style.element);
}
export function isEdge(style:Style) {
  return ['haki','rift','royal','steel','silver','gold','copper','thunder'].includes(style.element);
}
