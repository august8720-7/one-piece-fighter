import { describe, expect, it } from 'vitest';
import { Btn, FightSim, MAX_SEPARATION, SKILL_BUTTONS, SUBPIXEL, WIDE_LIMITS, px, type FighterDef } from '../../src/core';
import { luffyDef } from '../../src/characters/luffy/def';
import { akainuDef } from '../../src/characters/akainu/def';
import { rosterCandidates0929 } from '../../src/characters/rosterCandidates0929';
import { CREW_PLAYABLE } from '../../src/characters/crewEdition';
import { DuelCamera,groundCameraX } from '../../src/render/duelCamera';
import { RENDER_SCALE as S,SCREEN_W as width,ui } from '../../src/render/screen';
import { arenaProjection } from '../../src/render/stage/scrollingArena';
import { ARENA_IDS } from '../../src/render/stage/arenaJourney';
import { DUEL_STYLES, gestureOf, strikeStyle } from '../../src/render/fx/duelStyle';
import { moveTiming, beatAt, weightShift } from '../../src/render/duelMotion';
import { breathMouth, dropSchool, ShotPaths, SHOT_MEMORY } from '../../src/render/fx/duelProjectiles';
import { sheetAnchor, surfaceFor } from '../../src/render/fx/elementSheets';
import { endedProjectileVisual } from '../../src/render/fx/movePresentation';
import { fightHint, iceSaberReady } from '../../src/render/hud/fightHint';
import { DEFAULT_SIMPLE_P1 } from '../../src/input/keymap';
import { WalkPhase } from '../../src/render/motionPresentation';

const defs:Record<string,FighterDef>=Object.fromEntries([luffyDef,akainuDef,...rosterCandidates0929.map(row=>row.def)].map(d=>[d.id,d]));
const view={width,groundY:ui(460),top:ui(76),sideMargin:ui(24)};
const duel=(wide=true)=>new FightSim({p1:luffyDef,p2:akainuDef,introFrames:0,roundTime:-1,wideStage:wide,controlModes:['simple','simple']});

describe('wide playing lane',()=>{
  it('keeps legacy reset distances and admits longer retreats without moving an idle opponent',()=>{
    const legacy=duel(false);
    expect(legacy.state.fighters[1].x).toBe(px(90));
    expect(legacy.limits.separation).toBe(MAX_SEPARATION);
    const sim=duel();
    const [left,right]=sim.state.fighters;
    const stationary=right.x;
    for(let tick=0;tick<540;tick++)sim.step({p1:Btn.Left,p2:0});
    expect(right.x).toBe(stationary);
    expect(right.x-left.x).toBe(px(560));
    sim.resetPositions();
    for(let tick=0;tick<540;tick++)sim.step({p1:0,p2:Btn.Right});
    expect(sim.state.fighters[0].x).toBe(-WIDE_LIMITS.start);
    expect(sim.state.fighters[1].x).toBe(px(560)-WIDE_LIMITS.start);
    sim.resetRound();
    expect(sim.state.cameraX).toBe(0);
    expect(sim.state.fighters[0].x).toBe(-WIDE_LIMITS.start);
  });
  it('reaches both real walls while following the fighters with no exposed stage edges',()=>{
    for (const sign of [-1,1]) {
      const sim=duel(),cam=new DuelCamera();
      const walk=sign===1?Btn.Right:Btn.Left;
      const [a,b]=sim.state.fighters;
      let seen=0;
      for(let tick=0;tick<780;tick++){
        sim.step({p1:walk,p2:walk});
        const w=sim.state;
        const min=width/2+((a.x-w.cameraX)/SUBPIXEL-57)*S;
        const max=width/2+((b.x-w.cameraX)/SUBPIXEL+62)*S;
        const bounds={left:min,right:max,top:view.groundY-118*S,bottom:view.groundY};
        const f=cam.fit(w,view,bounds,false);
        const pan=groundCameraX(w.cameraX,f,width);
        seen=Math.max(seen,sign*pan/SUBPIXEL);
        if(f.zoom>.941 || min*f.zoom+f.offsetX<view.sideMargin-.01 ||
           max*f.zoom+f.offsetX>width-view.sideMargin+.01)throw Error('Cropped artwork on tick '+tick);
        const drawing=arenaProjection('jetty',pan,f.zoom,false);
        const expected=width/2+(a.x-w.cameraX)/SUBPIXEL*S;
        expect(ui(drawing.tileCenter+a.x/SUBPIXEL*2*f.zoom)).toBeCloseTo(expected*f.zoom+f.offsetX,6);
      }
      expect(seen).toBeGreaterThan(500);
      expect(sign>0?b.x:a.x).toBe(sign>0 ? WIDE_LIMITS.right-px(b.def.pushboxStand[2]/2)
        :WIDE_LIMITS.left+px(a.def.pushboxStand[2]/2));
      expect(Math.abs(a.x-b.x)).toBeLessThanOrEqual(WIDE_LIMITS.separation);
    }
  });
  it('fits an airborne silhouette exactly and keeps its foot baseline',()=>{
    const w=duel().state,cam=new DuelCamera();
    const top=view.groundY-280*S;
    const f=cam.fit(w,view,{left:60,right:width-60,top,bottom:view.groundY},false);
    expect(top*f.zoom+f.offsetY).toBeCloseTo(view.top,6);
    expect(view.groundY*f.zoom+f.offsetY).toBeCloseTo(view.groundY,6);
    cam.reset();expect(cam.fit(w,view,null,false).zoom).toBeGreaterThan(.85);
  });
  it.each([...ARENA_IDS])('%s covers both horizontal limits and moves the floor faster than the scenery',id=>{
    for(const zoom of [.48,.675,.83,.94,1.03]){
      const p=arenaProjection(id,px(700),zoom,false),q=arenaProjection(id,px(-700),zoom,false);
      expect(q.x).toBeLessThan(-8);
      expect(p.x+p.backWidth).toBeGreaterThan(968);
      expect(p.y).toBeLessThan(-8);
      expect(p.y+p.backHeight*p.cut).toBeCloseTo(p.seam);
      expect(q.x-p.x).toBeGreaterThan(99);
      expect(q.tileCenter-p.tileCenter).toBeCloseTo(2800*zoom);
    }
  });
});

describe('stroke and motion timing',()=>{
  it('locks the off-centre head to the collision centre for both canvas directions and reflections',()=>{
    const atlasWidth=320,head=216;
    for(const scale of [.67,1,1.94,3.6])for(const facing of [1,-1,1]){
      const pixel=facing===1?head:atlasWidth-head;
      const at=414+(pixel-atlasWidth*sheetAnchor(facing))*scale;
      expect(at).toBeCloseTo(414,6);
    }
  });
  it('ties mouth, fall and phase effects to the correct art, projectile and beat',()=>{
    expect(breathMouth('kaido/ult_blast_breath/3',{width:482,height:391})).toEqual({x:446,y:114});
    expect(breathMouth('kaido/ult_blast_breath/4',{width:487,height:406})).toEqual({x:456,y:140});
    expect(breathMouth('kaido/ult_blast_breath/4',{width:482,height:391})).toBeUndefined();
    expect(breathMouth('kaido/ult_blast_breath/5',{width:447,height:432})).toBeUndefined();
    expect(dropSchool('fujitora_giant_meteor')).toBe('gravity');
    expect(dropSchool('shiki_ult_rock_formation')).toBe('float');
    expect(dropSchool('kaido_blast_breath')).toBeNull();
    expect(strikeStyle('blackbeard','sp_dark_impact',null,1)?.element).toBe('void');
    expect(strikeStyle('blackbeard','sp_dark_impact',null,2)?.element).toBe('glass');
  });
  it('keeps each launch in a mixed volley distinct even on a birth-frame clash',()=>{
    const def=defs.bigmom!;
    const w=new FightSim({p1:def,p2:akainuDef,wideStage:true,introFrames:0}).state;
    for(const moveId of ['sp_fire_thunder','ult_final_feast']){
      const m=def.moves.find(m=>m.id===moveId)!;
      const actual=m.projectiles!.map((p,i)=>{
        const actor=w.fighters[0];
        actor.moveId=moveId;
        actor.stateFrame=p.frame;
        const end={kind:p.kind,id:i+1,x:0,y:0,moveId,frame:1,owner:0,reason:'clash'} as const;
        const v=endedProjectileVisual(end,w,def.moves)!;
        expect(v.box).toEqual(p.box);
        return surfaceFor({characterId:def.id,kind:p.kind,moveId,material:'spark',color:0,core:0},!!v.vertical);
      });
      expect(actual).toEqual(['sun','bolt','sun']);
    }
  });
  it('confirms Ice Time into Ice Saber at the standing push limit on the full roster in both directions',()=>{
    const ice=defs.aokiji!;
    for(const id of CREW_PLAYABLE)for(const mirror of [false,true]){
      const target=defs[id]!;
      const sim=new FightSim({p1:mirror?target:ice,p2:mirror?ice:target,introFrames:0,wideStage:true,iceTime:true,
        controlModes:['simple','simple'],roundTime:-1});
      const f=sim.state.fighters[mirror?1:0],other=sim.state.fighters[mirror?0:1];
      f.x=0;
      other.x=px((mirror?-1:1)*(target.pushboxStand[2]+ice.pushboxStand[2])/2);
      const act=(button:number)=>sim.step(mirror?{p1:0,p2:button}:{p1:button,p2:0});
      act(Btn.Skill5);
      for(let i=0;i<19&&!other.iceTime;i++)act(0);
      expect(other.iceTime?.caster,id+' touch mirror='+mirror).toBe(f.player);
      expect(iceSaberReady(sim,f.player),id+' follow-up hint').toBe(true);
      expect(iceSaberReady(sim,other.player)).toBe(false);
      act(Btn.Skill2);
      for(let i=0;i<34&&other.iceTime;i++)act(0);
      expect(other.hp,id+' shatter mirror='+mirror).toBe(target.maxHp-90);
      expect(other.iceTime).toBeUndefined();
      expect(iceSaberReady(sim,f.player)).toBe(false);
    }
  });
  it('hides a stale follow-up on release, at range or late in the freeze and respects rebinding',()=>{
    const sim=new FightSim({p1:defs.aokiji!,p2:luffyDef,introFrames:0,wideStage:true,iceTime:true,
      controlModes:['simple','simple'],roundTime:-1});
    const [self,other]=sim.state.fighters;
    self.x=0;other.x=px(45);
    sim.step({p1:Btn.Skill5,p2:0});
    for(let i=0;i<18&&!other.iceTime;i++)sim.step({p1:0,p2:0});
    const keys={...DEFAULT_SIMPLE_P1,Skill2:'KeyT'};
    expect(fightHint(sim,keys)).toContain('现在按 T');
    self.x=px(-128);expect(iceSaberReady(sim,0)).toBe(false);
    self.x=0;
    for(let i=0;i<70&&other.stun>9;i++)sim.step({p1:0,p2:0});
    expect(other.iceTime).toBeDefined();
    expect(fightHint(sim,keys)).toBe('冰层即将碎裂');
  });
  it('checks 189 real moves, beat boundaries, resource gates and contact alignment',()=>{
    expect(Object.keys(DUEL_STYLES).sort()).toEqual([...CREW_PLAYABLE].sort());
    let count=0;
    for(const id of CREW_PLAYABLE){
      const def=defs[id]!;
      expect(DUEL_STYLES[id]?.moves).toHaveLength(9);
      for(const [slot,key] of def.skillSlots!.entries()){
        const move=def.moves.find(m=>m.id===key)!;
        expect(gestureOf(def,move)).toBe(DUEL_STYLES[id]!.moves[slot]);
        const timing=moveTiming(move);
        expect(timing.length).toBe(move.frames.reduce((n,item)=>n+item.duration,0));
        const sim=new FightSim({p1:def,p2:akainuDef,wideStage:true,controlModes:['simple','simple'],introFrames:0,roundTime:-1});
        const [f,r]=sim.state.fighters;
        f.meter=300;
        sim.step({p1:SKILL_BUTTONS[slot]!,p2:0});
        expect(f.moveId).toBe(key);
        expect(f.meter).toBe(300-(move.meterCost??0));
        for(const beat of timing.beats){
          expect(beatAt(move,beat.start)).toBe(beat);
          f.stateFrame=beat.start;
          expect(weightShift(f,r,move,.25)).toBe(0);
        }
        count++;
      }
    }
    expect(count).toBe(189);
  });
  it('stops a walk at the wall and reverses without a second foot plant',()=>{
    const f=duel().state.fighters[0], gait=new WalkPhase();
    const walk={frames:4,fps:60,loop:true,exposures:Array.from({length:4},(_,frame)=>({frame,ticks:6}))};
    const table={walk_fwd:walk,walk_back:walk};
    f.state='walk_fwd'; gait.step(f,1,table,true);
    f.x+=px(5);gait.step(f,2,table,true);
    const phase=gait.cycle;
    expect(phase).toBeGreaterThan(0);
    for(let frame=3;frame<30;frame++)gait.step(f,frame,table,true);
    expect(gait.cycle).toBe(phase);
    f.state='walk_back';gait.step(f,30,table,true);
    expect(Math.floor(4*gait.cycle)).toBe(3-Math.floor(phase*4));
  });
  it('tracks only actual projectile positions and clears on a return or reset',()=>{
    const sim=duel(), paths=new ShotPaths();
    const p=sim.state.fighters[1];
    p.meter=300;
    sim.step({p1:0,p2:Btn.Skill2});
    for(let n=0;n<50 && !sim.state.projectiles.length;n++)sim.step({p1:0,p2:0});
    const projectile=sim.state.projectiles[0]!;
    expect(projectile).toBeDefined();
    for(let tick=0;tick<22;tick++){
      projectile.x+=px(2);
      paths.step([projectile],tick);
    }
    expect(paths.active.get(projectile.id)?.points).toHaveLength(SHOT_MEMORY);
    paths.step([{...projectile,owner:0,reflected:true}],22);
    expect(paths.active.get(projectile.id)?.points).toHaveLength(1);
    paths.step([],23);expect(paths.active.size).toBe(0);
  });
});
