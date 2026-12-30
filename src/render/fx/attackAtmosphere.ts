import { GROUND_Y, type WorldState, type FighterState, type MoveData } from '@core/index';
import { moveTiming } from '../duelMotion';
import type { EffectPool, Lens } from './effectPool';
import { noise, out, TAU, unit, type Brush, lightning, streak, trace, ribbon, glint } from './inkStrokes';
import { DUEL_STYLES, type Style } from './duelStyle';
import { STAGE_THEMES, type SceneBeat } from './ultimateTimeline';

type Axis=(p:number)=>number;
const snow=0xf6ffff;
const fireIds=new Set(['kaido','akainu','luffy','sanji']);
const stormIds=new Set(['shanks','rocks','roger','kaido','bigmom','whitebeard']);
const bladeIds=new Set(['gaban','rayleigh','zoro','roger','shanks','rocks']);
const spaceIds=new Set(['blackbeard','garp','fujitora','kizaru','sengoku']);

/** A cast changes the weather behind both actors. Distant effects never
 * acquire hit sparks, float over the controls, or create new collision cues. */
export function scenery(pool:EffectPool,g:Brush,view:Lens,cue:SceneBeat,w:WorldState,sx:Axis,sy:Axis) {
  const {id,facing:d,weight,player}=cue;
  if(weight<=.01)return;
  const t=w.frame-cue.start,age=cue.release===null?-1:w.frame-cue.release;
  const blast=age<0?0:out(age/11),loaded=cue.commitment;
  const peak=cue.lastBeat<0?0:1-unit((w.frame-cue.lastBeat)/18);
  const {accent,light,sky}=STAGE_THEMES[id];
  const style=DUEL_STYLES[id==='gear5'?'luffy':id]!;
  const {width,height,floor,cx}=view;
  const left=cx-width/2,top=floor-height*.78;
  const x=sx(w.fighters[player].x),y=sy(GROUND_Y);
  const sunX=cx+width*(id==='blackbeard'?.043:id==='kizaru'?-.265:id==='rayleigh'?.17:.01)*d;
  const sunY=floor-height*(id==='kizaru'?.697:.54);
  const exposure=weight*(.62+.29*blast);
  const drift=.28*unit(t/96)+.72*blast;
  pool.sky(id,view,exposure,drift,d);
  pool.ink('haze',sunX,sunY,width*.78,height*.83,.86,(.27+.25*peak)*weight,accent,0,true);
  pool.ink('focus',cx,floor-height*.40,width*1.12,height*1.14,1.23,(.22*loaded+peak*.47)*weight,light);
  // A translucent ground line keeps the existing moving floor visible.
  pool.ink('haze',x,y-3,width*.87,39,4.2,(.27+.47*peak)*weight,accent,0,true);
  for(let j=0;j<6;j++){
    const u=(noise(58,j)+t*.002)%1;
    const px=left+width*(d>0?u:1-u),py=floor-height*(.12+noise(34,j)*.24);
    pool.ink('mist',px,py,width*(.31+noise(241,j)*.21),height*.32,1.05,.42*weight*Math.sin(u*Math.PI),j%3?accent:light,0,true);
  }

  if(id==='aokiji'){
    // A distant wall of ice builds up in perspective behind the stage.
    for(let n=0;n<14;n++){
      const u=n/13,px=left+width*u,dist=Math.abs(px-x)/width;
      const growth=out((t-1-12*dist-4*noise(32,n))/22);
      const h=height*(.22+.24*noise(72,n)+.17*Math.abs(u-.5))*growth;
      pool.ink('crag',px,floor-height*.042,width*(.16+.11*noise(6,n)),h,2.1,.94*weight,
        n%3===0?0x93dcff:0xe7ffff,(u-.5)*.38,false,.98,n%2===0);
    }
    for(let i=0;i<10;i++){
      const px=left+i*width/9;
      pool.ink('mist',px,y-21+Math.sin(i+t*.08)*4,width*.33,42+noise(i,3)*32,3.1,weight*.86,0xc3faff);
    }
    for(let i=0;i<4;i++){
      const u=(t*.02+.26*i)%1;
      pool.ink('hail',cx+d*(u-.5)*width*.91,floor-(.19+i*.14)*height+u*32,
        width*.81,height*.47,i%3?5.9:40,weight*Math.sin(u*Math.PI)*.91,snow,.14,true);
    }
    pool.ink('seam',x+d*68,y-4,width*1.74*loaded,height*.49*loaded,3.5,.75*weight,0x91edff);
  }
  if(fireIds.has(id)||id==='bigmom'){
    for(let i=0;i<12;i++){
      const u=i/11,phase=Math.sin(i*2.46+t*.28);
      const h=height*(.23+noise(i,771)*.31+phase*.09)*(.54+.46*blast);
      const px=left+u*width,py=y-height*.056;
      const tint=id==='bigmom'?0xff6833:accent;
      pool.ink('flame',px,py,width*.152,h,2.32,.85*weight,tint,d*.23,false,1,i%2===0);
      pool.ink('flame',px+phase*11,py,width*.136,h*.70,2.41,.68*weight,light,d*.14,true,1,i%2!==0);
    }
  }
  if(stormIds.has(id)){
    for(let j=0;j<4;j++){
      const seed=Math.floor((t+j*6)/9);
      const px=left+width*((j+noise(seed,j))/4);
      const h=height*(.4+.26*noise(j,seed+17));
      const opacity=weight*(.23+.4*peak+.27*noise(24,seed));
      lightning(g,px,top-8,(noise(j,seed)-.5)*110,h,style,71*j+seed,opacity,1.1+peak*1.4);
    }
    if(id==='whitebeard'){
      pool.ink('seam',cx,y-height*.44,width*1.44,height*1.36,4,weight*(.18+.62*blast),0xbbfaff);
    }
  }
  if(spaceIds.has(id)||id==='gear5'||id==='zoro'){
    const disk=id==='blackbeard'||id==='fujitora'||id==='garp'||id==='zoro';
    const scale=height*(.39+.14*loaded+.16*peak);
    for(let i=0;i<3;i++){
      const r=scale*(1+.19*i);
      pool.ink('wake',sunX,sunY,r*(disk?1.74:1),r*(disk?.41:1),2.5,(id==='zoro'?.41:.71)*weight,i%2?light:accent,
        disk?-.22*d+.13*Math.sin(t*.081+i):d*(t*.034+i*TAU/3),true,.5,!!(i%2));
    }
    if(id==='kizaru'){
      for(let i=0;i<9;i++){
        const u=(noise(812,i)+t*.003)%1,px=left+width*u;
        streak(g,px,floor-height*.12,-d*height*.71,-height*.77,(2+peak*4)*noise(16,i),light,weight*.48);
      }
    }
  }
  if(id==='shiki'||id==='fujitora'||id==='ryokugyu'||id==='gaban'){
    const trees=id==='ryokugyu'||id==='gaban';
    for(let j=0;j<21;j++){
      const u=(t*(trees?.009:.006)+noise(745,j))%1,px=left+width*noise(668,j)+Math.cos(t*.04+j)*17;
      const py=top+height*.77*(id==='fujitora'||trees?u:1-u);
      const alpha=weight*Math.sin(u*Math.PI),r=trees?2.1+4.81*noise(7,j):4+noise(3,j)*12;
      const a=d*(4*u+noise(j,2)*TAU);
      const dx=r*Math.cos(a),dy=r*Math.sin(a);
      const v=trees?.35:.78;
      g.fillStyle(trees?accent:sky,alpha).fillTriangle(px-dx,py-dy,px-v*dy,py+v*dx,px+dx,py+dy);
      g.fillStyle(trees?light:accent,alpha*.77).fillTriangle(px-dx,py-dy,px+v*.74*dy,py-v*.74*dx,px+dx,py+dy);
    }
  }
  if(bladeIds.has(id)||id==='beckman'){
    for(let n=0;n<5;n++){
      const u=(t*.023+n*.22)%1,y1=top+height*(.12+noise(n,741)*.47);
      const angle=id==='beckman'?-.18:d*(n%2?.27:-.36);
      pool.ink('streak',cx+width*d*(u-.5),y1,width*.58,3.6+peak*7,3.1,.77*weight*Math.sin(u*Math.PI),light,angle,true);
    }
  }
  // Crossing flecks and the two pressure fronts are always in world space.
  for(let i=0;i<38;i++){
    const u=(t*(.009+.006*noise(i,259))+noise(i,628))%1;
    const tx=left+noise(i,843)*width+d*33*(u-.51);
    const ty=top+(id==='aokiji'?u:1-u)*height*.78;
    const alpha=Math.sin(u*Math.PI)*weight;
    const len=2+11*noise(416,i);
    streak(g,tx,ty,d*len*.23,id==='aokiji'?-len:len,.31+.82*noise(27,i),i%3?light:accent,alpha*.81);
  }
  if(peak>.01){
    const r=width*(.23+(1-peak)*.77);
    pool.ink('ring',x,y-3,r,r*.128,4.6,weight*peak*.9,light,0,true);
    pool.ink('ring',x,y-5,r*.84,r*.112,4.6,weight*peak*.71,accent,0,true);
  }
}

/** Gathering light moves inward only before an actual release. No hit or
 * victim is assumed. Command grabs keep their charge until the release pose. */
export function charge(pool:EffectPool,g:Brush,f:FighterState,move:MoveData,x:number,y:number,style:Style){
  if(f.state!=='attack'&&f.state!=='throw')return;
  const superMove=move.type==='super',big=move.type==='ultimate'||move.id==='g5_awakening';
  const special=move.type==='special';
  if((!big&&!superMove&&!special)||move.dodge)return;
  const timing=moveTiming(move);
  const end=f.state==='throw'?(move.throwData?.releaseFrame??0):move.id==='g5_awakening'?24:timing.first;
  const tick=f.stateFrame;
  if(end<=1||tick>=end)return;
  const d=f.facing,h=f.def.pushboxStand[3],p=(tick+1)/end;
  const v=big?1:superMove?.78:.45;
  const power=out(p)*v;
  const z=f.state==='throw'?x+d*24:x;
  const center=y-h*.47;
  pool.ink('haze',z,center,h*2.32*v,h*2.17,5.72,.82*power,style.color,0,true);
  pool.ink('haze',x,y-3,h*2.42*v,h*.37,5.72,power,style.color,0,true);
  if(big||superMove){
    const r=h*(1.78-.89*p)*v;
    if(bladeIds.has(f.def.id)){
      const arc=f.def.id==='gaban'?2:f.def.id==='zoro'?3:1;
      for(let n=0;n<arc;n++){
        const angle=d*(-.71+(arc===2?n*1.46:n*.21)+p*.13);
        pool.ink('streak',z,center,r*(1.1+p),15*power,6.22,.92*power,style.color,angle,true);
        pool.ink('streak',z,center,r*1.97,4.5*power,6.23,.91*power,style.core,angle,true);
      }
      pool.ink('wake',z,center,r*1.43,r*1.22,6.25,power*.73,style.color,d*p*4.21,true,.5,d<0);
    }else if(fireIds.has(f.def.id)&&move.id!=='g5_awakening'){
      for(let j=-2;j<=2;j++){
        const ox=z+j*h*.22;
        const height=h*v*(.61+noise(7,j)*.68+.09*Math.sin(tick*.57+3*j))*out(p);
        pool.ink('flame',ox,y,h*.72,height,6.19,.94*power,style.color,j*.09,false,.99,j<0);
        pool.ink('flame',ox,y,h*.52,height*.81,6.24,.91*power,style.core,j*.12,true,.99,j>=0);
      }
    }else if(style.element==='powder'||style.element==='light'){
      for(const sign of [-1,1]){
        pool.ink('streak',z,center+sign*r*(1-p)*.17,h*2.7,4*power,6.22,power,style.color,.05*sign,true);
      }
      pool.ink('flare',z+d*h*.24,center,r*.96,r*.92,6.28,power,style.core,.35*p,true);
    }else{
      pool.ink('ring',z,center,r,r,6.2,power*.74,style.core,d*p*1.3,true);
      pool.ink('wake',z,center,r*1.22,r*1.22,6.22,power*.91,style.color,d*p*4.83,true,.5,d<0);
    }
    for(const sign of [-1,1]){
      const path=trace(u=>{
        const a=sign*p*2.75+u*3.02;
        const radius=h*(1.12-.56*p)*(.48+u*.68);
        return {x:z+d*sign*radius*Math.cos(a),y:center+h*.46*(.5-u)+h*.15*Math.sin(a)};
      },0,1,16);
      ribbon(g,path,3.35*power,style.color,power*.81);
      ribbon(g,path,1.02*power,style.core,power);
    }
  }
  const total=big?26:superMove?16:8;
  for(let j=0;j<total;j++){
    const a=TAU*noise(f.moveInstance+714,j);
    const u=(p*(big?1.67:1)+noise(j,66))%1;
    const r=(.39+(.61+.34*noise(73,j))*(1-u))*h*v;
    const dx=Math.cos(a)*r,dy=Math.sin(a)*r*.72;
    const b=Math.sin(u*Math.PI)*power;
    const tx=z+d*dx,ty=Math.min(y-1,center+dy);
    streak(g,tx,ty,d*dx*.47,dy*.47,.62+v*1.14,j%3?style.color:style.core,b);
    if(j%5===0)glint(g,tx,ty,6*b,style,b,a);
  }
}

export function flight(pool:EffectPool,kind:string,x:number,y:number,w:number,h:number,d:number,tick:number,reflected:boolean) {
  const tint=reflected?0x80f5ff:0xf1ffff;
  if(kind==='aokiji_ice_spike'){
    pool.ink('crag',x,y+h*.5,w*2.25,h*1.19,8.1,.97,tint,0,false,1,d<0);
    pool.ink('mist',x,y+h*.44,123,45,13,.82,0x99eeff);
    pool.ink('haze',x,y,83,128,5,.88,0x40dfff,0,true);
  }
  if(kind==='aokiji_ice_lance'||kind==='aokiji_ice_pheasant'){
    const bird=kind==='aokiji_ice_pheasant',size=bird?1.34:.71;
    for(const s of [-1,1]){
      const a=Math.sin(.27*tick)*.09;
      pool.ink('streak',x-d*w*.66,y+s*h*.13,172*size,h*.79,8,.78,tint,s*d*(.11+a),true,.5,d<0);
      pool.ink('mist',x-d*w*(1.1+s*.28),y+s*h*.17,78*size,h*1.1,6,.6,0x82dfff);
    }
    pool.ink('hail',x-d*w*.72,y,2.68*w,2.3*h,20,.93,tint,tick*.048,true);
    pool.ink('flare',x+d*w*.39,y,24*size,19*size,37,.92,tint,.78,true);
    if(bird)pool.ink('wake',x-d*w*.61,y,h*.67,1.48*h,15,.77,0xcfffff,.14,true);
  }
}
