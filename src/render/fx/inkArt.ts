import { TAU, noise } from './inkStrokes';

export type Ctx = CanvasRenderingContext2D;
export type Paint = string | CanvasGradient;
export type Point = readonly [number,number];
export const css=(c:number)=>'#'+c.toString(16).padStart(6,'0');
export const gradient=(g:CanvasGradient,...colors:string[])=>{
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
  return g;
};
export const ramp=(c:Ctx,x:number,y:number,a:number,b:number,...colors:string[])=>gradient(c.createLinearGradient(x,y,a,b),...colors);

export function polygon(c:Ctx,p:Point[],color:Paint,a=1){
  if(!p.length||a<=0)return;
  c.beginPath();
  c.moveTo(...p[0]!);
  for(let i=1;i<p.length;i++)c.lineTo(...p[i]!);
  c.closePath();
  const previous=c.globalAlpha;
  c.globalAlpha*=a;c.fillStyle=color;c.fill();c.globalAlpha=previous;
}
export function line(c:Ctx,p:Point[],color:Paint,w:number,a=1){
  if(p.length<2||w<=0||a<=0)return;
  c.beginPath();c.moveTo(...p[0]!);
  for(let i=1;i<p.length;i++)c.lineTo(...p[i]!);
  const previous=c.globalAlpha;
  c.globalAlpha*=a;c.strokeStyle=color;c.lineWidth=w;c.stroke();c.globalAlpha=previous;
}
export function halo(c:Ctx,x:number,y:number,rx:number,ry:number,color:string,a=1) {
  if(!(rx>0&&ry>0&&a>0))return;
  c.save();c.translate(x,y);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(.23,color+'b2');g.addColorStop(.63,color+'39');g.addColorStop(1,color+'00');
  c.globalAlpha*=a;c.fillStyle=g;c.fillRect(-1,-1,2,2);
  c.restore();
}
export function ellipse(c:Ctx,x:number,y:number,rx:number,ry:number,color:Paint,a=1,angle=0,w=0) {
  if(!(rx>0&&ry>0&&a>0))return;
  c.beginPath();c.ellipse(x,y,rx,ry,angle,0,TAU);
  const previous=c.globalAlpha;
  c.globalAlpha*=a;
  if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke();}
  else {c.fillStyle=color;c.fill();}
  c.globalAlpha=previous;
}

/** A jagged luminous fracture, including short, tapering offshoots. */
export function fault(c:Ctx,x:number,y:number,u:number,v:number,ink:string,light:string,w:number,seed:number,branches=3) {
  const dx=u-x,dy=v-y,d=Math.hypot(dx,dy)||1;
  const points:Point[]=[[x,y]];
  for(let i=1;i<13;i++) {
    const t=i/13,j=(noise(seed,i)-.5)*.137*Math.sin(Math.PI*t);
    const px=x+t*dx-dy*j,py=y+t*dy+dx*j;
    points.push([px,py]);
    if(branches>0 && i%4===3){
      const r=(.09+.2*noise(seed+2,i))*d,angle=Math.atan2(dy,dx)+(i%3===0?1:-1)*(.37+noise(3,seed+i));
      fault(c,px,py,px+r*Math.cos(angle),py+r*Math.sin(angle),ink,light,w*.34,seed+21*i,0);
    }
  }
  points.push([u,v]);
  line(c,points,ink,w*6,.15);line(c,points,ink,w*2.47,.71);line(c,points,light,w,.98);
}

/** Long facets share the same ridge. Splinters, streaks and internal cracks
 * change with the seed and stay fixed to the parent crystal as it moves. */
export function crystal(c:Ctx,x:number,y:number,w:number,h:number,r:number,seed:number,deep=false){
  c.save();c.translate(x,y);c.rotate(r);c.scale(w/100,h/220);
  const tx=28+42*noise(11,seed),ty=13+noise(12,seed)*23;
  const l=54+45*noise(77,seed),b=33+noise(87,seed)*73;
  const rib=25+38*noise(26,seed),tip:Point=[tx,2],join:Point=[rib,ty+19];
  c.translate(-50,-218);
  const frame:Point[]=[[0,214],[6,l],tip,[94,b],[100,216],[51,219]];
  polygon(c,frame,'#0a407d');
  polygon(c,[[2,213],[6,l],join,[rib+5,218]],
    ramp(c,8,22,48,214,'#d7ffff','#18cffd','#1574d0','#193678','#47e6ff'));
  polygon(c,[join,[94,b],[100,215],[rib+5,218]],
    ramp(c,rib,10,99,210,'#ddffff','#3fd8ff','#056bd6','#0a399c','#14acfb'));
  polygon(c,[[6,l],tip,join],ramp(c,5,l,tx,0,'#46dcff','#e5ffff','#f8ffff'));
  polygon(c,[join,tip,[94,b]],ramp(c,80,b,tx,0,'#0f83e1','#81eaff','#f1ffff'));
  polygon(c,[join,[71,ty+49],[91,b+64],[rib+13,162]],'#baeaff',.54);
  polygon(c,[[6,l],[26,158],[rib+4,195],[14,131]],'#203d98',.45);
  polygon(c,[[97,b+61],[rib+6,190],[86,150]],'#b0faff',.77);
  polygon(c,[[8,l],[rib-3,ty+24],[15,l+58]],'#e2ffff',.45);
  polygon(c,[join,[rib+4,161],[rib+9,ty+39]],'#f2ffff',.84);
  c.beginPath();for(const [px,py] of frame)c.lineTo(px,py);c.closePath();c.clip();
  for(let j=0;j<31;j++){
    const px=98*noise(seed+7,j),py=20+noise(seed+9,j)*200;
    const size=.5+noise(33,j)*2.2;
    polygon(c,[[px,py],[px+size,py+6],[px+5,py+3+57*noise(seed+3,j)]],
      j%4===0?'#081564':'#ffffff',j%3===0?.46:.18);
  }
  for(let j=0;j<8;j++){
    const u=20+noise(seed+16,j)*55,v=94+noise(31,seed+j)*106,s=1.1+noise(34,j)*6;
    polygon(c,[[u,v],[u+s,v-s*.7],[u+s*1.75,v+s],[u+s*.42,v+s*1.37]],'#d1ffff',.51);
  }
  if(!deep) {
    fault(c,0,l+52,rib+3,154,'#0b4195','#98ecff',1,seed+2,0);
    fault(c,rib+6,154,97,b+48,'#0b4195','#bdfdff',1.2,seed+9,0);
  }
  line(c,[[2,211],[6,l],tip,[94,b],[100,202]],'#caffff',3.4,.91);
  line(c,[[6,l],join,[94,b]],'#ffffff',1.5,.94);
  line(c,[join,[rib+6,177],[rib+4,218]],'#cfffff',1.9,.89);
  line(c,[tip,join],'#f2ffff',1.9,.96);
  polygon(c,[[9,l+2],tip,[16,l+6],[6,167]],'#ffffff',.87);
  if(deep)polygon(c,frame,'#072674',.38);
  halo(c,tx+1,ty,44,49,'#81faff',.59);
  c.restore();
}

/** Turbulent, feathered vapour. Evaluated once per atlas, never per particle. */
export function vapor(c:Ctx,seed:number) {
  for(let i=0;i<42;i++){
    const a=noise(seed,i)*TAU,d=42*noise(seed+1,i);
    const x=126+1.22*Math.cos(a)*d,y=125+Math.sin(a)*d;
    const radius=32+36*noise(seed+2,i);
    halo(c,x,y,radius,radius*.91,'#efffff',.19);
  }
  for(let i=0;i<92;i++){
    const a=noise(seed+1,i)*TAU,d=21+noise(seed+8,i)*58;
    const x=128+Math.cos(a)*d,y=129+Math.sin(a)*d*.75;
    const r=5+noise(seed+2,i)*22;
    ellipse(c,x,y,r*1.17,r,'#ffffff',.042);
  }
}

function spray(c:Ctx,kind:'ash'|'sun'|'blast'|'focus'|'ink'){
  const seed=kind==='blast'?521:kind==='ink'?32:kind==='ash'?81:95;
  const rush=kind==='focus';
  const n=rush?185:kind==='blast'?66:kind==='ink'?28:42;
  const p:Point[]=[];
  for(let i=0;i<n;i++) {
    const a=(i+.74*(noise(seed,i)-.5))*TAU/n;
    const dx=Math.cos(a),dy=Math.sin(a);
    const r=rush?175:kind==='ink'?45+noise(seed+4,i)*80:96+29*noise(seed+5,i);
    const near=rush?45+noise(seed+4,i)*63:12+26*noise(seed+5,i);
    const k=(rush?.45:kind==='ink'?4.1:1.09)*(.37+2.1*noise(seed+1,i));
    const width=rush?k*.25:k;
    const u=rush?r:near,v=rush?near:r;
    const x=128+u*dx,y=128+u*dy;
    const start:Point=[x-dy*width,y+dx*width],tip:Point=[128+dx*v,128+dy*v];
    if(kind==='ash')ellipse(c,x*1.38-45,y*1.38-45,k*1.28,k*.68,'#ffffff',noise(71,i),a);
    else if(kind==='ink')p.push(start,tip,[x+dy*width,y-dx*width]);
    else polygon(c,[start,tip,[x+dy*k,y-dx*k]],'#ffffff',.15+.8*noise(seed+2,i));
  }
  if(kind==='ink'){
    polygon(c,p,'#ffffff');
    for(let n=0;n<7;n++){
      const a=n*.94;
      polygon(c,[[123,131],[128+124*Math.cos(a),128+119*Math.sin(a)],[139,129]],'#ffffff');
    }
  }
}

export type Stamp='haze'|'mist'|'blast'|'ink'|'focus'|'ring'|'flare'|'streak'|'shard'|'spire'|'spine'|'crag'|'seam'|'flame'|'hail'|'wake';
export const INK_STAMPS:Stamp[]=['haze','mist','blast','ink','focus','ring','flare','streak','shard','spire','spine','crag','seam','flame','hail','wake'];
export function paintStamp(c:Ctx,type:Stamp){
  switch(type){
    case 'haze':halo(c,128,128,126,126,'#ffffff');break;
    case 'mist':vapor(c,84);break;
    case 'blast':case 'ink':case 'focus':spray(c,type);break;
    case 'hail':spray(c,'ash');break;
    case 'crag':
      crystal(c,65,248,71,138,-.33,127,true);
      crystal(c,181,248,68,165,.32,244,true);
      crystal(c,130,251,77,244,.1,32);
      crystal(c,91,247,63,194,-.16,431);
      crystal(c,158,244,51,128,.34,848);
      crystal(c,128,249,48,83,-.21,483);
      break;
    case 'spire':case 'spine':crystal(c,128,254,181,247,0,type==='spire'?713:912);break;
    case 'shard':crystal(c,128,244,158,209,.055,391);break;
    case 'ring':
      for(let i=0;i<55;i++){
        const a=TAU*noise(77,i),r=100+noise(36,i)*18;
        c.beginPath();c.arc(128,128,r,a,a+.08+noise(41,i)*.95);c.strokeStyle='#ffffff';
        c.globalAlpha=.25+.7*noise(17,i);c.lineWidth=.54+noise(12,i)*2.1;c.stroke();
      }
      c.globalAlpha=1;
      ellipse(c,128,128,113,113,'#ffffff',.85,0,1.9);
      break;
    case 'flare':
      halo(c,128,128,95,99,'#ffffff',.89);
      for(let i=0;i<4;i++){
        c.save();c.translate(128,128);c.rotate(i*TAU/4);
        const p=i%2?6:9;
        polygon(c,[[0,-p],[19,-p*.46],[124,0],[20,p*.52],[0,p]],'#ffffff');
        c.restore();
      }
      ellipse(c,128,128,11,11,'#ffffff');break;
    case 'streak':
      for(let i=0;i<27;i++){
        const y=25+noise(38,i)*204;
        polygon(c,[[128,y-6],[252-59*noise(8,i),128],[128,y+6],[6+26*noise(22,i),y+7]],'#ffffff',noise(27,i)*.55);
      }
      polygon(c,[[2,160],[111,98],[253,127],[91,164]],'#ffffff');
      break;
    case 'seam':
      for(let i=0;i<13;i++){
        const a=(i+.02+noise(12,i)*.6)*TAU/13;
        fault(c,128,128,128+112*Math.cos(a),128+109*Math.sin(a),'#56c9fa','#ffffff',i%2?.71:1.46,72+i);
      }
      break;
    case 'wake':
      for(let j=0;j<14;j++){
        const a=noise(25,j)*.8-.1,r=72+noise(88,j)*51;
        const curve:Point[]=[];
        for(let i=0;i<=30;i++){
          const v=i/30,angle=(a+v*1.34)*Math.PI;
          const dx=Math.cos(angle),dy=Math.sin(angle);
          curve.push([128+r*dx,128+r*dy]);
        }
        for(let i=30;i>=0;i--){
          const v=i/30,angle=(a+v*1.34)*Math.PI;
          const q=r-(j===0?20:1+noise(21,j)*6)*Math.pow(Math.sin(v*Math.PI),2);
          curve.push([128+q*Math.cos(angle),128+q*Math.sin(angle)]);
        }
        polygon(c,curve,'#ffffff',j===0?1:.25+.57*noise(39,j));
      }
      break;
    case 'flame':
      for(let j=0;j<15;j++){
        const x=22+212*noise(812,j),y=7+123*noise(75,j);
        c.beginPath();c.moveTo(x-17,248);
        c.bezierCurveTo(x-58,130,x+65,y+69,x,y);
        c.bezierCurveTo(x+92,y+68,x-18,169,x+24,248);
        c.fillStyle=ramp(c,0,y,0,251,'#ffffff1a','#ffffffc1','#ffffffea','#ffffff04');
        c.fill();
      }
      break;
  }
}
