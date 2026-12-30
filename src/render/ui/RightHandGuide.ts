import type Phaser from 'phaser';
import layout from '../../input/crewKeyboard.json';
import { type Action, type KeyBinding, keyLabel } from '@input/keymap';
import { ui, font } from '../screen';
import { UI } from './MenuList';

const rows = [
  ['Awakening','Skill1','Skill2','Skill3','A','B'],
  ['Blowback','Skill4','Skill5','Skill6','C','D'],
  ['Skill7','Skill8','Skill9'],
] as const;
const labels = {
  Awakening:'五档', Blowback:'吹飞', A:'轻拳', B:'轻脚', C:'重拳', D:'重脚',
  Skill1:'技 1',Skill2:'技 2',Skill3:'技 3',Skill4:'技 4',Skill5:'技 5',Skill6:'技 6',
  Skill7:'超 1',Skill8:'超 2',Skill9:'终极',
};

/** Physical keyboard positions for the laptop layout, not a second mapping.
 * For custom keys the live settings list remains authoritative. */
export function matchesRightHand(keys:KeyBinding, awakening:string|null):boolean {
  return awakening==='KeyT' && Object.entries(layout).every(([action,code])=>keys[action as Action]===code);
}

export class RightHandGuide {
  private readonly layer:Phaser.GameObjects.Container;
  private readonly cursor:Phaser.GameObjects.Graphics;
  private readonly positions = new Map<string,[number,number,number]>();
  private highlighted='';

  constructor(scene:Phaser.Scene) {
    const layer=this.layer=scene.add.container(ui(537),ui(161)).setVisible(false);
    const g=scene.add.graphics();
    layer.add(g);
    const text=(x:number,y:number,s:string,size:number,color:string,bold=false,anchor=0)=>{
      const node=scene.add.text(ui(x),ui(y),s,{fontFamily:UI.font,fontSize:font(size),color,
        fontStyle:bold?'bold':'normal'}).setOrigin(anchor,.5);
      layer.add(node);
    };
    text(0,9,'右手出招',16,UI.text,true);
    text(348,9,'左手  W A S D  移动',12,'#b4cfde',false,1);
    const cap=(x:number,y:number,w:number,h:number,action:string,fill:number,edge:number)=>{
      this.positions.set(action,[x,y,w]);
      g.fillStyle(0x020d18).fillRoundedRect(ui(x),ui(y+3),ui(w),ui(h),ui(5));
      g.fillStyle(fill).fillRoundedRect(ui(x),ui(y),ui(w),ui(h),ui(5));
      g.fillStyle(edge).fillRoundedRect(ui(x+4),ui(y),ui(w-8),ui(2),ui(1));
    };
    rows.forEach((row,r)=>row.forEach((action,c)=>{
      const glyph=action==='Awakening'?'T':action==='D'?';':keyLabel(layout[action]);
      const x=[0,13,39][r]!+c*55,y=32+r*54;
      const combat=action.startsWith('Skill'), finisher=r===2;
      cap(x,y,49,47,action,finisher?0x573a29:combat?0x113f53:0x203246,
        finisher?0xffbd52:combat?0x58dce6:0x5b788f);
      text(x+24.5,y+16,glyph,18,finisher?'#ffcd76':combat?'#9bf9ff':UI.text,true,.5);
      text(x+24.5,y+35,labels[action],11,UI.text,false,.5);
    }));
    cap(22,195,216,29,'Roll',0x263f51,0x89bbce);
    text(130,209,'空格     翻滚',13,UI.text,true,.5);
    text(346,211,'分号不按 Shift',11,'#a6c9da',false,1);
    text(0,248,'三行技能对应技能盘，按 Tab 可在对战中查看。',12,'#cfdee9');
    text(0,271,'改键请在左侧选中动作，按回车后再按新键。',12,'#cfdee9');
    text(0,294,'按 Esc 取消改键，退格可解除觉醒键。',12,'#97b5ca');
    this.cursor=scene.add.graphics();
    layer.add(this.cursor);
  }
  show(visible:boolean, action?:string):void {
    this.layer.setVisible(visible);
    if(!visible || this.highlighted===(action??''))return;
    this.highlighted=action??'';
    this.cursor.clear();
    const key=this.positions.get(this.highlighted);
    if(!key)return;
    const [x,y,w]=key;
    this.cursor.lineStyle(ui(1.5),0xffedb5,1).strokeRoundedRect(ui(x-1),ui(y-1),ui(w+2),ui(w===49?49:31),ui(6));
  }
}
