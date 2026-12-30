import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Btn, SKILL_BUTTONS } from '../../src/core';
import { KeyboardInput } from '../../src/input/keyboard';
import { defaultKeyConfig, keyConflicts, keyLabel, loadKeyConfig, muteShortcutAvailable,
  P2_NO_NUMPAD, P2_SIMPLE_NO_NUMPAD, saveKeyConfig, toKeyMap } from '../../src/input/keymap';
import { awakeningConflicts } from '../../src/input/awakening';
import { matchesRightHand } from '../../src/render/ui/RightHandGuide';

vi.mock('../../src/characters/crewEdition',()=>({CREW_EDITION:true}));
const modes=['simple','simple'] as const;
const grid='YUIHJKBNM'.split('').map(s=>'Key'+s);
let storage:Map<string,string>;
let surface:EventTarget;
function press(code:string, down:boolean) {
  const event=Object.assign(new Event(down?'keydown':'keyup',{cancelable:true}),{code});
  surface.dispatchEvent(event);
  return event.defaultPrevented;
}
beforeEach(()=>{
  storage=new Map();
  surface=new EventTarget();
  vi.stubGlobal('window',surface);
  vi.stubGlobal('localStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(k:string,v:string)=>storage.set(k,v)});
});
afterEach(()=>vi.unstubAllGlobals());

describe('laptop shortcut layout',()=>{
  it('separates four directions, nine special moves, four strikes and the two macros',()=>{
    const cfg=defaultKeyConfig(modes);
    expect(matchesRightHand(cfg.p1,'KeyT')).toBe(true);
    expect(matchesRightHand({...cfg.p1,Skill4:'KeyQ'},'KeyT')).toBe(false);
    const map=toKeyMap(cfg.p1);
    expect(Object.keys(map)).toHaveLength(19);
    expect(grid.map(key=>map[key])).toEqual(SKILL_BUTTONS);
    expect([map.KeyO,map.KeyP,map.KeyL,map.Semicolon,map.Space,map.KeyG])
      .toEqual([Btn.A,Btn.B,Btn.C,Btn.D,Btn.A|Btn.B,Btn.C|Btn.D]);
    expect(keyLabel(cfg.p1.D)).toBe('分号');
    expect(keyLabel(cfg.p1.Roll)).toBe('空格');
    expect(muteShortcutAvailable(cfg)).toBe(false);
    for(const p2 of [cfg.p2,P2_SIMPLE_NO_NUMPAD,P2_NO_NUMPAD]){
      expect(keyConflicts({p1:cfg.p1,p2})).toEqual([]);
      expect(awakeningConflicts({p1:'KeyT',p2:'PageUp'},{p1:cfg.p1,p2})).toEqual([]);
    }
  });
  it('accepts all the right-hand keys without losing a held A or D, including M',()=>{
    const keyboard=new KeyboardInput(defaultKeyConfig(modes));
    try {
      for(const dir of ['KeyA','KeyD']){
        const direction=dir==='KeyA'?Btn.Left:Btn.Right;
        press(dir,true);
        for(const [i,k] of grid.entries()){
          expect(press(k,true)).toBe(true); press(k,false);
          expect(keyboard.snapshot()).toEqual({p1:direction | SKILL_BUTTONS[i]!,p2:0});
          expect(keyboard.snapshot().p1).toBe(direction);
        }
        press(dir,false);keyboard.snapshot();
      }
      for(const key of ['KeyQ','KeyE','KeyX','KeyZ','KeyC','KeyV']){
        expect(press(key,true)).toBe(false); press(key,false);
      }
      expect(keyboard.snapshot().p1).toBe(0);
    } finally { keyboard.destroy(); }
  });
  it('migrates only the stock preset and never writes the legacy store',()=>{
    const old={...defaultKeyConfig().p1,...Object.fromEntries([...'QERFGZXCV'].map((c,i)=>['Skill'+(i+1),'Key'+c]))};
    storage.set('opf.keys.simple.v2',JSON.stringify({p1:old}));
    expect(loadKeyConfig(modes)).toEqual(defaultKeyConfig(modes));
    const custom=JSON.stringify({p1:{...old,Skill1:'KeyP'}});
    storage.set('opf.keys.simple.v2',custom);
    expect(loadKeyConfig(modes).p1).toEqual({...old,Skill1:'KeyP'});
    const edited=defaultKeyConfig(modes);
    edited.p1.Skill1='KeyR';
    saveKeyConfig(edited,modes);
    expect(loadKeyConfig(modes)).toEqual(edited);
    expect(storage.get('opf.keys.simple.v2')).toBe(custom);
  });
});
