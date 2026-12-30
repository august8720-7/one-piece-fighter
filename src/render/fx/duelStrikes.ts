import type { Gesture, Style } from './duelStyle';
import { glint,isEdge,isVoltage,lightning,noise,out,ribbon,streak,stroke,TAU,trace,unit,type Brush } from './inkStrokes';

type Side=1|-1;
export type StrikeArea={x:number;y:number;w:number;h:number};

/** Contract the space around a real hold or the first blow of a dark/quake
 * sequence. Keep the centre clear so the held pose can still be read. */
export function undertow(g:Brush,x:number,y:number,w:number,h:number,tick:number,intensity:number) {
  const depth=unit(intensity);
  if(depth<.01)return;
  const phase=tick*.135;
  g.fillStyle(0x100920,.67*depth).fillEllipse(x,y,w*1.58,h*.55);
  for(let j=0;j<6;j++){
    const a=TAU*j/6-phase;
    const body=trace(t=>{
      const theta=a+t*3.8;
      const r=(1.11-t*.82)*(1+.087*Math.sin(t*9+j+phase));
      return {x:x+w*r*Math.cos(theta),y:y+h*(.22*r*Math.sin(theta)-.12*t)};
    },0,1,14);
    ribbon(g,body,h*.175,0x110b21,.87*depth,-.07);
    ribbon(g,body,h*.073,0x482078,.72*depth);
    ribbon(g,body,h*.016,0xc784ff,.85*depth);
    const t=(tick/23+noise(33,j))%1;
    const stone=x+w*(j%2?1:-1)*(1.02-.81*t);
    const rise=y-7-h*.65*Math.sin(t*Math.PI);
    const l=(1+noise(20,j)*2.2)*depth;
    g.fillStyle(0x311438,.9*depth).fillTriangle(stone-l,rise+l,stone+l,rise,stone,rise-1.85*l);
    g.fillStyle(0x9952f9,.88*depth).fillTriangle(stone-l,rise+l,stone,rise,stone,rise-1.85*l);
  }
}

/** One committed sword stroke. The shorter, low running cut and the broader
 * rising arc follow their different authored collision rectangles. */
function departure(g:Brush,area:StrikeArea,d:Side,style:Style,t:number,a:number,seed:number){
  const {x,y,w,h}=area;
  const captain=style.element==='royal';
  const curve=(u:number,off=0)=>{
    const v=Math.sin(Math.PI*u);
    return {x:x+d*w*(u-.52+v*(captain?.19:.063)),
      y:y+h*((.52-u)*(captain?.98:.69)-v*(captain?.18:.09))+off};
  };
  const head=.31+.74*out(t),rear=Math.min(head-.15,t*.32+.17*(1-a));
  const blade=trace(u=>curve(u),rear,head,22);
  const b=captain?14:10;
  ribbon(g,blade,b*2.4,style.color,.26*a);
  ribbon(g,blade,b*1.37,0x270821,.97*a);
  ribbon(g,blade,b*.89,0xf72831,a);
  ribbon(g,blade,b*.38,0xfff2c6,a);
  for(const offset of [-1,1]){
    const edge=trace(u=>curve(u,offset*(.45+.59*Math.sin(u*Math.PI))*b),rear+.015,head-.018,17);
    ribbon(g,edge,2.6,0x140c22,.92*a);
    ribbon(g,edge,.88,0xff4140,a);
    for(let n=0;n<3;n++){
      const spot=curve(rear+(head-rear)*(.22+.28*n),offset*b*.48);
      const reach=(.23+noise(seed,n+offset*13)*.37)*h;
      lightning(g,spot.x,spot.y,-d*reach*.43,offset*reach,style,seed+n+Math.floor(t*4),a,1.7);
    }
  }
  const tip=curve(head);
  glint(g,tip.x,tip.y,b*1.46,style,a,-d*.85);
}

/** Different arcs for paired axes, a three-sword spin and a circular kick.
 * One primary edge per active beat, with thinner trailing edges inside it. */
function turningEdge(g:Brush,area:StrikeArea,d:Side,s:Style,t:number,a:number,beat:number,power:number) {
  const {x,y,w,h}=area;
  const axe=s.element==='copper',spin=s.element==='steel',sign=beat%2?1:-1;
  const count=spin?3:2;
  for(let j=0;j<count;j++){
    const p=trace(u=>{
      if(axe){
        const side=j===0?sign:-sign;
        return {x:x+d*((u-.5)*w+Math.sin(u*Math.PI)*w*.13),
          y:y+h*side*((u-.5)*.95-Math.sin(u*Math.PI)*.22)};
      }
      const angle=u*Math.PI*1.42+(spin?j*.38:1.14)+beat*1.69;
      return {x:x+d*w*.53*Math.cos(angle),y:y+(spin?h*.3:h*.51)*Math.sin(angle)+(j-.5)*h*.107};
    },t*.37,.31+.69*out(t),20);
    const b=(axe?9:spin?5:6)*power*(j===0?1:.53);
    stroke(g,p,b,s,a*(j===0?.96:.71));
    const tip=p.at(-1)!;
    if(!j)glint(g,tip.x,tip.y,b*1.4,s,a,sign*.54);
    for(let n=0;n<6;n++){
      const anchor=p[n*3+1]!;
      streak(g,anchor.x,anchor.y,-d*(7+3*n),sign*(3-n)*2,1,s.core,.67*a);
    }
  }
}

/** Windup is a wind or ground cue. The body and any attached weapons stay in
 * their authored frames. There is no contact flash until an actual hit. */
export function windup(g:Brush,x:number,y:number,side:Side,height:number,load:number,style:Style,gesture:Gesture,power:number) {
  if (load<=.03) return;
  const weight=unit(power*load), tilt=gesture==='rise'?-1:1;
  const hero=power>1.2;
  const charge=power>=1;
  const channels=gesture==='guard'||gesture==='aura'||gesture==='spiral'||style.element==='void';
  const spin=style.element==='void'?-1:1;
  const wind=height*(charge?.56:.33)*power;
  const trail=charge?4:2;
  for(let i=0;i<trail;i++){
    const p=(load+i/trail)%1;
    const u=out(p);
    const back=(i%2===0?-1:1)*side;
    const radius=wind*(1.23-.89*u);
    const q=y-1.2-i*1.7;
    streak(g,x+back*radius,q,back*(12+wind*.46)*(1-u),-p*5,
      .32+1.4*weight,i%2?style.core:style.color,Math.sin(p*Math.PI)*weight*.94);
  }
  if(gesture==='slip' || gesture==='grip')return;
  if(channels || charge) {
    const size=height*(channels?.57:.49);
    for(let band=0;band<(hero?3:2);band++){
      const phase=spin*(load*3.8+band*2.7);
      const arc=trace(k=>{
        const theta=phase+k*2.28;
        const r=(1.32-.4*k)*size*(1.12-.35*load);
        return {x:x+side*r*Math.cos(theta),y:y-height*.45+Math.sin(theta)*r*.59-tilt*k*height*.2};
      },0,1,14);
      ribbon(g,arc,(hero?4:2.1)*weight,style.color,weight*.81);
      ribbon(g,arc,.93*weight,style.core,weight);
    }
  }
  const count=hero?13:charge?8:4;
  for(let i=0;i<count;i++){
    const seed=noise(style.color,i);
    const p=(load+seed)%1;
    const angle=TAU*noise(style.color,i+16);
    const ry=Math.sin(angle)*.46;
    const r=height*(channels?.85:.68)*(.28+.78*(1-p));
    const px=x+side*(Math.cos(angle)*r-(channels?0:14));
    const py=y+ry*r-height*.46;
    const alpha=Math.sin(p*Math.PI)*weight*.93;
    const tail=(1-p)*power*13;
    streak(g,px,py,Math.cos(angle)*side*tail,ry*tail,.44+.86*seed,i%3?style.color:style.core,alpha);
    if(hero && i%5===0)glint(g,px,py,5.5*weight,style,alpha,angle);
  }
  if(hero && isVoltage(style) && load>.45) {
    const pulse=Math.floor(load*7);
    for(const d of [-1,1]){
      const base=x+d*height*.15;
      lightning(g,base,y-2,side*d*height*(.21+.31*load),-height*(.43+noise(pulse,d)*.7),
        style,pulse*7+d,weight*.92,1.7);
    }
  }
}

/** Draw a travelling edge in hitbox space. The centre of pressure and length
 * come from the real attack span; there is no damage or extra collision here. */
export function movingEdge(g:Brush,area:StrikeArea,side:Side,style:Style,gesture:Gesture,
  power:number,progress:number,fade:number,hit:number,seed:number,moveId='') {
  const {x,y,w,h}=area;
  if(moveId==='sp_divine_departure')return departure(g,area,side,style,progress,fade,seed);
  if((style.element==='copper'&&['cross','flurry','rush'].includes(gesture))||
      moveId==='sp_three_thousand_worlds'||moveId==='sp_hell_spin'){
    return turningEdge(g,area,side,style,progress,fade,hit,power);
  }
  const strong=power>=1, blade=isEdge(style);
  const rising=gesture==='rise', falling=gesture==='dive'||gesture==='slam';
  const low=gesture==='sweep', wide=gesture==='spin'||gesture==='sweep';
  const cross=gesture==='cross', follow=gesture==='flurry';
  const reverse=follow && hit%2===0;
  const head=.38+.62*out(progress);
  const tail=.015+.38*progress+.4*(1-fade);
  const passes=cross?2:1;
  const main=blade||['cut','draw','rise','hook','sweep','dive','spin','cross'].includes(gesture);
  const width=(blade?6.5:4.3)*power*(.67+.43*fade);
  const reach=w*(strong?.67:.53);
  const alpha=fade*(strong?.99:.89);
  if (gesture==='guard') {
    const guard=trace(t=>({x:x+side*(w*.16+Math.sin(t*Math.PI)*w*.29),
      y:y+(t-.5)*h*1.17}));
    stroke(g,guard,3.4,style,fade*.77);
    return;
  }
  if (gesture==='grip' || gesture==='slip') return;
  for(let pass=0;pass<passes;pass++){
    const slash=main && gesture!=='thrust' && gesture!=='rush';
    const reverseArc=reverse!==!!pass;
    const path=(u:number,offset=0) => {
      const t=reverseArc ? 1-u:u;
      const bow=Math.sin(Math.PI*t);
      const elevation=rising?1-2*t:2*t-1;
      const span=Math.max(h*.57,Math.min(29,w*.37))*power;
      if(gesture==='draw')return {x:x+side*((t-.5)*w*1.18+offset*.5),y:y+(.5-t)*span*.72-4*bow+offset};
      if(wide) return {x:x+side*((t-.5)*w*1.08),y:y+(bow-.36)*h*.55-offset+(t-.5)*h*.25};
      if(!slash) return {x:x+side*((t-.5)*w*1.02),y:y+(.5-t)*h*.06+offset+(bow-.5)*2.5};
      if(cross)return {x:x+side*((u-.5)*w*.97+w*.18*bow+offset),y:y+(t-.5)*h*1.12+.04*h*bow};
      return {x:x+side*(reach*(bow*.86-.16)+(t-.5)*w*(falling?-.35:.24)+offset),
        y:y+span*elevation*(falling?1.12:1)};
    };
    const pathNow=trace(t=>path(t),Math.min(tail,head-.12),head,slash?17:10);
    stroke(g,pathNow,width*(strong?1.16:1),style,alpha);
    const split=slash?2:3;
    for(let n=0;n<split;n++){
      const r=(n%2?1:-1)*(n===2?13:5+n*2.1)*power;
      const a=trace(t=>path(t,r),Math.min(head-.22,tail+.08*n),head-.06*(n+1),11);
      ribbon(g,a,Math.max(.49,width*(n===0?.25:.13)),n===0?style.core:style.color,.78*alpha);
    }
    const point=path(head);
    if(strong) glint(g,point.x,point.y,8*power,style,.8*alpha,rising?-.75:.49);
    if(pass===0 && isVoltage(style) && power>=.82) {
      const n=strong?4:2;
      const hseed=seed+hit*41+Math.floor(progress*4);
      for(let i=0;i<n;i++){
        const origin=path(.24+.46*noise(hseed,i));
        const dist=(.45+.55*noise(seed,i+18))*Math.min(46,Math.max(w,h)*.52)*power;
        const angle=(i/Math.max(2,n))*TAU+noise(hseed,i+2);
        lightning(g,origin.x,origin.y,Math.cos(angle)*dist*side,Math.sin(angle)*dist,
          style,hseed+i,alpha*.99,power*1.45);
      }
    }
    const count=strong?9:4;
    for(let i=0;i<count;i++){
      const s=noise(seed,i);
      const u=unit(progress*.62+.32*s);
      const start=path(unit(s*.56+head*.39));
      const ix=(s-.4)*(6+power*13)*side;
      const iy=(noise(seed,29+i)-.55)*(rising?34:25)*power;
      streak(g,start.x+ix*u,start.y+iy*u,-ix*.55,-iy*.55,.36+.76*s,i%3?style.core:style.color,alpha*.81);
    }
  }
  if ((style.element==='glass'||style.element==='void'||gesture==='quake') && progress<1) {
    for(let i=0;i<(strong?7:4);i++){
      const angle=TAU*i/(strong?7:4)+.15*noise(seed,i);
      const length=Math.min(51,Math.max(w,h)*.55)*power;
      lightning(g,x+side*w*.22,y,Math.cos(angle)*length,Math.sin(angle)*length,style,seed+i,alpha,1.3*power);
    }
  }
  if ((low||gesture==='slam'||gesture==='quake') && strong) {
    // Plume terminates inside the lower edge of the original strike.
    const path=trace(t=>({x:x+side*w*(t-.52),y:y+h*.44-6*Math.sin(t*Math.PI)}),0,1,9);
    ribbon(g,path,3.7,style.core,alpha*.73);
  }
}

export function contactSpray(g:Brush,x:number,y:number,side:Side,style:Style,age:number,power:number,seed:number,guard:boolean){
  const t=unit(age), a=(1-t)**1.65;
  const count=guard?6:power>1?13:8;
  const angle=side>0?0:Math.PI;
  for(let i=0;i<count;i++){
    const v=noise(seed,i),u=noise(seed,i+36);
    const dir=angle+(u-.5)*(guard?3.8:5.55);
    const dist=(6+out(t)*(.48+v*.52)*(power*59))*(guard?.62:1);
    const dx=Math.cos(dir),dy=Math.sin(dir);
    const px=x+dx*dist,py=y+dy*dist+26*t*t*power;
    const size=(.42+v*.99)*power;
    const length=(4+v*14)*(1-t)*power;
    const light=guard?0xc7fbff:style.core;
    streak(g,px,py,-dx*length,-dy*length,size*1.65,guard?0x559bff:style.color,.8*a);
    streak(g,px,py,-dx*length*.85,-dy*length*.85,size*.59,light,a);
    if(i%3===0 && !guard)glint(g,px,py,size*4.7,style,a,.1+u*2);
  }
  if(!guard && power>=1 && (isVoltage(style)||style.element==='glass'||style.element==='ice')){
    for(let i=0;i<4;i++){
      const theta=angle+(i-1.5)*1.1+noise(seed,i)*.43;
      const len=(21+out(t)*29)*power;
      lightning(g,x,y,len*Math.cos(theta),len*Math.sin(theta),style,seed+11*i,a,1.95);
    }
  }
}
