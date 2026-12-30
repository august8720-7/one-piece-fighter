import { GROUND_Y, ICE_TIME, SUBPIXEL, type FighterState, type WorldState } from '@core/index';
import { DUEL_STYLES } from './duelStyle';
import type { EffectPool } from './effectPool';
import type { SceneBeat } from './ultimateTimeline';
import { glint, noise, out, ribbon, streak, TAU, trace, unit, type Brush, type Vec } from './inkStrokes';

const ice=DUEL_STYLES.aokiji!;
const snowWhite=0xf4ffff;
const pale=0xdaffff, blue=0x478eeb, edge=0x96faff;
interface Frozen {
  x:number; y:number; hitX:number; hitY:number; height:number; width:number;
  since:number; side:number; seed:number; remaining:number;
}
type Break = Frozen & { age:number; struck:boolean };
type Axis=(point:number)=>number;

function shard(g:Brush,x:number,y:number,w:number,h:number,angle:number,alpha:number) {
  if(alpha<.018||h<.35)return;
  const c=Math.cos(angle),s=Math.sin(angle);
  const tx=x+s*h,ty=y-c*h;
  const lx=x-c*w,ly=y-s*w,rx=x+c*w,ry=y+s*w;
  const mx=x+s*h*.32+c*w*.19,my=y-c*h*.32+s*w*.19;
  g.fillStyle(0x25559b,.86*alpha).fillTriangle(lx,ly,tx,ty,rx,ry);
  g.fillStyle(0x49c3ef,.92*alpha).fillTriangle(rx,ry,tx,ty,mx,my);
  g.fillStyle(pale,.94*alpha).fillTriangle(lx,ly,tx,ty,mx,my);
  g.fillStyle(0x91ddff,.92*alpha).fillTriangle(lx,ly,rx,ry,mx,my);
  g.lineStyle(.55,pale,alpha).lineBetween(lx,ly,tx,ty);
}

/** A closed, transparent ice crust starts at the point touched, not at centre screen.
 * The pose remains legible behind it. Facets radiate away from the actual contact. */
function crystallize(back:Brush,front:Brush,box:Frozen,x:number,y:number,age:number,reduced:boolean,outline?:Vec[],pool?:EffectPool) {
  const {width:w,height:h,seed}=box;
  const rx=box.hitX/SUBPIXEL,ry=box.hitY/SUBPIXEL;
  const growth=reduced?1:out((age+1)/12);
  const brightness=.67+.26*growth;
  const ceiling=-h-5;
  const contour=outline && outline.length>=3 ? outline : [
    {x:-.68*w,y:-1},{x:-w,y:-h*.26},{x:-.94*w,y:-h*.65},{x:-.68*w,y:-h*.89},
    {x:-.23*w,y:ceiling},{x:.39*w,y:ceiling+2},{x:.85*w,y:-h*.79},
    {x:1.02*w,y:-h*.43},{x:.92*w,y:-h*.17},{x:.58*w,y:-1},
  ];
  const points=contour.map(p=>({x:x+rx+(p.x-rx)*growth, y:y+ry+(p.y-ry)*growth}));
  const cx=x+rx*.26, cy=y+ry*.95;
  const t=unit((age-5)/7);
  back.fillStyle(0x82e6fe,t*.4).fillEllipse(x,y-1,w*3.1,9);
  if(!reduced)for(let j=0;j<9;j++){
    const r=noise(seed,j);
    const v=(j/8-.5)*2;
    shard(back,x+w*v*.85,y-1,w*(.12+.18*r),(11+24*r)*t,.55*v,.91*t);
  }
  for(let i=0;i<points.length;i++){
    const a=points[i]!,b=points[(i+1)%points.length]!;
    back.fillStyle(i%2?0x2d9aea:0x5fd6f5,.62*brightness).fillTriangle(cx,cy,a.x,a.y,b.x,b.y);
    const k=i%2?.095:.23;
    front.fillStyle(i%2?blue:pale,k*brightness).fillTriangle(cx,cy,a.x,a.y,b.x,b.y);
    const tx=a.x+(cx-a.x)*.14,ty=a.y+(cy-a.y)*.14;
    front.fillStyle(i%3?edge:pale,(i%3?.37:.68)*brightness).fillTriangle(a.x,a.y,b.x,b.y,tx,ty);
    front.lineStyle(1.05,i%3?pale:edge,.94*brightness).lineBetween(a.x,a.y,b.x,b.y);
    if(i%3===0)front.lineStyle(.52,pale,.51*brightness).lineBetween(tx,ty,cx,cy);
  }
  if(pool&&!reduced)lockCrystal(pool,front,box,x,y,age,points);
  // Frozen time is readable in both modes. Branches grow before natural thaw.
  const fracture=unit((22-box.remaining)/19);
  if(fracture>0)for(let j=0;j<6;j++){
    const end=points[(j*3+2)%points.length]!;
    const crack=trace(k=>{
      const fraction=fracture*k;
      const jolt=k===0?0:(noise(j+seed,Math.round(k*5))-.5)*6;
      return {x:cx+(end.x-cx)*fraction+jolt,y:cy+(end.y-cy)*fraction};
    },0,1,5);
    ribbon(front,crack,1.45,0x21466f,.94);
    ribbon(front,crack,.69,pale,.97);
  }
  if(!reduced){
    for(let j=0;j<3;j++){
      const p=points[(j*3+2)%points.length]!;
      const glow=Math.sin(age*.14+2*j);
      if(glow>0)glint(front,p.x,p.y,(3+6*glow)*growth,ice,.91*glow,.22);
    }
    if(age<9)glint(front,x+rx,y+ry,22*(1-age/10),ice,.99,-.6);
    for(let j=0;j<11;j++){
      const f=(age/34+noise(seed,40+j))%1;
      const dx=(noise(seed,18+j)-.5)*2*w;
      const px=x+dx+Math.sin(f*7+j)*5,py=y-6-f*h*1.07;
      front.fillStyle(pale,.85*Math.sin(f*Math.PI)).fillCircle(px,py,.48+noise(seed,14+j)*.78);
    }
  }
}

function shatter(g:Brush,b:Break,x:number,y:number) {
  const t=b.age/(b.struck?36:23), opacity=1-t*t;
  const count=b.struck?22:12;
  for(let i=0;i<count;i++){
    const u=noise(b.seed,i);
    const v=noise(b.seed,29+i);
    const width=(.75+v*2.6)*(b.struck?1.20:.94);
    const dx=(u-.5)*b.width*1.2 + ((u-.5)*(b.struck?114:46)+(b.struck?b.side*31:0))*out(t);
    const lift=(b.struck?28:7)*Math.sin(t*Math.PI)*(1+u);
    const dy=Math.min(0,-v*b.height+1.1*b.height*t*t-lift);
    const angle=(u-.5)*4+t*(3+i%4);
    shard(g,x+dx,y+dy-2,width,width*(2.1+u*2.31),angle,opacity*(dy===0?.61:1));
    if(i%4===0)glint(g,x+dx,y+dy-4,width*2.2,ice,opacity*.9,angle);
  }
  if(b.struck && t<.33) glint(g,x+b.hitX/SUBPIXEL,y+b.hitY/SUBPIXEL,34*(1-3*t),ice,opacity,.43);
}

/** Clip the moving specular band to the actual frozen outline, so a short
 * target and an overhanging coat both reflect light in the right place. */
function polish(glass:Brush,points:Vec[],x:number,y:number,h:number,age:number){
  const section=(shape:Vec[],edge:number,positive:number)=>{
    const result:Vec[]=[];
    for(let i=0;i<shape.length;i++){
      const a=shape[i]!,b=shape[(i+1)%shape.length]!;
      const da=((a.x-x)+(a.y-y)*.56-edge)*positive,db=((b.x-x)+(b.y-y)*.56-edge)*positive;
      if(da>=0)result.push(a);
      if((da>=0)!==(db>=0)){
        const t=da/(da-db);
        result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
      }
    }
    return result;
  };
  for(let j=0;j<3;j++){
    const k=((age+2)%39)/39;
    const p=h*(k*2.65-1.61)+j*11;
    const slices=section(section(points,p,1),p+(j===1?7.7:1.74),-1);
    if(slices.length<3)continue;
    glass.fillStyle(0xdbffff,j===1?.27:.62);
    const a=slices[0]!;
    for(let i=1;i<slices.length-1;i++){
      const b=slices[i]!,c=slices[i+1]!;
      glass.fillTriangle(a.x,a.y,b.x,b.y,c.x,c.y);
    }
  }
}

function lockCrystal(bank:EffectPool,g:Brush,box:Frozen,x:number,y:number,age:number,points:Vec[]) {
  const {seed,height:h,width:w,side:d}=box;
  const sx=x+box.hitX/SUBPIXEL,sy=y+box.hitY/SUBPIXEL;
  const u=out((age+1)/12),push=1-unit(age/19),frost=unit(box.remaining/11);
  const foot=out((age-3)/11);
  const pulse=.78+.18*Math.sin(age*.21);
  // A dark fringe behind the pale facets preserves the edge on the snow stage.
  bank.ink('haze',x,y-h*.49,h*3.46,h*2.81,3.25,.76*u,0x051248);
  bank.ink('haze',x,y-h*.52,h*2.53,h*2.33,4.3,.89*u,0x0e9eff,0,true);
  bank.ink('seam',x,y-4,272*foot,50*foot,6.21,.95*frost,0xa8ffff);
  bank.ink('ring',x,y-3,204*foot,24*foot,6.32,.74*frost,0xd5ffff,0,true);
  bank.ink('haze',x,y,w*6.3,18,7,.88*foot,0x60eaff,0,true);
  // Form the crown in staggered groups on the far side of the victim.
  for(let i=0;i<12;i++){
    const n=(i+.5)/12*2-1,s=noise(seed,84+i),back=n>-.23;
    const growth=out((age-3-s*6)/11);
    const size=(.51+.47*noise(5,i))*h;
    const height=(back?1.48:.82)*size*growth*(.95+Math.sin(i*.86)*.11);
    const angle=d*(n*.58+.02+.16*noise(seed,i));
    const tx=x+d*n*w*.91;
    bank.ink(i%3?'spire':'spine',tx,y+1,11+(14+10*s)*growth,height,7.51+i*.018,
      growth*(.75+.25*frost),back?0xf0ffff:0x8be5ff,angle,false,.99,i%2===1);
    if(i%3===1){
      const px=tx+Math.sin(angle)*height,py=y-Math.cos(angle)*height;
      bank.ink('flare',px,py,20*pulse,20*pulse,8.36,growth*.87,snowWhite,.44+age*.028,true);
    }
  }
  bank.ink('crag',x+d*w*.77,y+3,62*foot,61*foot,9.74,.79,0xd8ffff,d*.18,false,1,d<0);
  bank.ink('crag',x-d*w*.71,y+3,43*foot,33*foot,9.75,.84,0xd8ffff,-d*.23,false,1,d>0);
  for(let i=0;i<6;i++){
    const t=(age/37+noise(seed,i+1))%1;
    const offset=(i%2?1:-1)*t*(w*2.4+18);
    const a=Math.sin(t*Math.PI)*u;
    bank.ink('mist',x+offset,y-2-t*14,60+73*t,25+25*t,9.82,.79*a,0xc2f4ff,t*.19);
  }
  bank.ink('hail',x,y-h*.65,211,209,14,.91*u,0xbffbff,-age*.031,true);
  bank.ink('wake',x,y-h*.55,182,182,7,.64*u*pulse,0x73f8ff,d*age*.065,true);
  if(age<19){
    const ring=26+192*out(age/18);
    bank.ink('ring',sx,sy,ring,ring,31,.78*push,0xa5faff,d*age*.075,true);
    bank.ink('blast',sx,sy,ring*1.4,ring*1.32,7.1,push*.91,0x89f7ff,d*.24,true);
    bank.ink('flare',sx,sy,83*push,61*push,37,.95*push,snowWhite,-.27*d,true);
    bank.ink('streak',sx,sy,189*push,5.7,37,push*.93,0x9befff,-.07*d,true);
  }
  polish(g,points,x,y,h,age);
}

// The violent break has an impulse away from the blow. A natural thaw only
// releases small, falling fragments, leaving the opponent readable throughout.
function detonate(bank:EffectPool,box:Break,x:number,y:number){
  const {height:h,seed,age,side:d,struck}=box;
  const t=unit(age/(struck?36:23)),a=1-t*t;
  const cx=x+box.hitX/SUBPIXEL,cy=y+box.hitY/SUBPIXEL;
  const expand=out(t),fire=1-unit(age/14);
  if(struck){
    bank.ink('haze',cx,cy,293,238,4,fire*.95,0x0c69ff,0,true);
    bank.ink('seam',cx,cy,195+71*expand,187+61*expand,42,fire*.91,0x93eaff);
    bank.ink('streak',cx,cy,224+86*expand,21*fire,46,fire,0x80fbff,-d*.26,true);
    bank.ink('blast',cx,cy,273+80*expand,181+37*expand,29,fire*.99,0x77f7ff,.61,true);
    bank.ink('ring',cx,cy,46+256*expand,31+188*expand,40,a*(1-t),0xbafdff,-.41*d,true);
  }
  for(let i=0;i<(struck?39:17);i++){
    const n=noise(316+seed,i),u=noise(918+seed,i),s=noise(101,i);
    const theta=n*TAU;
    const force=struck?64+97*u:24+12*u;
    const tx=x+Math.cos(theta)*(box.width*.72+force*expand)+d*(struck?47:2)*expand;
    const lift=struck?Math.sin(theta)*force*.6*expand+69*t:8*t;
    const ty=y-(.18+.79*s)*h-lift+(struck?173:151)*t*t;
    const k=(i%5===0?1.85:1)*(.38+.74*u)*(struck?1:.61);
    const length=(9.5+18*s)*k;
    const alpha=a*unit((y+9-ty)/13);
    if(alpha<.02)continue;
    bank.ink('shard',tx,ty,length*(.29+.35*n),length,i%3?38:8.27,alpha,0xe5ffff,theta+(u-.45)*t*11);
    if(i%7===0)bank.ink('flare',tx,ty,19*k,19*k,39,alpha*.81,snowWhite,theta+t*3,true);
  }
  for(let i=0;i<6;i++){
    const offset=(i%2===0?1:-1)*(19+i*13);
    bank.ink('mist',x+offset*expand,y-11-t*i*4,73+42*t,26+t*28,16,a*.74,0xc2faff,.35*i);
  }
}

export function iceAgeWall(bank:EffectPool,g:Brush,cue:SceneBeat,frame:number,x:number,y:number){
  if(cue.release===null)return;
  const first=frame-cue.release,second=cue.beat>=1?frame-cue.lastBeat:-1;
  const side=cue.facing,seed=cue.instance;
  const force=second<0?first:second,fade=cue.weight;
  const crest=unit((force+1)/12);
  const span=second<0?124*out(crest):124+54*out(crest);
  const reach=x+side*span;
  bank.ink('haze',x+side*span*.5,y-5,span*2.2,35,7.3,.97*fade,0x61edff,0,true);
  bank.ink('seam',x+side*span*.5,y,span*2,57,7.41,fade,0xb6ffff);
  for(let i=0;i<14;i++){
    const start=12+(i/13)*161;
    const p=i<9?first-i*.91:second<0?-1:second-(i-9)*1.15;
    if(p<0)continue;
    const bent=.07+noise(19,i)*.23;
    const rise=out((p+1)/9);
    const h=(54+noise(seed+37,i)*70+(i===12?41:0))*(i<9?.81:1.08)*rise;
    const u=x+side*(start-Math.sin(bent)*h*.57);
    const r=(18+noise(23,i)*18)*rise;
    bank.ink(i%2?'spire':'spine',u,y,r,h,8.63+i*.01,fade,i%3?0xc8faff:0x76cfff,side*bent,false,.985,!!(i%2));
    const sy=y-h*Math.cos(bent),sx=u+side*Math.sin(bent)*h;
    if(p<18){
      const v=unit((p+1)/18);
      bank.ink('flare',sx,sy,r*.87,r,29,.99*(1-v),snowWhite,.4+v,true);
      for(let j=0;j<2;j++){
        const a=j-.5;
        const dy=3+(1+noise(seed,i+j))*19;
        bank.ink('shard',sx+a*46*v,sy-dy*v+34*v*v,4.4,12,32,fade*(1-v),snowWhite,4*a*v);
      }
    }
    if(i%2===1)bank.ink('crag',x+side*start,y+1,58*rise,Math.min(38,h*.41),14,.87*fade,0xaff2ff,.13*side,false,.98);
  }
  const spray=unit((force+1)/24);
  bank.ink('wake',reach,y-36,81,137,28,(1-spray)*fade,0xd3ffff,.4*side,true,.5,side<0);
  bank.ink('haze',reach,y-38,99,107,7.8,(1-spray)*fade,0x74e8ff,0,true);
  for(let j=0;j<14;j++){
    const t=(frame*.037+noise(33,j))%1;
    const px=x+side*(span*(j/14)+t*11);
    const h=16+noise(seed+403,j)*27;
    bank.ink('mist',px,y-3-t*h*.42,56+31*t,h,14.4,Math.sin(t*Math.PI)*fade*.86,0xb7f8ff,.32*t);
    const rx=reach+side*(19+noise(17,j)*27)*t;
    const ry=y-(17+h*2)*Math.sin(t*Math.PI);
    streak(g,rx,ry,-side*9,9,.9,j%2?edge:pale,fade*(1-t));
  }
}

export class FrostLayer {
  private readonly held=new Map<number,Frozen>();
  private readonly shards:Break[]=[];
  clear():void { this.held.clear(); this.shards.length=0; }

  step(w:WorldState,reduced:boolean) {
    for(let i=this.shards.length-1;i>=0;i--){
      const b=this.shards[i]!;
      if(++b.age>=(b.struck?36:23))this.shards.splice(i,1);
    }
    for(const f of w.fighters){
      const old=this.held.get(f.player);
      if(f.iceTime){
        const crouch=f.state==='hit_crouch';
        const push=crouch?f.def.pushboxCrouch:f.def.pushboxStand;
        this.held.set(f.player,{x:f.x,y:f.y,hitX:f.iceTime.dx,hitY:f.iceTime.dy,since:f.iceTime.since,
          remaining:f.stun,height:push[3],width:Math.max(push[2]*.74,push[3]*.269),
          side:-f.facing,seed:f.iceTime.since+f.player*57});
      }else if(old){
        if(w.phase==='fight' && !reduced){
          const struck=f.justHit || f.airborne;
          if(this.shards.length>=3)this.shards.shift();
          this.shards.push({...old,struck,age:0});
        }
        this.held.delete(f.player);
      }
    }
  }

  draw(back:Brush,front:Brush,w:WorldState,sx:Axis,sy:Axis,reduced:boolean,outline?:(id:number)=>Vec[]|undefined,
    scatter=front,bank?:EffectPool) {
    for(const [id,freeze] of this.held)crystallize(back,front,freeze,sx(freeze.x),sy(freeze.y),
      Math.max(0,w.frame-freeze.since),reduced,outline?.(id),bank);
    if(!reduced)for(const b of this.shards){
      if(bank)detonate(bank,b,sx(b.x),sy(b.y));
      else shatter(scatter,b,sx(b.x),sy(b.y));
    }
  }
}

/** Ice Age travels across the lane in two waves. This is separate from Ice Time's single target. */
export function glacier(back:Brush,front:Brush,f:FighterState,sx:Axis,sy:Axis,first:number,second:number) {
  const t=f.stateFrame-first;
  if (t<0||t>47)return;
  const center=sx(f.x),y=sy(GROUND_Y),side=f.facing;
  const boundary=second-first;
  const extent=t<boundary?124*out((t+1)/7):124+54*out((t-boundary+1)/7);
  const fade=1-unit((t-23)/24);
  const x=center+side*extent*.5;
  back.fillStyle(0x5cccf6,fade*.54).fillEllipse(x,y,extent,12);
  for(let i=0;i<22;i++){
    const pos=7+i*7.8;
    if(pos>extent)continue;
    const a=noise(f.moveInstance,i);
    const tick=pos<=124?t-pos/24:t-boundary-(pos-124)/12;
    const p=out((tick+1)/8)*fade;
    const w=4+7*a;
    const h=10+(18+55*a)*(1-.25*Math.cos(pos*.1));
    const cx=center+side*pos;
    shard(back,cx,y,w,h*p,side*(.08+.26*a),p);
    if(i%2===0)shard(front,cx,y-1,w*.54,h*p*.28,side*(.38-.28*a),p*.84);
    if(tick>=1&&tick<12)streak(front,cx,y-h*p-3,side*4,8,.8,pale,(12-tick)/12);
  }
}

/** Ice Body is a voluntary dodge. Its crystals travel outwards, then back
 * toward the actor as the real invulnerability expires. No frost on the rival. */
export function iceBody(back:Brush,front:Brush,x:number,y:number,h:number,tick:number,active:number,side:1|-1) {
  if(tick>=active||active<=0)return;
  const phase=(tick+.5)/active,strength=Math.sin(phase*Math.PI);
  for(let j=0;j<21;j++){
    const r=noise(115,j);
    const d=(j%2===0?1:-1)*side;
    const spread=h*(.12+.22*noise(31,j))*strength;
    const dx=d*(h*(.045+.083*r)+spread);
    const dy=h*(.04+noise(8,j)*.84)+strength*h*(.05+.10*r);
    const layer=j%3?back:front;
    const radius=1.2+2.1*r;
    shard(layer,x+dx,y-dy,radius,radius*(2.2+1.88*noise(80,j)),d*(.21+phase*1.89),
      (.53+.41*r)*strength);
    if(j%4===0)glint(front,x+dx,y-dy,radius*2.9*strength,ice,.86*strength,phase*1.23);
  }
  back.fillStyle(0xadeaff,.36*strength).fillEllipse(x,y-1,h*(.42+.58*strength),6);
}

export function iceTint(f:FighterState):number {
  if(!f.iceTime)return 0;
  return .3+.22*unit((ICE_TIME.hold-f.stun+f.stateFrame+1)/8);
}
