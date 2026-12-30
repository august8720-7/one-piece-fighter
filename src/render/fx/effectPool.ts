import type Phaser from 'phaser';
import { RENDER_SCALE as S, SCREEN_W, SCREEN_H } from '../screen';
import { INK_STAMPS, paintStamp, type Stamp } from './inkArt';
import { paintVista, SKY_W, SKY_H } from './ultimateArt';
import { STAGE_THEMES, type BackdropId } from './ultimateTimeline';
import { unit } from './inkStrokes';

const ATLAS='combat-ink-17';
const prefix='combat-vista-17-';
const tile=256;
export const EFFECT_SPRITES=224;
export interface Lens {cx:number; width:number; floor:number; height:number}

function inks(scene:Phaser.Scene) {
  if(scene.textures.exists(ATLAS))return true;
  if(!scene.textures.createCanvas)return false;
  const sheet=scene.textures.createCanvas(ATLAS,tile*4,tile*4);
  if(!sheet)return false;
  const c=sheet.getContext();
  INK_STAMPS.forEach((kind,i)=>{
    const x=tile*(i%4),y=tile*Math.floor(i/4);
    c.save();c.translate(x,y);
    c.beginPath();c.rect(1.5,1.5,tile-3,tile-3);c.clip();
    c.lineCap='round';c.lineJoin='round';
    paintStamp(c,kind);c.restore();
    sheet.add(kind,0,x,y,tile,tile);
  });
  sheet.refresh();
  return true;
}

/** Static raster work happens once per bout. A fixed pool keeps particles,
 * the lighting and the temporary background inside the regular world layer. */
export class EffectPool {
  private readonly sprites:Phaser.GameObjects.Image[]=[];
  private readonly allocated=new Set<string>();
  private readonly ready:boolean;
  private cursor=0;

  constructor(private readonly scene:Phaser.Scene,private readonly layer:Phaser.GameObjects.Container) {
    this.ready=inks(scene);
    scene.events?.once('shutdown',()=>{
      // Match-specific planes can be several megabytes. Keep only the small
      // shared brush sheet between visits to the character select screen.
      for(const name of this.allocated) if(scene.textures.exists(name))scene.textures.remove(name);
      this.allocated.clear();
    });
  }

  prepare(actor:string):void {
    if(!this.ready||!Object.hasOwn(STAGE_THEMES,actor))return;
    const name=prefix+actor;
    if(this.allocated.has(name)||this.scene.textures.exists(name))return;
    const bank=this.scene.textures.createCanvas(name,SKY_W,SKY_H);
    if(!bank)return;
    paintVista(bank.getContext(),actor as BackdropId);
    bank.refresh();
    this.allocated.add(name);
  }

  begin(floor:number):Lens {
    this.cursor=0;
    const scale=Math.max(.25,this.layer.scaleX);
    return {cx:(SCREEN_W*.5-this.layer.x)/S/scale,width:SCREEN_W/S/scale,floor,
      height:SCREEN_H/S/scale};
  }
  private take(key:string,frame?:string) {
    if(!this.ready||this.cursor>=EFFECT_SPRITES)return null;
    let q=this.sprites[this.cursor];
    if(!q){
      q=this.scene.add.image(0,0,key,frame);
      this.layer.add(q);this.sprites.push(q);
    }else if(q.texture.key!==key)q.setTexture(key,frame);
    else if(frame&&q.frame.name!==frame)q.setFrame(frame);
    this.cursor++;
    return q.setVisible(true);
  }
  ink(kind:Stamp,x:number,y:number,w:number,h:number,z:number,opacity:number,
    tint=0xffffff,angle=0,add=false,originY=.5,flip=false) {
    if(opacity<=.013||w<.12||h<.12)return;
    const q=this.take(ATLAS,kind);
    if(!q)return;
    q.setPosition(x*S,y*S).setDisplaySize(w*S,h*S).setOrigin(.5,originY)
      .setDepth(z).setFlipX(flip).setRotation(angle).setTint(tint).setAlpha(unit(opacity)).setBlendMode(add?'ADD':'NORMAL');
  }
  sky(id:BackdropId,view:Lens,weight:number,phase:number,direction:number) {
    if(weight<.01)return;
    const key=prefix+id;
    if(!this.scene.textures.exists(key))return;
    const q=this.take(key);if(!q)return;
    const width=view.width*(1.11-.028*phase);
    q.setOrigin(.5,1).setPosition((view.cx+direction*view.width*(.021-.037*phase))*S,(view.floor+7)*S)
      .setDisplaySize(width*S,view.height*(.879+.032*phase)*S).setRotation(0).setDepth(.6)
      .setFlipX(direction<0).clearTint().setAlpha(unit(weight)).setBlendMode('NORMAL');
  }
  finish(){
    for(let n=this.cursor;n<this.sprites.length;n++)this.sprites[n]!.setVisible(false);
  }
  clear(){this.cursor=0;this.finish();}
}
