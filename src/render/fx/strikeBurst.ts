import type { HitEvent, WorldState } from '@core/index';
import { impactInput } from './impactFeel';
import type { EffectPool } from './effectPool';
import type { Style } from './duelStyle';
import { glint, isEdge, isVoltage, lightning, noise, out, ribbon, streak, TAU, trace, unit, type Brush } from './inkStrokes';

interface Burst {
  size:number;
  life:number;
  angle:number;
  finisher:boolean;
  guard:boolean;
  shieldBreak:boolean;
  projectile:boolean;
}

/** All impact energy must originate in a combat event. The last actual beat
 * of a multi-strike can bloom without the preceding blows flashing the room. */
export function burstProfile(hit:HitEvent,w:WorldState):Burst|undefined{
  if(hit.kind==='burn'||hit.kind==='throw'||hit.moveId==='sp_ice_mirror'&&w.fighters[hit.defender].iceTime)return;
  const data=impactInput(hit,w);
  const guard=hit.kind!=='hit';
  const max=data.moveType==='ultimate',superMove=max||data.moveType==='super';
  const heavy=data.thrown||data.moveType==='blowback'||data.damage>=90;
  const caster=w.fighters[hit.attacker];
  const volley=hit.projectile&&max?caster.def.moves.find(m=>m.id===hit.moveId)?.projectiles:undefined;
  const lastShot=!!volley && volley.length>1 &&
    (caster.moveId!==hit.moveId || caster.stateFrame>=volley[volley.length-1]!.frame) &&
    !w.projectiles.some(p=>p.moveId===hit.moveId&&p.owner===hit.attacker);
  const finisher=!guard && (data.finisher&&(superMove||data.thrown) || lastShot || w.phase==='round_end');
  const shieldBreak=hit.kind==='reflect'||hit.kind==='clash';
  const strength=guard?shieldBreak?93:57:finisher?max?176:137:superMove?97:heavy?88:data.damage>=50?65:44;
  const radius=strength*(hit.counter?1.12:1)*(!data.finisher&&data.comboHits>=3?.79:1);
  const life=guard?13:finisher?28:superMove||heavy?19:12;
  const angle=data.dirY<0?-1.12:data.dirY>0?.73:(noise(hit.frame,hit.comboHits)-.5)*.68;
  return {size:radius,life,angle,finisher,guard,shieldBreak,projectile:data.projectile};
}

export function strikeBurst(bank:EffectPool,g:Brush,x:number,y:number,ground:number,side:number,
  style:Style,b:Burst,age:number,seed:number){
  const t=unit(age/b.life),e=out(t),a=1-t,peak=(1-unit(age/(b.finisher?13:9)))**1.35;
  const {size:r,angle,finisher}=b;
  const d=side,theta=d*angle,spin=noise(seed,17)*TAU+t*.21;
  const h=b.guard?0x62ccff:style.color,light=b.guard?0xf9ffff:style.core;
  const cold=style.element==='ice'||style.element==='glass';
  const hot=style.element==='fire'||style.element==='lava'||style.element==='steam';
  if(b.guard){
    const v=r*(.63+.47*e);
    const arc=trace(u=>({x:x+d*v*(.21-.28*Math.sin(u*Math.PI)),y:y+(u-.5)*v}),0,1,12);
    ribbon(g,arc,7*a,0x142f69,.88*a);ribbon(g,arc,4.6*a,h,.92*a);ribbon(g,arc,a*1.7,light,a);
    bank.ink('haze',x,y,r,1.27*r,38,.74*a,h,0,true);
    bank.ink('ring',x,y,v*.56,v,41,.88*a,light,-.25*d,true);
    if(b.shieldBreak){
      bank.ink('wake',x,y,r*(.44+e),r*(.5+e),43,a,0xc4ddff,spin,true);
      bank.ink('streak',x-d*22*e,y,r*(1+e),12*a,43,.88*a,0xadffff,theta,true,.5,side>0);
    }
    return;
  }
  // Dark ink precedes the bright core. The largest area stays behind bodies.
  bank.ink('haze',x,y,r*2.37,r*2,4.97,.65*a*a,style.edge);
  bank.ink('ink',x,y,r*(1.12+.41*e),r*(.84+.31*e),8.85,.96*peak,style.edge,spin);
  bank.ink('haze',x,y,r*(1.43+e),r*(1.35+.7*e),8.87,.76*a,h,0,true);
  bank.ink('blast',x,y,r*(1.31+.98*e),r*(1.11+.83*e),8.91,a*a,h,spin,true);
  const body=r*(.17+.55*e);
  bank.ink('ink',x,y,body*1.28,body*.97,40,peak*.92,style.edge,spin);
  bank.ink('ink',x,y,body*1.19,body*.91,40.1,peak,h,spin+.063);
  bank.ink('ink',x,y,body,body*.81,40.2,peak,light,spin+.085);
  bank.ink('flare',x,y,r*(.72+.19*e),r*(.42+.14*e),46,.89*peak,light,theta,true);
  bank.ink('blast',x,y,r*(.78+1.18*e),r*(.74+.92*e),8.92,.84*a*a,light,spin+.36,true);
  const outer=r*(.25+1.16*e);
  if(!isEdge(style)&&!cold)bank.ink('ring',x,y,outer,outer*(finisher?.82:.72),38,.57*a*a,h,theta,true);
  if(r>80){
    bank.ink('wake',x,y,outer*1.17,outer*1.12,8.93,.76*a*a,light,spin+1.9*e,true,.5,d<0);
    bank.ink('streak',x,y,r*1.57,5.51+11.4*peak,47,.91*peak,light,theta,true,.5,d<0);
  }
  if(cold)bank.ink('seam',x,y,outer,outer,8.94,(style.element==='glass'?.96:.60)*a,0x9ef6ff,spin,true);
  if(finisher) {
    bank.ink('focus',x,y,r*4.5,r*3.6,7.2,.39*peak,light,theta,true);
    bank.ink('ring',x,ground-1,outer*1.7,outer*.172,6.8,.81*a*a,light,0,true);
    bank.ink('haze',x,ground-2,r*1.53,27,7,.85*a,h,0,true);
  }
  if(isEdge(style)&&!b.projectile){
    const tilt=theta+d*(seed%2===0?-.54:.46);
    const w=r*(.81+e*.93);
    bank.ink('streak',x,y,w,13*a,40,peak,style.edge,tilt);
    bank.ink('streak',x,y,w,7.4*a,41,peak,style.color,tilt,true);
    bank.ink('streak',x,y,w*.92,3.1*a,42,a*a,0xffffff,tilt,true);
  }
  if(isVoltage(style)&&r>75&&t<.58){
    for(let j=0;j<(finisher?6:3);j++){
      const u=TAU*(j+.22)/(finisher?6:3)+spin;
      const dist=(.21+.44*e)*r;
      lightning(g,x,y,Math.cos(u)*dist,Math.sin(u)*dist*.77,style,seed+j+Math.floor(age*.44),a,finisher?2.3:1.36);
    }
  }
  const count=finisher?20:r>67?12:5;
  for(let i=0;i<count;i++){
    const bias=noise(seed+1,i),u=(bias-.5)*4.75+angle;
    const reach=(.32+.51*noise(seed+41,i))*r;
    const speed=.93+.68*noise(seed+12,i);
    const travel=out(t*speed);
    const dx=Math.cos(u)*d,dy=Math.sin(u);
    const px=x+dx*reach*travel+d*.21*r*travel,py=y+dy*reach*travel+(.45*t*t-.19*t)*r;
    const f=unit((ground-py+2)/8)*a;
    if(f<=.01)continue;
    const length=(1-travel*.74)*reach*.72;
    streak(g,px,py,-dx*length,-dy*length,1.97*a,h,f);
    streak(g,px,py,-dx*length*.91,-dy*length*.91,.8*a,light,f);
    if(i%3===0)glint(g,px,py,(finisher?8:4)*a,style,f,u+age*.052);
    if(i%3!==1||r<65)continue;
    if(cold)bank.ink('shard',px,py,7*a,18*a,39,f,0xffffff,age*.14+u);
    if(hot)bank.ink('flame',px,py,16*a+5,26*a+9,38,f,h,u*d+Math.PI*.5,true);
  }
  if(finisher || hot&&r>77){
    for(const sign of [-1,1]){
      const px=x+sign*r*.58*e,py=Math.min(ground-6,y+24*e);
      bank.ink('mist',px,py,r*.87,r*.45,8,.76*a,hot?0xffbe6c:light,t*.54);
      bank.ink('hail',px,py-24,r*.95,r*1.25,41,.87*a,light,t*sign*1.54,true);
    }
  }
}
