import { describe,expect,it } from 'vitest';
import { Btn,FightSim,ICE_TIME,px,type FighterDef } from '../../src/core';
import { aokijiDef } from '../../src/characters/aokiji/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';

function match(second:FighterDef=luffyDef, gap=48, mirror=false, enabled=true) {
  const sim=new FightSim({p1:mirror?second:aokijiDef,p2:mirror?aokijiDef:second,
    introFrames:0,roundTime:-1,wideStage:true,iceTime:enabled,controlModes:['simple','simple']});
  const caster=sim.state.fighters[mirror?1:0];
  const target=sim.state.fighters[mirror?0:1];
  target.x=px(mirror?-gap:gap);
  caster.x=0;
  const tick=(attack=0,defence=0)=>sim.step(mirror?{p1:defence,p2:attack}:{p1:attack,p2:defence});
  const touch=(defence=0)=>{
    for(let i=0;i<23;i++){
      tick(i===0?Btn.Skill5:0,defence);
      if(sim.hits.length)return sim.hits[0];
    }
    return undefined;
  };
  return {sim,caster,target,tick,touch};
}

describe('close Ice Time and distant projectile reflection share one command',()=>{
  it.each([false,true])('holds a target only after palm contact, mirrored %s',mirror=>{
    const {touch,caster,target,sim,tick}=match(luffyDef,48,mirror);
    const hit=touch();
    expect(hit?.moveId).toBe('sp_ice_mirror');
    expect(hit?.kind).toBe('hit');
    expect(hit?.damage).toBe(0);
    expect(hit!.overlap!.w).toBeGreaterThan(0);
    expect(caster.stateFrame).toBe(7);
    expect(target.iceTime?.caster).toBe(caster.player);
    expect(target.hp).toBe(target.def.maxHp);
    const frozen=target.x;
    for(let i=0;i<ICE_TIME.stop+ICE_TIME.hold-1;i++){
      tick(0,i%3?Btn.Up:Btn.A);
      expect(target.x).toBe(frozen);
      expect(target.airborne).toBe(false);
      expect(target.iceTime).toBeDefined();
    }
    tick();
    expect(target.iceTime).toBeUndefined();
    expect(target.stun).toBe(0);
    expect(sim.state.phase).toBe('fight');
  });
  it.each([false,true])('confirms into Ice Saber on the next press and releases the frozen pose, mirrored %s',mirror=>{
    const {touch,sim,caster,target,tick}=match(luffyDef,45,mirror);
    touch();
    expect(sim.skillAvailability(caster.player,1).available).toBe(true);
    expect(sim.skillAvailability(caster.player,4).available).toBe(false);
    tick(Btn.Skill2);
    for(let i=0;i<30 && target.iceTime;i++)tick();
    expect(target.iceTime).toBeUndefined();
    expect(sim.hits[0]?.moveId).toBe('sp_ice_blade');
    expect(sim.hits[0]?.comboHits).toBe(1);
    expect(target.hp).toBe(target.def.maxHp-90);
    expect(caster.moveId).toBe('sp_ice_blade');
  });
  it('cannot freeze on block, jump, invulnerable roll, distance or the archived rules',()=>{
    const guard=match(luffyDef,39);
    expect(guard.touch(Btn.Right)?.kind).toBe('block');
    expect(guard.target.iceTime).toBeUndefined();
    expect(guard.sim.skillAvailability(0,1).available).toBe(false);
    const air=match();air.tick(0,Btn.Up);
    expect(air.touch(Btn.Up)).toBeUndefined();
    expect(air.target.iceTime).toBeUndefined();
    const rolling=match();
    rolling.tick(0,Btn.Left|Btn.A|Btn.B);
    expect(rolling.touch()).toBeUndefined();
    const far=match(luffyDef,100);
    expect(far.touch()).toBeUndefined();
    const legacy=match(luffyDef,46,false,false);
    expect(legacy.touch()).toBeUndefined();
    expect(legacy.target.iceTime).toBeUndefined();
  });
  it('allows no stun loop and a position reset clears both the hold and its protection',()=>{
    const d=match();
    d.touch();
    const until=d.target.iceImmuneUntil!;
    let count=0;
    while(d.sim.state.frame<until){
      d.tick(d.sim.state.frame%2===0?Btn.Skill5:0);
      count+=d.sim.hits.filter(ev=>ev.moveId==='sp_ice_mirror').length;
    }
    expect(count).toBe(0);
    expect(d.target.iceTime).toBeUndefined();
    d.sim.resetPositions();
    for(const fighter of d.sim.state.fighters){
      expect(fighter.iceTime).toBeUndefined();expect(fighter.iceImmuneUntil).toBeUndefined();
    }
  });
  it('does not resolve a simultaneous touch by player number',()=>{
    const d=match(aokijiDef,45);
    d.tick(Btn.Skill5,Btn.Skill5);
    for(let i=0;i<10 && !d.sim.hits.length;i++)d.tick();
    expect(d.sim.hits[0]?.kind).toBe('clash');
    expect(d.caster.iceTime).toBeUndefined();
    expect(d.target.iceTime).toBeUndefined();
  });
  it('reflects a distant projectile without a remote freeze',()=>{
    const d=match(akainuDef,182);
    d.tick(0,Btn.Skill2);
    let reflected=false, attempt=false;
    for(let i=0;i<135;i++){
      const q=d.sim.state.projectiles[0];
      const trigger=!attempt && q && q.x<px(114);
      if(trigger)attempt=true;
      d.tick(trigger?Btn.Skill5:0);
      if(d.sim.hits.some(h=>h.kind==='reflect'))reflected=true;
      expect(d.target.iceTime).toBeUndefined();
    }
    expect(reflected).toBe(true);
  });
});
