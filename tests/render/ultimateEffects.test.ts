import { describe, expect, it } from 'vitest';
import { Btn, FightSim, px, type FighterDef } from '../../src/core';
import { aokijiDef } from '../../src/characters/aokiji/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { CREW_PLAYABLE } from '../../src/characters/crewEdition';
import { rosterCandidates0929 } from '../../src/characters/rosterCandidates0929';
import { STAGE_THEMES, StageClock, type BackdropId } from '../../src/render/fx/ultimateTimeline';
import { burstProfile } from '../../src/render/fx/strikeBurst';
import { moveTiming } from '../../src/render/duelMotion';

const defs:Record<string,FighterDef>=Object.fromEntries([luffyDef,akainuDef,...rosterCandidates0929.map(r=>r.def)].map(d=>[d.id,d]));
const fight=(p1:FighterDef,p2:FighterDef=luffyDef,gap=46)=>{
  const game=new FightSim({p1,p2,controlModes:['simple','simple'],roundTime:-1,introFrames:0,
    wideStage:true,iceTime:true,gear5Enabled:[true,true]});
  const [a,b]=game.state.fighters;
  a.meter=b.meter=300;a.x=-px(gap/2);b.x=px(gap/2);
  return game;
};

describe('ultimate scenery uses live casts and each combat clock',()=>{
  it('has exactly the 21 equipped finishers plus the separate awakening',()=>{
    expect(Object.keys(STAGE_THEMES).sort()).toEqual([...CREW_PLAYABLE,'gear5'].sort());
    expect(new Set(Object.values(STAGE_THEMES).map(t=>t.move)).size).toBe(22);
    for(const id of CREW_PLAYABLE)expect(STAGE_THEMES[id as BackdropId].move).toBe(defs[id]!.skillSlots![8]);
  });
  it.each(CREW_PLAYABLE)('%s plays once facing both directions and fades after the real move',id=>{
    const def=defs[id]!,move=def.moves.find(m=>m.id===def.skillSlots![8])!;
    const stage=id as BackdropId;
    for(const mirror of [false,true]){
      const sim=mirror?fight(luffyDef,def):fight(def);
      const clock=new StageClock();
      let first=-1,max=0,starts=0,previous=false;
      const beats=new Set<number>();
      for(let tick=0;tick<245;tick++){
        const input=tick===0?Btn.Skill9:0;
        sim.step(mirror?{p1:0,p2:input}:{p1:input,p2:0});
        clock.step(sim.state,false);
        const cue=clock.current;
        if(cue){
          if(!previous)starts++;
          expect(cue.id).toBe(stage);
          expect(cue.facing).toBe(mirror?-1:1);
          if(cue.release!==null&&first===-1)first=tick;
          if(cue.beat>=0)beats.add(cue.beat);
          max=Math.max(max,cue.weight);
          if(cue.weight<0||cue.weight>1||!Number.isFinite(cue.weight))throw Error('Bad weight '+cue.weight);
        }
        previous=!!cue;
      }
      expect(starts).toBe(1);
      expect(max).toBeGreaterThan(.88);
      expect(first).toBe(moveTiming(move).first);
      expect(beats.size).toBe(move.throwData?2:moveTiming(move).beats.length);
      expect(clock.current).toBeNull();
    }
  });
  it('respects off, reset, cancellation, unchanged simulation frames and the ordinary controls',()=>{
    const clock=new StageClock();
    const sim=fight(aokijiDef);
    sim.step({p1:Btn.Skill9,p2:0});clock.step(sim.state,false);
    const first={...clock.current};
    for(let i=0;i<20;i++)clock.step(sim.state,false);
    expect(clock.current).toEqual(first);
    sim.step({p1:0,p2:0});clock.step(sim.state,true);expect(clock.current).toBeNull();
    clock.clear();sim.resetPositions();clock.step(sim.state,false);expect(clock.current).toBeNull();
    const poke=fight(luffyDef);poke.step({p1:Btn.A,p2:0});clock.step(poke.state,false);
    expect(clock.current).toBeNull();
    const interrupted=fight(defs.rocks!);
    let changed=false;
    for(let i=0;i<90;i++){
      interrupted.step({p1:i===0?Btn.Skill9:0,p2:i===9?Btn.A:0});
      clock.step(interrupted.state,false);
      if(interrupted.hits.some(h=>h.defender===0&&h.kind==='hit'))changed=true;
      if(changed&&clock.current)expect(clock.current.release).toBeNull();
    }
    expect(changed).toBe(true);
    expect(clock.current).toBeNull();
  });
  it('tracks the Gear 5 activation with its own frame 24, without replacing the normal ninth slot',()=>{
    const clock=new StageClock(),sim=fight(luffyDef);
    for(let i=0;i<=24;i++){
      sim.step({p1:i===0?Btn.Awakening:0,p2:0});
      clock.step(sim.state,false);
      expect(clock.current?.id).toBe('gear5');
      expect(clock.current?.release).toBe(i===24?sim.state.frame:null);
    }
    expect(sim.state.fighters[0].form).toBe('gear5');
  });
  it('uses one background during simultaneous casts and never gives a blocked hit a finisher',()=>{
    const clock=new StageClock(),sim=fight(aokijiDef,defs.shanks!,190);
    const lead=new Set<string>();
    for(let i=0;i<23;i++){
      sim.step({p1:i?0:Btn.Skill9,p2:i?0:Btn.Skill9});
      clock.step(sim.state,false);if(clock.current)lead.add(clock.current.id);
    }
    expect(lead.size).toBe(1);
    const defended=fight(aokijiDef);
    let blocks=0;
    for(let i=0;i<128;i++){
      defended.step({p1:i?0:Btn.Skill9,p2:Btn.Right});
      for(const h of defended.hits){
        const p=burstProfile(h,defended.state)!;
        expect(p.guard).toBe(true);expect(p.finisher).toBe(false);blocks++;
      }
    }
    expect(blocks).toBe(2);
  });
  it.each(['beckman','kizaru'])('waits for the final shot of %s before showing the full impact',id=>{
    const sim=fight(defs[id]!,luffyDef,100);
    const hits:boolean[]=[];
    for(let frame=0;frame<177;frame++){
      sim.step({p1:frame?0:Btn.Skill9,p2:0});
      for(const h of sim.hits)if(h.kind==='hit'&&h.projectile)hits.push(burstProfile(h,sim.state)!.finisher);
    }
    expect(hits.length).toBeGreaterThan(1);
    expect(hits.at(-1)).toBe(true);
    expect(hits.slice(0,-1).every(v=>!v)).toBe(true);
  });
  it('keeps freeze contact, a real breaker and a whiff distinct',()=>{
    const sim=fight(aokijiDef);
    let frozen=false,broken=false;
    for(let i=0;i<76;i++){
      sim.step({p1:i===0?Btn.Skill5:i===17?Btn.Skill2:0,p2:0});
      for(const h of sim.hits){
        if(h.moveId==='sp_ice_mirror'){
          expect(burstProfile(h,sim.state)).toBeUndefined();frozen=true;
        }else{
          expect(h.moveId).toBe('sp_ice_blade');expect(burstProfile(h,sim.state)?.guard).toBe(false);broken=true;
        }
      }
    }
    expect(frozen&&broken).toBe(true);
    const far=fight(aokijiDef,luffyDef,260);
    let events=0;
    for(let i=0;i<105;i++){far.step({p1:i?0:Btn.Skill9,p2:0});events+=far.hits.length;}
    expect(events).toBe(0);
  });
});
