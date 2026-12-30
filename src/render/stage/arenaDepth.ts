import type Phaser from 'phaser';
import { ui, UI_SCALE } from '../screen';
import type { ArenaId } from './arenaJourney';

type Context = CanvasRenderingContext2D;

function hull(ctx:Context) {
  // A distant two-masted cutter. Draw once, at higher density than it appears.
  const line=(x:number,y:number,a:number,b:number,width:number,color:string)=>{
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  };
  const sail=(x:number,y:number,w:number,h:number,d:number)=>{
    ctx.beginPath();ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+w*d*.27,y+h*.66,x+w*d*.83,y+h*.81,x+w*d,y+h);
    ctx.quadraticCurveTo(x+w*d*.35,y+h*.82,x,y+h*.98);
    ctx.closePath();
    const fill=ctx.createLinearGradient(x,y,x+w*d,y+h);
    fill.addColorStop(0,'#89acbb');fill.addColorStop(.45,'#f7edd0');fill.addColorStop(.94,'#bdd6d5');
    ctx.fillStyle=fill;ctx.fill();
    ctx.strokeStyle='#628fa6';ctx.lineWidth=.56;ctx.stroke();
    for(let i=1;i<=3;i++){
      const v=i*.21;
      line(x+w*d*v,y+h*(.22+.81*Math.sqrt(v)),x+w*d*v,y+h*.93,.3,'#7696a078');
    }
  };
  const pole='#446c84';
  line(15,76,67,66,1,pole);
  line(48,72,48,10,1.45,pole);
  line(77,74,77,30,1.35,pole);
  line(12,77,48,13,.53,pole);
  line(48,16,77,30,.5,pole);
  line(77,29,101,72,.52,pole);
  sail(46,17,33,52,-1);sail(49,19,27,47,1);sail(78,34,24,35,1);
  line(48,11,37,14,1.05,'#be5840');
  line(47,12,42,14,2,'#cc7156');
  ctx.fillStyle='#416478';
  ctx.beginPath();ctx.moveTo(13,73);ctx.lineTo(94,72);ctx.lineTo(87,81);ctx.lineTo(27,81);ctx.closePath();ctx.fill();
  line(20,75,93,74,1.5,'#b79065');
  line(52,69,83,69,4,'#7396a0');
  for(let i=0;i<9;i++)line(28+i*6,77,31+i*6,77,.84,'#d4e0cd');
  for(let i=0;i<13;i++){
    const v=Math.sin(i*41);
    line(38+v*25,82+i*1.25,70-v*32,82+i*1.25,.64,i%2?'#cfedf3ad':'#568b9a8e');
  }
}

function rail(ctx:Context,id:ArenaId) {
  const snowy=id==='aurora';
  const iron=id==='forge'||id==='tempest';
  const shrine=id==='maple'||id==='belfry';
  const dark=iron?'#19232d':snowy?'#365375':shrine?'#7d3c26':'#644532';
  const mid=iron?'#46505b':snowy?'#6685a1':shrine?'#a25233':'#967055';
  const lit=iron?'#808891':snowy?'#daeaf8':shrine?'#df8852':'#d2ab76';
  const shine=snowy?'#f2feff':iron?'#b38c69':'#edd4a8';
  const band=(x:number,y:number,w:number,h:number)=>{
    const gradient=ctx.createLinearGradient(x,y,x+w,y);
    for(const [i,c] of [dark,mid,lit,mid,dark].entries())gradient.addColorStop(i*.25,c);
    ctx.fillStyle=gradient;ctx.fillRect(x,y,w,h);
    ctx.fillStyle=shine;ctx.fillRect(x+1,y,w-2,1);
    ctx.fillStyle=dark;ctx.fillRect(x+1,y+h-1,w-2,1);
  };
  const post=(x:number,h:number)=>{
    const top=76-h;
    band(x-7,top,14,h);
    if(!iron)for(let i=0;i<5;i++){
      ctx.fillStyle=i%2?'#20130e40':'#ffcd9023';
      ctx.fillRect(x-5+i*2.3,top+3+i*.65,.65,h*.7);
    }
    band(x-9,top,18,4);
    band(x-8,top+h-7,16,7);
    ctx.fillStyle=lit;
    ctx.beginPath();ctx.ellipse(x,top,9,2,0,0,Math.PI*2);ctx.fill();
    if(iron){
      for(let i=0;i<3;i++){
        ctx.fillStyle=dark;ctx.fillRect(x-3+i*3,top+5,1.75,2.4);
      }
    } else {
      ctx.fillStyle=snowy?'#fafafa':shine;
      ctx.beginPath();ctx.ellipse(x-1,top-.7,6,snowy?2.5:1,0,0,Math.PI*2);ctx.fill();
    }
    if(shrine){
      band(x-10,top-4,20,4);
      ctx.fillStyle=dark;ctx.beginPath();ctx.moveTo(x-12,top-4);ctx.lineTo(x,top-11);ctx.lineTo(x+12,top-4);ctx.closePath();ctx.fill();
    }
  };
  const rope=(a:number,b:number,y:number,curve:number)=>{
    ctx.lineCap='round';
    for(const [i,c] of [dark,iron?mid:lit,shine].entries()){
      ctx.beginPath();ctx.moveTo(a,y-i*.48);ctx.quadraticCurveTo((a+b)/2,y+curve-i*.48,b,y-i*.48);
      ctx.strokeStyle=c;ctx.lineWidth=[3.6,2.3,.72][i]!;
      if(i===2 && !shrine)ctx.setLineDash([2,3]);
      ctx.stroke();ctx.setLineDash([]);
    }
  };
  if(shrine){
    for(const h of [49,66]){ctx.fillStyle=dark;ctx.fillRect(15,h,216,6);ctx.fillStyle=lit;ctx.fillRect(15,h,216,1.45);}
    for(let i=0;i<8;i++)band(29+i*25,55,3.5,11);
  } else {
    rope(17,125,48,iron?26:35);rope(125,231,48,iron?26:34);
  }
  for(const x of [17,125,231]) {
    post(x,x===125?43:36);
    if(!shrine)for(let i=0;i<3;i++)rope(x-8,x+8,44+i*3,4);
  }
}

/** Small original landmarks give the eye a mid-distance speed reference.
 * Textures are reused across rounds. Offscreen props take no draw calls. */
export class ArenaDepth {
  private readonly items:{node:Phaser.GameObjects.Image; position:number; size:number; afloat:boolean}[]=[];
  constructor(scene:Phaser.Scene,id:ArenaId){
    if(id==='marineford')return;
    const make=(key:string,w:number,h:number,paint:(ctx:Context)=>void)=>{
      if(scene.textures.exists(key))return true;
      const texture=scene.textures.createCanvas(key,w*2,h*2);
      if(!texture)return false;
      const ctx=texture.getContext();
      ctx.save();ctx.scale(2,2);paint(ctx);ctx.restore();texture.refresh();
      return true;
    };
    if(id==='jetty' && make('duel-sail',114,101,hull)){
      for(const [x,size] of [[-185,.51],[283,.33]] as const) {
        const node=scene.add.image(0,0,'duel-sail').setAlpha(.65).setDepth(-19.6).setOrigin(.5,.8).setFlipX(x>0);
        this.items.push({node,position:x,size,afloat:true});
      }
    }
    const key='duel-rail-'+id;
    if(make(key,248,76,ctx=>rail(ctx,id))){
      for(const [x,size] of [[-756,.85],[-353,.65],[381,.72],[802,.92]] as const){
        const node=scene.add.image(0,0,key).setDepth(-19.4).setOrigin(.5,1).setAlpha(id==='tempest'?.74:.9);
        this.items.push({node,position:x,size,afloat:false});
      }
    }
  }
  draw(cam:number,zoom:number,seam:number,dx:number,dy:number,frame:number,reduced:boolean){
    for (const {node,position,size,afloat} of this.items) {
      const factor=afloat?.37:.72, depth=1+(zoom-1)*factor;
      const x=480+dx+(position-cam*2*factor)*depth;
      const visible=x>-125 && x<1085;
      node.setVisible(visible);
      if(!visible)continue;
      const bob=afloat&&!reduced?Math.sin(frame*.032+position)*.68:0;
      const y=seam+dy+(afloat?(-105+size*27)+bob:1.25);
      node.setScale(UI_SCALE*size*depth*.5).setPosition(ui(x),ui(y));
    }
  }
}
