import type Phaser from 'phaser';
import type { ProceduralProjectileStyle, ProceduralProjectilePose } from './proceduralProjectileFx1021';
import { noise, TAU } from './inkStrokes';

type Ctx=CanvasRenderingContext2D;
type Paint=string|CanvasGradient;
type Surface='breath'|'sun'|'abyss'|'fracture'|'bolt'|'arrow'|'gravity'|'shock'|'meteor'|'stone'|'blaze';
const W=320,H=208,X=216,Y=104,FRAMES=8;

/** Canvas frames have no custom pivot. Phaser mirrors around their midpoint.
 * Switch the origin as well so the painted head stays on the world hitbox. */
export function sheetAnchor(facing:number) { return (facing<0 ? W-X : X)/W; }

export function surfaceFor(s:ProceduralProjectileStyle,vertical:boolean):Surface|undefined{
  if(s.kind==='bigmom_final_feast'||s.kind==='bigmom_fire_thunder')return vertical?'bolt':'sun';
  if(s.kind==='kaido_vajra_arrow')return 'arrow';
  if(s.kind==='fujitora_gravity_wave')return 'gravity';
  switch(s.material){
    case 'void':return 'abyss';
    case 'spark':return 'bolt';
    case 'sun':case 'breath':case 'fracture':case 'shock':case 'meteor':case 'stone':case 'blaze':return s.material;
    default:return undefined;
  }
}

function haze(c:Ctx,x:number,y:number,w:number,h:number,rgb:string,intensity:number) {
  c.save();c.translate(x,y);c.scale(w,h);
  const b=c.createRadialGradient(0,0,0,0,0,1);
  b.addColorStop(0,'rgba('+rgb+','+intensity+')');
  b.addColorStop(.45,'rgba('+rgb+','+intensity*.53+')');
  b.addColorStop(1,'rgba('+rgb+',0)');
  c.fillStyle=b;c.fillRect(-1,-1,2,2);c.restore();
}
function path(c:Ctx,stroke:Paint,width:number,alpha=1) {
  c.globalAlpha=alpha;c.strokeStyle=stroke;c.lineWidth=width;c.stroke();c.globalAlpha=1;
}
function solid(c:Ctx,fill:Paint,alpha=1){
  c.globalAlpha=alpha;c.fillStyle=fill;c.fill();c.globalAlpha=1;
}
function wash(c:Ctx,colors:string[],length=180) {
  const g=c.createLinearGradient(-length,0,42,0);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
function speck(c:Ctx,x:number,y:number,w:number,h:number,a:number,color:Paint,alpha:number){
  c.beginPath();c.ellipse(x,y,w,h,a,0,TAU);solid(c,color,alpha);
}

/** Narrow tongue at the origin, broad incandescent pressure front at the real
 * projectile. Side flames recirculate independently of its translation. */
function furnace(c:Ctx,p:number,sun:boolean) {
  haze(c,-21,0,122,101,'255,67,9',.84);
  haze(c,-79,1,134,53,'255,163,43',.48);
  if(sun){c.save();c.scale(.81,.86);}
  for(let band=0;band<3;band++){
    const heat=[['#ab142700','#da291592','#fe4211','#ff991c','#dd350e'],
      ['#ff350000','#ff620fbd','#ffb320','#fff394','#ff8c12'],
      ['#ffa81300','#ffdb45a6','#fff174','#fffece','#fffceb']][band]!;
    const fill=wash(c,heat,204-31*band);
    const sides=band===0?15:band===1?11:7;
    for(let i=0;i<sides;i++){
      const v=i/(sides-1)*2-1,k=i+11*band,phase=p*2+1.8*i;
      const wave=Math.sin(phase),curl=Math.cos(p+1.5*i);
      const length=(174-35*band)*(1-.37*Math.abs(v))*(.87+noise(145,k)*.22)+wave*22;
      const y=v*(66-band*18),endY=y*(.28+.24*curl)+wave*11;
      const b=10+5*noise(31,k),a=32-27*Math.pow(Math.abs(v),1.9)-4*band;
      c.beginPath();c.moveTo(a,y-b);
      c.bezierCurveTo(-22,y-b*2-wave*14,-length*.58,endY+curl*28,-length,endY);
      c.quadraticCurveTo(-length*.61,endY+wave*16,-length*.46,y+b*.62);
      c.quadraticCurveTo(-length*.6,y+b*1.8,-length*.68,y+b*1.88);
      c.bezierCurveTo(-length*.28,y+b+wave*8,3,y+b*2,a,y);
      c.closePath();solid(c,fill,.84);
    }
    const sidesAt=44;
    c.beginPath();
    for(let i=0;i<=sidesAt;i++){
      const ang=TAU*i/sidesAt;
      const r=1+Math.sin(5*ang+p)*.065+Math.sin(9*ang-p*2)*.041;
      const x=(41-9*band)*r*Math.cos(ang)-band*7;
      const y=(68-band*17)*r*Math.sin(ang);
      if(!i)c.moveTo(x,y);else c.lineTo(x,y);
    }
    c.closePath();solid(c,fill,.94);
  }
  for(let i=0;i<10;i++){
    const s=i%2===0?1:-1,phase=i*1.23+p;
    const cx=-i*12,cy=s*(.75+.2*Math.sin(phase))*(74-i*2.6);
    c.beginPath();c.moveTo(cx-39,cy+s*9);
    c.bezierCurveTo(cx-9,cy+Math.cos(phase)*22,cx-6,cy-s*29,cx+16,cy-s*2);
    c.bezierCurveTo(cx+1,cy-s*15,cx-8,cy+s*17,cx-39,cy+s*9);
    solid(c,i%3?'#ffdb39':'#ff6f13',.91);
  }
  if(sun)c.restore();
  for(let i=0;i<31;i++){
    const u=(noise(42,i)+p/TAU)%1;
    const y=(i%2?1:-1)*(29+61*noise(9,i))*(.9+.11*Math.sin(p+i));
    speck(c,39-u*228,y,1.5+noise(19,i)*6,.45+noise(23,i)*1.45,Math.sin(i+p)*.38,
      i%3?'#ffe982':'#ff6624',Math.sin(u*Math.PI));
  }
  c.beginPath();c.moveTo(1,-67);c.bezierCurveTo(58,-48,58,36,2,66);
  path(c,'#fff69d',1.9,.83);
}

function abyss(c:Ctx,p:number) {
  haze(c,-14,-2,115,102,'95,39,230',.82);
  for(let i=0;i<27;i++){
    const t=(i+1)/28;
    const r=9+noise(8,i)*23*(1-t*.51);
    const x=6-160*t+10*Math.cos(i+p),y=18*Math.cos(i*.67+p)+t*16;
    speck(c,x,y,r*1.36,r*.94,p+i,i%2?'#190e37':'#0b0b21',.69*(1-t));
  }
  for(let n=0;n<8;n++){
    c.save();c.rotate(n*TAU/8+p*.25);
    const rad=62+Math.sin(p+n*1.91)*12;
    c.beginPath();c.moveTo(0,4);
    c.bezierCurveTo(24,-12,48,-12,rad,-43);
    c.bezierCurveTo(rad-1,-20,59,-10,55,-6);
    c.bezierCurveTo(77,-21,53,30,7,32);
    c.closePath();solid(c,n%3?'#160e30':'#271250');
    c.beginPath();c.moveTo(9,26);c.bezierCurveTo(46,20,60,-8,rad,-43);
    path(c,'#7b4edc',2.3,.74);
    c.restore();
  }
  for(let j=0;j<7;j++){
    c.beginPath();
    for(let i=0;i<38;i++){
      const t=i/37;
      const theta=j*2.813+p*.8+t*4.2, r=9+Math.pow(t,2)*59*(.88+.08*Math.sin(p+j));
      const x=r*Math.cos(theta),y=r*Math.sin(theta);
      if(!i)c.moveTo(x,y);else c.lineTo(x,y);
    }
    path(c,j%2?'#bf80ff':'#6232bd',j%3?1.6:3.2,.72);
  }
  const core=c.createRadialGradient(0,0,1,0,0,38);
  core.addColorStop(0,'#03030c');core.addColorStop(.60,'#050312');
  core.addColorStop(.82,'#211443');core.addColorStop(1,'#744cf000');
  speck(c,0,0,40,39,-.4,core,1);
  for(let j=0;j<24;j++){
    const t=(noise(12,j)-p/TAU+1)%1,r=12+80*t,theta=j*1.94+p;
    speck(c,r*Math.cos(theta),r*Math.sin(theta),3+noise(8,j)*4,.87,theta+1.4,
      j%4?'#b49eff':'#f4c4ff',Math.sin(Math.PI*t));
  }
}

function vein(c:Ctx,x:number,y:number,dx:number,dy:number,color:string,phase:number,seed:number,weight:number){
  const length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length;
  c.beginPath();c.moveTo(x,y);
  for(let j=1;j<=7;j++){
    const t=j/7,off=(noise(seed,j)-.5)*.28*length*Math.sin(Math.PI*t)*(1+.29*Math.sin(phase+j));
    const ax=x+dx*t+off*nx,ay=y+dy*t+off*ny;
    c.lineTo(ax,ay);
    if(j===3||j===5) {
      const sign=j%3?1:-1;
      c.lineTo(ax+.13*dx+nx*sign*.16*length,ay+.13*dy+ny*sign*.16*length);
      c.lineTo(ax+.27*dx+nx*sign*.17*length,ay+.27*dy+ny*sign*.17*length);
      c.moveTo(ax,ay);
    }
  }
  path(c,'#172145',weight*3.3,.52);path(c,color,weight*2,.85);path(c,'#eeffff',weight*.74,1);
}
function fracture(c:Ctx,p:number){
  haze(c,-3,0,102,99,'91,232,255',.49);
  for(let j=0;j<10;j++){
    const angle=j*TAU/10+noise(12,j)*.4;
    const sz=.76+.22*noise(1,j)+.05*Math.sin(p+j);
    const dx=Math.cos(angle)*57*sz,dy=Math.sin(angle)*87*sz;
    c.beginPath();c.moveTo(0,0);c.lineTo(dx*.84,dy*.67);c.lineTo(dx-dy*.23,dy+dx*.29);c.closePath();
    solid(c,j%2?'#b9f8ff':'#2260b7',.19);
    vein(c,0,0,dx,dy,'#7cf9ff',p,33+j,1.7);
    const length=1+noise(9,j)*4;
    speck(c,dx*1.03,dy*1.03,length,1.1,angle,'#edffff',.91);
  }
  for(let i=0;i<3;i++){
    c.beginPath();c.ellipse(-i*12,0,22+i*10,55+15*i,-.08,-1.51,1.24);
    path(c,i===1?'#a5eeff':'#ffffff',i===1?3.4:1.2,.78-i*.11);
  }
  haze(c,0,0,41,40,'208,252,255',.85);
  speck(c,0,0,8,8,0,'#f4ffff',1);
}

function discharge(c:Ctx,p:number,falling:boolean){
  haze(c,0,0,72,97,'153,70,246',.86);
  if(falling){
    for(let i=-1;i<=1;i++){
      const t=i*24;
      vein(c,t+10*Math.cos(p+i),-86,-t+17*Math.sin(p+3*i),167,'#bb63ff',p,29+i,i===0?4:1.8);
    }
  }else{
    c.beginPath();c.moveTo(-90,-77);c.quadraticCurveTo(24,-34,50,0);
    c.quadraticCurveTo(26,36,-90,77);c.quadraticCurveTo(3,4,-90,-77);c.closePath();
    solid(c,wash(c,['#34125900','#9166fa','#381855','#fff7f5'],90));
    for(let i=-2;i<=2;i++){
      const y=i*31;
      vein(c,39,0,-110+10*Math.cos(p+i),y+8*Math.sin(p+i),'#bd7aff',p,i+60,i===0?3:1.6);
    }
  }
  haze(c,7,4,36,44,'247,217,255',.91);
  speck(c,3,0,9,7,0,'#fffaff',1);
}

type StonePoint={x:number;y:number};

// Clip a collection of irregular cells once. Their shared borders carry the
// glowing material below the cooled crust, without a radial fan at the centre.
function crustMesh() {
  const rim=Array.from({length:29},(_,i)=>{
    const a=TAU*i/29, r=60+noise(572,i)*13+5*Math.sin(a*3);
    return {x:r*Math.cos(a),y:r*Math.sin(a)};
  });
  const seeds=Array.from({length:39},(_,i)=>{
    const a=i*2.39996+.42*noise(8,i),r=69*Math.sqrt((i+.3)/39);
    return {x:r*Math.cos(a),y:r*Math.sin(a)};
  });
  const cells=seeds.map(seed=>{
    let poly=rim;
    for(const other of seeds){
      if(other===seed)continue;
      const dx=other.x-seed.x,dy=other.y-seed.y;
      const k=(dx*(seed.x+other.x)+dy*(seed.y+other.y))/2;
      const cut:StonePoint[]=[];
      for(let i=0;i<poly.length;i++){
        const a=poly[i]!,b=poly[(i+1)%poly.length]!;
        const u=a.x*dx+a.y*dy-k,v=b.x*dx+b.y*dy-k;
        if(u<=0)cut.push(a);
        if((u>0)!==(v>0)){
          const t=u/(u-v);
          cut.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});
        }
      }
      poly=cut;
    }
    return {seed,poly};
  });
  return {rim,cells};
}
let stoneMesh: ReturnType<typeof crustMesh>|undefined;
function rock(c:Ctx,p:number,hot:boolean) {
  const mesh=stoneMesh??=crustMesh();
  const shape=(poly:StonePoint[])=>{
    c.beginPath();c.moveTo(poly[0]!.x,poly[0]!.y);
    for(let i=1;i<poly.length;i++)c.lineTo(poly[i]!.x,poly[i]!.y);
    c.closePath();
  };
  haze(c,0,2,99,103,hot?'255,79,8':'235,164,62',hot?.92:.53);
  const flame=c.createLinearGradient(0,-101,0,64);
  flame.addColorStop(0,hot?'#ff560000':'#cca44e00');
  flame.addColorStop(.4,hot?'#ff4805c2':'#b3934f45');
  flame.addColorStop(.88,hot?'#ffe455':'#ffe6a7');
  flame.addColorStop(1,hot?'#ffffc6':'#fffad2');
  for(let i=0;i<21;i++){
    const u=i/20*2-1,x=65*u;
    const y=48*Math.sqrt(1-u*u);
    const flick=7*Math.sin(i*.88+p*2),out=x*(1.08+.12*Math.cos(p+i*1.5));
    c.beginPath();c.moveTo(x-11,y);
    c.bezierCurveTo(x-24+flick,2,x-5,-45,out+flick,-101);
    c.bezierCurveTo(x+15,-63,out+7,0,x+12,y-4);
    c.closePath();solid(c,flame,hot?.72:.4);
  }
  c.save();c.rotate(.08*Math.cos(p));
  shape(mesh.rim);
  solid(c,hot?'#ff6914':'#513d40');path(c,hot?'#ff9d32':'#5c3e28',hot?7:3,.94);
  if(hot)path(c,'#ffe886',3,.91);
  const tones=hot?['#221d31','#3e2332','#65303a','#823a38','#b64f2e']:['#48373b','#634b49','#886143','#bc854d','#d99a57'];
  mesh.cells.forEach(({seed,poly},i)=>{
    if(poly.length<3)return;
    const {x,y}=seed,r=Math.hypot(x,y);
    const intensity=Math.max(0,Math.min(1,.23+noise(16,i)*.52+y/236+x/530));
    const inset=hot?.93+.065*noise(7,i):.983;
    const pts=poly.map(q=>({x:x+(q.x-x)*inset,y:y+(q.y-y)*inset}));
    shape(pts);solid(c,tones[Math.floor(intensity*4)]!);
    c.save();c.clip();
    for(let k=0;k<pts.length;k++){
      const a=pts[k]!,b=pts[(k+1)%pts.length]!;
      const t=.13+noise(27+i,k)*.32,lit=(a.y+b.y-2*y)*.85+(a.x+b.x-2*x)*.4>1;
      c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);
      c.lineTo(a.x+(x-a.x)*t+(b.x-a.x)*.24,a.y+(y-a.y)*t+(b.y-a.y)*.24);
      c.closePath();solid(c,lit?hot?'#ff7233':'#ffe7a0':'#161628',lit?.16+.3*noise(24,k):.45);
      if(hot&&lit&&noise(i,k)>.55){
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);
        path(c,r>53?'#ffe681':'#ff8b37',.8+noise(38,i)*2,.87);
      }
    }
    for(let j=0;j<5;j++){
      const n=7*i+j;
      speck(c,x+(noise(1,n)-.5)*19,y+(noise(3,n)-.5)*19,1.2+noise(4,n)*3,.5+noise(5,n)*1.5,
        j*1.24,j%4?'#191530':'#ffd077',.21+noise(7,n)*.34);
    }
    c.restore();
  });
  c.save();shape(mesh.rim);c.clip();
  const light=c.createRadialGradient(-9,-12,16,-7,-10,82);
  light.addColorStop(0,'#12112870');light.addColorStop(.62,'#1d122200');
  light.addColorStop(.87,hot?'#ff64176a':'#fed07637');light.addColorStop(1,hot?'#ffe96fd9':'#ffdc88a1');
  c.fillStyle=light;c.fillRect(-83,-83,166,166);
  if(hot){
    for(let i=0;i<4;i++)haze(c,48*Math.sin(i*1.64),48*Math.cos(i*1.64),24,24,'255,79,9',.48+.21*Math.sin(i+p));
  }
  c.restore();c.restore();
  for(let i=0;i<36;i++){
    const sign=i%2===0?1:-1,t=(noise(47,i)+p/TAU)%1;
    const x=sign*(56+noise(22,i)*11+17*t),y=42-139*t;
    const r=1+noise(131,i)*2.1;
    speck(c,x,y,r*.43,r*(i%4?2:.79),.15*sign,hot?i%3?'#ffe387':'#ff6c13':'#ac7a4c',Math.sin(t*Math.PI));
  }
  if(hot)haze(c,3,64,65,33,'255,159,44',.63);
}

function current(c:Ctx,p:number,kind:Surface) {
  const hot=kind==='gravity'?'#b893ff':kind==='shock'?'#ffcc56':'#ff5f94';
  haze(c,-15,0,94,100,kind==='gravity'?'153,82,248':kind==='shock'?'251,174,45':'255,51,124',.59);
  for(let j=0;j<4;j++){
    const t=((p/TAU+j/4)%1);
    const x=19-73*t,a=1-t;
    c.beginPath();c.ellipse(x,0,24+t*17,52+t*33,-.08,-1.48,1.37);
    path(c,hot,10*a,.7*a);path(c,'#fff7dc',3.6*a,.94*a);
    for(let i=0;i<8;i++){
      const theta=(i/8-.5)*2.78;
      const vx=x+(25+t*17)*Math.cos(theta),vy=(54+t*34)*Math.sin(theta);
      speck(c,vx,vy,4.9,1.05,theta,'#fff8ea',a*.95);
    }
  }
  if(kind==='blaze')for(let i=0;i<4;i++)vein(c,28,0,-123,(i-1.5)*35,hot,p,9+i,2);
}

const sheets:Partial<Record<Surface,[number,number]>>={
  breath:[84,146],sun:[122,125],abyss:[126,133],fracture:[107,144],bolt:[96,157],
  arrow:[99,138],gravity:[85,134],shock:[87,138],meteor:[141,142],stone:[139,139],blaze:[91,142],
};

/** Small, original 8-pose effect sheets generated once per material in memory.
 * One quad per live effect. Never use external images or duplicate a character. */
export class ElementSheets {
  private readonly pool:Phaser.GameObjects.Image[]=[];
  private cursor=0;
  constructor(private readonly scene:Phaser.Scene,private readonly layer:Phaser.GameObjects.Container) {}
  private ensure(kind:Surface) {
    const name='lane-effect-'+kind;
    const textures=this.scene.textures;
    if(textures.exists(name))return name;
    if(!textures.createCanvas)return null;
    const bank=textures.createCanvas(name,W*4,H*2);
    if(!bank)return null;
    const c=bank.getContext();
    for(let i=0;i<FRAMES;i++){
      const ax=(i%4)*W,ay=Math.floor(i/4)*H;
      const phase=TAU*i/FRAMES;
      c.save();c.beginPath();c.rect(ax+2,ay+2,W-4,H-4);c.clip();
      c.translate(ax+X,ay+Y);
      c.lineJoin='round';c.lineCap='round';
      switch(kind) {
        case 'breath': case 'sun': furnace(c,phase,kind==='sun');break;
        case 'abyss': abyss(c,phase);break;
        case 'fracture':fracture(c,phase);break;
        case 'arrow':case 'bolt':discharge(c,phase,kind==='bolt');break;
        case 'meteor':case 'stone':rock(c,phase,kind==='meteor');break;
        default:current(c,phase,kind);
      }
      c.restore();bank.add(String(i),0,ax,ay,W,H);
    }
    bank.refresh();
    return name;
  }
  begin(){ this.cursor=0; }
  draw(style:ProceduralProjectileStyle,pose:ProceduralProjectilePose,frame:number,alpha=1,vertical=pose.height>pose.width*1.25,floor=Infinity) {
    const kind=surfaceFor(style,vertical);
    if(!kind||this.cursor>=24)return false;
    const name=this.ensure(kind);if(!name)return false;
    const [w,h]=sheets[kind]!;
    const idx=String(Math.floor(frame/3)%FRAMES);
    let node=this.pool[this.cursor++];
    if(!node){
      node=this.scene.add.image(0,0,name,idx).setDepth(34);
      this.layer.add(node);this.pool.push(node);
    }
    node.setTexture(name,idx).setOrigin(sheetAnchor(pose.facing),Y/H).setFlipX(pose.facing<0).setVisible(true)
      .setDepth(kind==='breath'&&!pose.reflected?9.3:34)
      .setPosition(pose.x,pose.y).setScale(pose.width/w,pose.height/h).setAlpha(alpha);
    const cropHeight=(floor-pose.y)*h/pose.height+Y+2;
    if((kind==='stone'||kind==='meteor'||kind==='bolt') && cropHeight<H)node.setCrop(0,0,W,Math.max(1,cropHeight));
    else if(node.isCropped)node.setCrop();
    if(pose.reflected)node.setTint(0x8ffeff);else node.clearTint();
    return true;
  }
  finish(){for(let n=this.cursor;n<this.pool.length;n++)this.pool[n]!.setVisible(false);}
  clear(){this.begin();this.finish();}
}
