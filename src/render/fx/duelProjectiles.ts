import { SUBPIXEL, toWorldBox, type ProjectileState } from '@core/index';
import { glint,isVoltage,lightning,noise,out,ribbon,streak,TAU,trace,unit,type Brush,type Vec } from './inkStrokes';
import type { Style } from './duelStyle';

type Trail = { owner:number; facing:number; reflected:boolean; time:number; points:Vec[] };

/** The fixed cast point stays where the stone will actually land. */
export function dropSchool(kind:string) {
  if(kind==='fujitora_meteor'||kind==='fujitora_giant_meteor')return 'gravity';
  if(kind==='shiki_sp_falling_rock'||kind==='shiki_ult_rock_formation')return 'float';
  return null;
}
export function dropShadow(g:Brush,kind:string,x:number,floor:number,r:number,tick:number,charge:number,reduced:boolean) {
  const type=dropSchool(kind);
  if(!type||charge<=0)return;
  const lift=type==='float',s=lift?0xffce62:0xc076ff,bright=lift?0xfffac4:0xf2dfff;
  const spread=unit(charge);
  const radius=r*(reduced?1:.78+.22*spread);
  g.fillStyle(0x14112a,.44*spread).fillEllipse(x,floor,radius*2,radius*.29);
  for(let i=0;i<(reduced?1:3);i++){
    const a=reduced?0:(tick*.048+i*.333)%1;
    const h=(lift?a:1-a)*(i===0?0:12);
    const rad=radius*(1-.21*i);
    const ring=trace(t=>({x:x+Math.cos(t*TAU)*rad,y:floor-h-1+Math.sin(t*TAU)*rad*.117}),0,1,24);
    ribbon(g,ring,2.3-i*.34,s,spread*(i===0?.94:.68),0);
    ribbon(g,ring,.86,bright,.86*spread,0);
  }
  if(reduced)return;
  for(let i=0;i<(r>43?15:8);i++){
    const t=(noise(34,i)+tick*.034)%1,z=(lift?t:1-t);
    const a=Math.sin(t*Math.PI)*spread;
    const dx=(i%2?1:-1)*r*(.63+.46*noise(15,i));
    const y=floor-1-z*(13+noise(42,i)*23);
    if(lift){
      const w=1+noise(731,i)*3;
      g.fillStyle(0x562e2d,a).fillTriangle(x+dx-w,y,x+dx+w,y-w*.75,x+dx,y+w);
      g.fillStyle(0xffd680,a).fillTriangle(x+dx-w,y,x+dx+w,y-w*.75,x+dx,y-w);
    }else streak(g,x+dx,y,0,-4-8*noise(32,i),.44+noise(i,28)*.5,i%3?s:bright,a);
  }
}

export function stoneLanding(g:Brush,x:number,y:number,r:number,t:number,hot:boolean) {
  const fade=(1-t)**1.5;
  for (const d of [-1,1]){
    for(let i=0;i<9;i++){
      const k=19*d+i;
      const reach=r*(.34+noise(31,k)*1.24);
      const px=x+d*(r*.16+reach*out(t)),py=y-2-Math.sin(t*Math.PI)*r*(.18+.68*noise(13,k));
      const w=(.035+noise(28,k)*.088)*r*(1-t);
      const c=hot?0xff7714:0xeab15e;
      g.fillStyle(0x301c30,fade).fillTriangle(px-w,py,px+w*.84,py+w*.64,px+w*.4,py-w*1.58);
      g.fillStyle(c,fade).fillTriangle(px-w,py,px+w*.4,py-w*1.58,px+w*1.6,py-w);
      streak(g,px,py,-d*w*4,w*2,w*.29,hot?0xffbd40:0xffefbc,fade);
      g.fillStyle(i%2?0xffebbb:0xe79b68,.42*fade).fillEllipse(x+d*reach*out(t),y-2-7*t,r*(.3+t*.4),r*(.06+t*.27));
    }
  }
}
export const SHOT_MEMORY=12;

/** Measured on the two open-jaw drawings of the local cast07 atlas. The old
 * generic emitter on pose 4 sits on the horn. Never infer a mouth on a new pose. */
export function breathMouth(name:string|null, size:{width:number;height:number}):Vec|undefined {
  if(name==='kaido/ult_blast_breath/3'&&size.width===482&&size.height===391)return {x:446,y:114};
  if(name==='kaido/ult_blast_breath/4'&&size.width===487&&size.height===406)return {x:456,y:140};
}

/** Only the release drawings exhale. The bright front always travels independently. */
export function furnaceJet(g:Brush,origin:Vec,head:Vec,facing:number,tick:number,s:number) {
  const dx=head.x-origin.x,dy=head.y-origin.y;
  if(dx*facing<-15*s||dx*facing>118*s||Math.abs(dy)>56*s)return;
  const fall=unit((46-tick)/5);
  if(fall<=0)return;
  const x=origin.x,y=origin.y;
  const pulse=.90+.1*Math.sin(tick*1.24);
  g.fillStyle(0xff4b11,.35*fall).fillCircle(x,y,6*s*pulse);
  g.fillStyle(0xfff8b6,fall).fillCircle(x,y,2.4*s*pulse);
  if(dx*facing<=1*s)return;
  for(const lane of [-2,2,-1,1,0]) {
    const path=trace(t=>{
      const wobble=(Math.sin(9*t+lane*4-tick*.82)+Math.sin(t*14+tick*.45))*(lane?2.2:.87);
      return {x:x+dx*t,y:y+dy*t*t*(1.55-.55*t)+(lane*5.8+wobble)*t*s*fall};
    },0,1,16);
    const a=lane===0?1:Math.abs(lane)===1?.89:.75;
    if(lane)ribbon(g,path,15*s*pulse*fall,0xff4414,.42*a*fall,.73);
    ribbon(g,path,s*(lane===0?21:13)*fall,0xffcb27,.83*a*fall,.79);
    ribbon(g,path,s*(lane===0?14:7)*fall,lane===0?0xfffee3:0xffef75,a*fall,.55);
  }
}
/** Keep real positions only, including arcs and the travel since a reflection. */
export class ShotPaths {
  readonly active = new Map<number, Trail>();
  clear():void { this.active.clear(); }
  step(shots:readonly ProjectileState[], tick:number):void {
    for(const shot of shots) {
      let track=this.active.get(shot.id);
      if(!track || track.owner!==shot.owner || track.facing!==shot.facing ||
         track.reflected!==shot.reflected || track.time+1!==tick) {
        track={owner:shot.owner,facing:shot.facing,reflected:shot.reflected,time:tick,points:[]};
        this.active.set(shot.id,track);
      }
      track.time=tick;
      const box=toWorldBox(shot.box, shot.x,shot.y,shot.facing);
      const x=box.x+box.w*.5,y=box.y+box.h*.5;
      if(track.points.at(-1)?.x===x && track.points.at(-1)?.y===y) continue;
      track.points.push({x,y});
      if(track.points.length>SHOT_MEMORY) track.points.shift();
    }
    for(const [id,track] of this.active)if(track.time!==tick)this.active.delete(id);
  }
}

const parried:Style={element:'silver',color:0x3fe1ed,edge:0x12325d,core:0xf4ffff,moves:[]};

/** Heads stay on the original physics box. These small wake fragments are not hit cues. */
export function drawWake(g:Brush,track:Trail,p:ProjectileState,s:Style,x:number,y:number,w:number,h:number,
  sx:(x:number)=>number,sy:(y:number)=>number,tick:number) {
  const style=p.reflected?parried:s;
  const {color,core,element}=style;
  const strong=p.attackType==='ultimate'||p.attackType==='super';
  const r=Math.max(3,Math.min(22,Math.min(w,h)*.47));
  const pulse=.85+.15*Math.sin(.45*tick+p.id);
  const seed=p.id*53;
  const tail=track.points;
  const beam=element==='powder'||element==='light';
  if(tail.length>1){
    const thin=beam?.73:1;
    const points=tail.map(v=>({x:sx(v.x),y:sy(v.y)}));
    points[points.length-1]={x,y};
    const vx=p.vx/SUBPIXEL,vy=p.vy/SUBPIXEL;
    const speed=Math.max(.01,Math.hypot(vx,vy));
    const nx=-vy/speed,ny=vx/speed;
    const step=(index:number,amount:number)=>{
      const t=index/(points.length-1);
      const distance=amount*r*(1-t*.64);
      const a=points[index]!;
      return {x:a.x+distance*nx,y:a.y+distance*ny};
    };
    if(points.length>2){
      ribbon(g,points,r*(beam?.89:1.48),color,beam?.48:.29,1);
      ribbon(g,points,r*(beam?.29:.50),core,.62,1);
      for(const sign of [-1,1]){
        const curl=points.map((_,i)=>step(i,sign*thin*(.8+.28*Math.sin(i*.57+tick*.24))));
        ribbon(g,curl,(strong?2:1)*thin,color,.8);
      }
    }
    const count=strong?10:6;
    for(let i=0;i<count;i++){
      const t=(tick*.064+noise(seed,i))%1;
      const drift=step(Math.round((tail.length-1)*(1-t)),(noise(seed+2,i)-.5)*(1.3+out(t)*1.78));
      const length=(3+noise(i,seed)*9)*thin;
      const opacity=(1-t)**1.4;
      const tint=i%2?color:core;
      if(element==='ice'||element==='gravity'||element==='lava') {
        const a=tick*.13+i*2.32;
        const q=r*(.08+.18*noise(seed,i))*opacity;
        const dx=Math.cos(a)*q,dy=Math.sin(a)*q;
        g.fillStyle(style.edge,.94*opacity).fillTriangle(drift.x-dx,drift.y-dy,drift.x+dx,drift.y+dy,drift.x-dy,drift.y+dx);
        g.fillStyle(tint,.86*opacity).fillTriangle(drift.x+dx,drift.y+dy,drift.x-dy,drift.y+dx,drift.x+.5*dy,drift.y-.65*dx);
      } else {
        streak(g,drift.x,drift.y,-vx*length/speed,-vy*length/speed,(beam?.47:1.15)*pulse,tint,.88*opacity);
      }
    }
    if(isVoltage(style) && strong && tail.length>4){
      const end=step(1,Math.sin(tick*.55));
      lightning(g,x,y,end.x-x,end.y-y,style,Math.floor(tick/3)+seed,.85);
    }
    if (beam) {
      const theta=Math.atan2(vy,vx);
      glint(g,x,y,(strong?15:9)*pulse,style,.95,theta);
      if(tail.length>4){
        const pt=step(tail.length-4,0);
        const ring=trace(t=>{
          const a=Math.PI*(t*1.47+.29), offset=(r+1)*.8;
          return {x:pt.x+offset*(nx*Math.cos(a)+vx/speed*Math.sin(a)*.3),y:pt.y+offset*(ny*Math.cos(a)+vy/speed*Math.sin(a)*.3)};
        },0,1,11);
        ribbon(g,ring,.78,core,.82);
      }
    }
  }else if (!p.vx&&!p.vy && h>w*.85){
    const floor=y+h*.48;
    for(let i=0;i<7;i++) {
      const t=(noise(seed,i)+tick*.043)%1;
      const dx=(noise(seed,i+5)-.5)*w*1.24;
      streak(g,x+dx,floor-h*t*.86,-dx*.07,(1-t)*h*.36,
        (.25+noise(i,seed)*1.17)*pulse,i%3?color:core,(1-t)*.91);
    }
    for(const sign of [-1,1]){
      const path=trace(u=>({x:x+sign*w*(.15+.51*u),y:floor-r*.44*Math.sin(Math.PI*u)}),0,1,9);
      ribbon(g,path,r*.16,color,.87);
    }
  }
  if(element==='fire'||element==='lava'||element==='thunder'||element==='storm'){
    // Taper the exhaust opposite the flight direction, including falling shots.
    if(tail.length<2) return;
    const length=Math.max(.01,Math.hypot(p.vx,p.vy));
    const tx=p.vx/length,ty=p.vy/length;
    for(let i=-2;i<=2;i++){
      const b=.34*i;
      const size=unit(tail.length/6)*(1.3+noise(seed,i)*1.7);
      const ray=trace(t=>{
        const offset=r*(b+(Math.sin(t*6.1+tick*.27+i*1.78)*.18*t));
        const d=-t*r*size;
        return {x:x+tx*d-ty*offset,y:y+ty*d+tx*offset};
      },0,1,8);
      ribbon(g,ray,r*.33,i%2?color:core,.75,-.67);
    }
  }
}
