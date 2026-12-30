import type Phaser from 'phaser';
import { GROUND_Y, SUBPIXEL, type FightSim, type FighterState, type HitEvent, type WorldState } from '@core/index';
import { beatAt, moveTiming } from '../duelMotion';
import { RENDER_SCALE } from '../screen';
import { duelGlow } from '../stage/arenaLight';
import { contactSpray, movingEdge, undertow, windup } from './duelStrikes';
import { gestureOf, intensity, retainedMaterial, strikeStyle, type Style } from './duelStyle';
import { drawWake, dropShadow, dropSchool, ShotPaths } from './duelProjectiles';
import { glint, noise, out, ribbon, streak, trace, unit, type Brush } from './inkStrokes';
import { projectileMoveMaterial } from './movePresentation';
import { FrostLayer, glacier, iceBody, iceAgeWall } from './iceTime';
import type { Vec } from './inkStrokes';
import { EffectPool } from './effectPool';
import { StageClock } from './ultimateTimeline';
import { charge, flight, scenery } from './attackAtmosphere';
import { burstProfile, strikeBurst } from './strikeBurst';

interface Spark {
  burst:NonNullable<ReturnType<typeof burstProfile>>;
  x:number; y:number; age:number; life:number; side:1|-1; style:Style;
  seed:number; power:number; guard:boolean;
}
interface Foot {
  x:number; y:number; dir:number; age:number; force:number; bloom:boolean; seed:number;
}
interface LastFoot {x:number; frame:number; state:string; phase:number}
type Axis=(v:number)=>number;
const direction = (v:number):1|-1=>v<0?-1:1;

/** Green Bull leaves a short trail of vegetation behind planted footsteps. */
function bloom(g:Brush,x:number,y:number,foot:Foot) {
  const grow=out(foot.age/13),a=unit((47-foot.age)/17),size=grow*a;
  for(let i=0;i<6;i++) {
    const dx=(i-2.5)*3.05*foot.dir;
    const h=size*(4+8*noise(foot.seed,i));
    const tipX=x+dx*1.53,tipY=y-h;
    const base=x+dx*.66;
    g.fillStyle(0x16492f,.93*a).fillTriangle(base-1.38,y,base+1.38,y,tipX,tipY-1);
    g.fillStyle(i%2?0x93da34:0x42ab4d,.93*a).fillTriangle(base,y,base+1.3,y-1,tipX,tipY);
    if((i!==1&&i!==4)||foot.age<3)continue;
    const r=size*unit((foot.age-3)/7)*(i===1?1.9:1.45);
    for(let n=0;n<5;n++){
      const angle=(n+.1)*Math.PI*.4;
      g.fillStyle(i===1?0xff91a8:0xffefce,.94*a).fillCircle(tipX+Math.cos(angle)*r,tipY+Math.sin(angle)*r,r*.82);
    }
    g.fillStyle(0xffd842,a).fillCircle(tipX,tipY,r*.73);
  }
}

/** Match-local, bounded secondary effects. All retained positions are world
 * coordinates. No timers, browser randomness or position feedback into FightSim. */
export class DuelEffects {
  private readonly stage=new StageClock();
  private readonly pool:EffectPool;
  private readonly back:Brush;
  private readonly edge:Brush;
  private readonly contactLayer:Brush;
  private readonly shell:Brush;
  private readonly sparks:Spark[]=[];
  private readonly steps:Foot[]=[];
  private readonly previous: (LastFoot | undefined)[]=[];
  private readonly tracks=new ShotPaths();
  private readonly frost=new FrostLayer();
  private readonly lights: Phaser.GameObjects.Image[]=[];
  private glowCursor=0;
  private frame=-1;
  private round=-1;
  private reduced=false;

  constructor(scene:Phaser.Scene, layer:Phaser.GameObjects.Container) {
    this.pool=new EffectPool(scene,layer);
    const make=(depth:number)=>{
      const g=scene.add.graphics().setScale(RENDER_SCALE).setDepth(depth);
      layer.add(g);
      return g;
    };
    this.back=make(6);
    this.edge=make(29);
    this.shell=make(9.7);
    this.contactLayer=make(44);
    for(let i=0;i<6;i++){
      const glow=duelGlow(scene);
      if(!glow)break;
      this.lights.push(glow);
      layer.add(glow);
    }
  }

  clear():void {
    this.previous.length=0;
    this.sparks.length=0;
    this.steps.length=0;
    this.tracks.clear();
    this.frost.clear();
    this.stage.clear();
    this.pool.clear();
    this.frame=-1;
    this.clearPaint();
    for(const lamp of this.lights)lamp.setVisible(false);
  }

  private clearPaint() {
    this.glowCursor=0;
    this.back.clear();
    this.edge.clear();
    this.shell.clear();
    this.contactLayer.clear();
  }

  private light(x:number,y:number,w:number,h:number,c:number,a:number) {
    const glow=this.lights[this.glowCursor];
    if(!glow||a<.01||this.reduced)return;
    this.glowCursor++;
    glow.setVisible(true).setPosition(x*RENDER_SCALE,y*RENDER_SCALE)
      .setDisplaySize(w*RENDER_SCALE,h*RENDER_SCALE).setTint(c).setAlpha(unit(a));
  }

  step(w:WorldState, reduced:boolean, strides:readonly number[]):void {
    if(w.round!==this.round || w.frame<this.frame || reduced!==this.reduced) this.clear();
    this.reduced=reduced;
    this.round=w.round;
    if(this.frame===w.frame)return;
    this.frame=w.frame;
    this.frost.step(w,reduced);
    this.stage.step(w,reduced);
    if(reduced)return;
    for(const f of w.fighters){
      this.pool.prepare(f.def.id);
      if(f.def.id==='luffy')this.pool.prepare('gear5');
    }
    this.tracks.step(w.projectiles,w.frame);
    for(let i=this.sparks.length-1;i>=0;i--){
      const shot=this.sparks[i]!;
      if(++shot.age>=shot.life)this.sparks.splice(i,1);
    }
    for(let i=this.steps.length-1;i>=0;i--) {
      const step=this.steps[i]!;
      if(++step.age>=(step.bloom?47:14))this.steps.splice(i,1);
    }
    for(const f of w.fighters){
      const last=this.previous[f.player];
      const phase=Math.floor((strides[f.player]??0)*2);
      this.previous[f.player]={x:f.x,frame:w.frame,state:f.state,phase};
      if(!last||last.frame+1!==w.frame||f.hitstop||f.airborne||w.phase!=='fight')continue;
      const dx=(f.x-last.x)/SUBPIXEL;
      const walk=f.state==='walk_back'||f.state==='walk_fwd';
      const fast=f.state==='dash'||f.state==='roll_back'||f.state==='roll_fwd'||f.state==='backdash';
      const planted=walk && last.state===f.state && last.phase!==phase;
      const push=fast && f.stateFrame%6===1;
      if((planted||push)&&Math.abs(dx)>.24&&Math.abs(dx)<12){
        if(this.steps.length>=8)this.steps.shift();
        this.steps.push({x:f.x-direction(dx)*SUBPIXEL*f.def.pushboxStand[2]*.27,
          y:f.y,dir:-direction(dx),age:0,force:push?1:.42,bloom:f.def.id==='ryokugyu'&&planted,seed:w.frame});
      }
    }
  }

  contact(hit:HitEvent,w:WorldState):void {
    if(this.reduced)return;
    const burst=burstProfile(hit,w);
    if(!burst)return;
    const f=w.fighters[hit.attacker], other=w.fighters[hit.defender];
    const id=hit.projectile ? projectileMoveMaterial(hit.moveId)??f.def.id : f.def.id;
    const move=f.def.moves.find(a=>a.id===hit.moveId)??other.def.moves.find(a=>a.id===hit.moveId);
    const style=strikeStyle(id,hit.moveId,f.form,move?beatAt(move,f.stateFrame)?.hit:undefined);
    if(!style)return;
    const strength=move?intensity(move):.82;
    const guard=burst.guard;
    if(this.sparks.length===8)this.sparks.shift();
    this.sparks.push({x:hit.x,y:hit.y,age:0,life:burst.life,burst,side:hit.projectile?
      direction(other.x-f.x):f.facing,style,seed:hit.frame+hit.comboHits*41,power:strength*(hit.counter?1.11:1),guard});
  }

  draw(sim:FightSim,w:WorldState,screenX:Axis,screenY:Axis,reduced:boolean, outline?:(player:number)=>Vec[]|undefined) {
    this.clearPaint();
    const x=(v:number)=>screenX(v)/RENDER_SCALE;
    const y=(v:number)=>screenY(v)/RENDER_SCALE;
    const lens=this.pool.begin(y(GROUND_Y));
    const stage=this.stage.current;
    if(stage&&!reduced)scenery(this.pool,this.back,lens,stage,w,x,y);
    for(const p of w.projectiles) {
      if(!dropSchool(p.kind)||p.reflected)continue;
      const b=sim.projectileBox(p);
      dropShadow(this.back,p.kind,x(b.x+b.w/2),y(GROUND_Y),b.w/SUBPIXEL*.5,w.frame,1,reduced);
    }
    if(!reduced){
      for(const foot of this.steps){
        if(foot.bloom){
          bloom(this.back,x(foot.x),y(foot.y),foot);
          continue;
        }
        const t=foot.age/14, alpha=(1-t)**2;
        for(let j=0;j<4;j++){
          const speed=(7+j*4)*foot.force;
          const px=x(foot.x)+foot.dir*(j*1.2+speed*out(t)),py=y(foot.y)-1-Math.sin(t*Math.PI)*(j+1)*1.74*foot.force;
          streak(this.back,px,py,-foot.dir*(6+j)*foot.force,t*.7,.65*foot.force,0xffe5ba,alpha*.79);
          if(j<2)this.back.fillStyle(0xf1dcc4,alpha*.34*foot.force).fillEllipse(px,py,(6+12*t)*foot.force,(2+7*t)*foot.force);
        }
      }
      for(const p of w.projectiles){
        const trail=this.tracks.active.get(p.id);
        if(!trail)continue;
        const owner=w.fighters[p.owner];
        const role=projectileMoveMaterial(p.moveId)??owner.def.id;
        const style=strikeStyle(role,p.moveId,owner.form);
        if(!style)continue;
        const b=sim.projectileBox(p);
        const cx=x(b.x+b.w/2),cy=y(b.y+b.h/2),width=b.w/SUBPIXEL,height=b.h/SUBPIXEL;
        drawWake(this.back,trail,p,style,cx,cy,width,height,x,y,w.frame);
        flight(this.pool,p.kind,cx,cy,width,height,p.facing,w.frame,p.reflected);
        this.light(cx,cy,Math.min(145,width*3+34),Math.min(155,height*2.9+23),p.reflected?0x70eaff:style.color,.57);
      }
    }
    for(const actor of w.fighters)this.actor(actor,sim,x,y,reduced);
    this.frost.draw(this.back,this.shell,w,x,y,reduced,outline,this.edge,this.pool);
    if(!reduced)for(const burst of this.sparks){
      const a=burst.age/burst.life;
      strikeBurst(this.pool,this.contactLayer,x(burst.x),y(burst.y),lens.floor,burst.side,
        burst.style,burst.burst,burst.age,burst.seed);
      contactSpray(this.contactLayer,x(burst.x),y(burst.y),burst.side,burst.style,a,burst.power,burst.seed,burst.guard);
      const size=(62+34*a)*burst.power;
      this.light(x(burst.x),y(burst.y),size*1.5,size,burst.guard?0x9bdcff:burst.style.color,.76*(1-a));
    }
    this.pool.finish();
    for(let i=this.glowCursor;i<this.lights.length;i++)this.lights[i]!.setVisible(false);
  }

  private actor(f:FighterState,sim:FightSim,sx:Axis,sy:Axis,reduced:boolean) {
    const x=sx(f.x),y=sy(f.y),d=f.facing;
    const height=f.def.pushboxStand[3];
    const style=strikeStyle(f.def.id,f.moveId??'',f.form);
    if(!style)return;
    if(!reduced && (f.state==='attack'||f.state==='throw')){
      const action=sim.move(f);
      if(action)charge(this.pool,this.back,f,action,x,y,style);
    }
    if(f.state==='throw'&&!reduced&&!f.hasHit&&f.def.id==='blackbeard'&&f.moveId==='sp_dark_grasp') {
      const captive=sim.state.fighters[1-f.player]!;
      const release=sim.move(f)?.throwData?.releaseFrame;
      if(captive.state==='thrown' && release && f.stateFrame<release) {
        const moment=f.stateFrame/release;
        undertow(this.back,sx(captive.x),sy(GROUND_Y)-4,52-27*moment,height*.94,f.stateFrame,unit(5*moment+.2));
      }
    }
    if(f.state!=='attack'){
      if(!reduced && (f.state==='dash'||f.state==='backdash'||f.state==='roll_fwd'||f.state==='roll_back')){
        const speed=Math.abs(f.vx/SUBPIXEL);
        if(speed<2)return;
        for(let j=0;j<4;j++){
          const p=((f.stateFrame+j*7)%13)/13;
          const length=(12+speed*6)*(.43+p*.72);
          const at=y-height*(.12+.12*j);
          const dx=-direction(f.vx);
          streak(this.back,x+dx*(4+p*15),at,dx*length,-1.5,.52+.48*p,j===1?style.color:style.core,.5*(1-p));
        }
      }
      return;
    }
    const move=sim.move(f);
    if(!move || (move.throwData && !f.def.skillSlots?.includes(move.id)))return;
    const tick=f.stateFrame, timing=moveTiming(move);
    const power=intensity(move), kind=gestureOf(f.def,move);
    const special=power>=.8;
    if(!reduced&&style.element==='void'&&(move.id==='sp_dark_impact'||move.id==='ult_dark_quake')) {
      const release=timing.beats.at(-1)?.start??timing.first;
      const charge=unit((tick+1)/Math.max(1,release));
      const size=move.id==='ult_dark_quake'?68:37;
      if(tick<release)undertow(this.back,x+d*size*.78,y-4,size*(1.3-.53*charge),height,tick,charge);
    }
    if(move.projectiles)for(const spawn of move.projectiles) {
      const left=spawn.frame-tick;
      if(left<0||left>14||spawn.vx!==0||!dropSchool(spawn.kind))continue;
      const center=x+d*(spawn.x+spawn.box[0]+spawn.box[2]*.5);
      dropShadow(this.back,spawn.kind,center,sy(GROUND_Y),spawn.box[2]*.5,sim.state.frame,unit((15-left)/11),reduced);
    }
    if (f.def.id==='aokiji' && move.id==='ult_ice_age' && !reduced) {
      const storm=this.stage.current;
      if(storm?.id==='aokiji'&&storm.player===f.player)iceAgeWall(this.pool,this.edge,storm,sim.state.frame,x,sy(GROUND_Y));
      else glacier(this.back,this.edge,f,sx,sy,timing.first,timing.beats[1]?.start??timing.last);
    }
    if (f.def.id==='aokiji' && move.id==='sp_ice_mirror') {
      if(!reduced && tick<timing.last) windup(this.back,x,y,d,height,unit((tick+1)/timing.first),style,'guard',.68);
      return;
    }
    if(move.dodge && move.invuln && ['sp_ice_body','sp_light_body','sp_magma_body'].includes(move.id)) {
      if(reduced || tick>=move.invuln)return;
      const t=(tick+.5)/move.invuln,a=Math.sin(t*Math.PI);
      this.light(x,y-height*.47,height*1.19,height*1.61,style.color,a*.62);
      if(move.id==='sp_ice_body')iceBody(this.back,this.edge,x,y,height,tick,move.invuln,d);
      else if(move.id==='sp_light_body'){
        for(let i=0;i<15;i++){
          const u=unit((i+.5)/15),b=height*(.17+.49*noise(30,i))*a;
          const cx=x+d*(noise(88,i)-.5)*height*.42,cy=y-height*u;
          streak(this.back,cx+d*b*.54,cy,-d*b*1.9,1.1,1.7,style.color,.86*a);
          streak(this.edge,cx+d*b*.21,cy,-d*b,.6,.75,style.core,.86*a);
          if(i%3===0)glint(this.edge,cx+d*b*(.5-t),cy,9*a,style,a,.25*t);
        }
      }else{
        for(let i=0;i<20;i++){
          const heat=noise(86,i),p=(noise(61,i)+t)%1;
          const r=(2+heat*5)*a*(1-p*.74);
          const cx=x+d*(i%2?-1:1)*(8+heat*height*.32)*(.6+.6*p);
          const cy=y-height*(.06+p*(.55+heat*.45));
          this.back.fillStyle(0x68112a,.83*a).fillCircle(cx,cy,r);
          this.back.fillStyle(0xff5413,.96*a).fillCircle(cx+r*.21,cy+r*.27,r*.69);
          streak(this.edge,cx,cy,0,r*2.6,r*.34,0xffe869,.8*a);
        }
      }
      return;
    }
    if(!reduced && special) {
      if(tick<timing.first){
        const load=unit((tick+1)/Math.max(1,timing.first));
        windup(this.back,x,y,d,height,load,style,kind,power);
        if(power>=1 || kind==='aura'|| kind==='guard'){
          this.light(x-d*6,y-height*.45,height*1.45,height*1.65,style.color,load*power*.52);
        }
      }
      if(kind==='aura'||kind==='slip'){
        const u=unit(tick/Math.max(1,timing.length));
        const a=Math.sin(u*Math.PI);
        for(let j=0;j<3;j++){
          const line=trace(t=>({x:x+d*height*(t-.65)*(.72+j*.11),
            y:y-height*(.18+j*.23)-Math.sin(t*Math.PI)*a*height*.11}),0,1,10);
          ribbon(this.back,line,(1.85+j*.77)*a,j===1?style.core:style.color,a*.83);
        }
      }
      if(power>=1 && tick>=timing.first && tick<timing.first+10){
        const t=(tick-timing.first)/10;
        for(let i=0;i<8;i++){
          const seed=noise(i,f.moveInstance);
          const y0=y-height*(.14+seed*.83);
          const x0=x-d*(12+out(t)*height*(.37+seed));
          streak(this.back,x0,y0,d*(34+seed*21),height*(.5-seed)*.36,
            i%2?.74:1.2,i%3?style.color:style.core,.74*(1-t));
        }
      }
    }
    const beat=beatAt(move,tick);
    if(!beat)return;
    if(!beat.boxes.length){
      // A detached shot is drawn by the projectile layer. The gun flash here
      // is at its real spawn, not a guessed muzzle or a second projectile.
      const age=tick-beat.start;
      if(reduced || age>=5 || (style.element!=='powder' && style.element!=='light'))return;
      const birth=move.projectiles?.find(s=>s.frame===beat.start);
      if(!birth)return;
      const strength=(1-age/5)*power;
      glint(this.edge,x+d*birth.x,y+birth.y,18*strength,style,unit(strength),.12);
      return;
    }
    if(move.throwData || move.dodge)return;
    if(move.id==='ult_ice_age')return;
    // A released stroke fades over three steps. A parry or a normal never
    // retains an afterglow that could be mistaken for a second active frame.
    const remaining=tick-beat.end;
    if(remaining>=0 && (remaining>=3 || reduced || !special || move.reflect))return;
    if(!special && (reduced || move.type==='normal' && move.damage<40))return;
    let l=Infinity,r=-Infinity,top=Infinity,bottom=-Infinity;
    for(const box of beat.boxes){
      l=Math.min(l,box[0]);r=Math.max(r,box[0]+box[2]);
      top=Math.min(top,box[1]);bottom=Math.max(bottom,box[1]+box[3]);
    }
    const area={x:x+d*(l+r)/2, y:y+(top+bottom)/2, w:r-l, h:bottom-top};
    const phase=unit((tick-beat.start+1)/Math.max(1,beat.end-beat.start));
    const fade=remaining>=0 ? (3-remaining)*.17 : 1;
    if(reduced){
      if(move.reflect)return;
      streak(this.edge,area.x+d*area.w*.32,area.y,-d*area.w*.66,0,1.4,style.core,.64);
      return;
    }
    if (f.def.id==='zoro' && (move.id==='sp_dragon_twister'||move.id==='ult_asura_finale'))return;
    const strength=retainedMaterial.has(move.id)?power*.52:special?power:power*.8;
    const impact=strikeStyle(f.def.id,move.id,f.form,beat.hit)??style;
    movingEdge(this.edge,area,d,impact,kind,strength,phase,fade,beat.hit,f.moveInstance,move.id);
    if(special && remaining<0){
      this.light(area.x,area.y,area.w*1.35+16,area.h*1.3+10,impact.color,.32*strength);
    }
  }
}
