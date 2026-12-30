import type { FighterState, MoveData, WorldState } from '@core/index';
import { moveTiming } from '../duelMotion';
import { unit } from './inkStrokes';

/** A stage treatment follows the equipped attack. It cannot grant a hit,
 * freeze the input clock, or replace the stage or fighter asset. */
function theme(move:string,sky:number,horizon:number,accent:number,light:number) {
  return {move,sky,horizon,accent,light};
}

export const STAGE_THEMES = {
  luffy:theme('ult_red_hawk',0x200c27,0xad2223,0xff4715,0xffe98b),
  zoro:theme('ult_asura_finale',0x150b32,0x254378,0x32edac,0xddffdf),
  sanji:theme('ult_ifrit_finale',0x060e35,0x063593,0x1398ff,0xb2fcff),
  shanks:theme('ult_red_hair_finale',0x120722,0x8e0b31,0xff153e,0xffdf94),
  whitebeard:theme('ult_world_quake',0x091b3e,0x126598,0x3ccfea,0xdffeff),
  bigmom:theme('ult_final_feast',0x260d38,0x94296a,0xea48e8,0xffdb71),
  kaido:theme('ult_blast_breath',0x190934,0x78314b,0xff4810,0xffdf5a),
  akainu:theme('ult_meigou_end',0x1f0b1e,0xa21d14,0xff3d09,0xffd360),
  aokiji:theme('ult_ice_age',0x061343,0x0e60aa,0x25caff,0xc1fbff),
  kizaru:theme('ult_radiant_finale',0x251849,0x883d24,0xffba1c,0xfff6b6),
  fujitora:theme('ult_heavenfall',0x0e0930,0x482666,0xb274ff,0xffc76d),
  ryokugyu:theme('ult_forest_crush',0x031d29,0x1c6454,0x73ee46,0xf0fa8a),
  garp:theme('ult_galaxy_impact',0x090d36,0x2b3287,0x359bff,0xffb795),
  sengoku:theme('ult_buddha_shock',0x3a1028,0xc45c17,0xffac20,0xfffbb8),
  rocks:theme('ult_ruin_edge',0x110a25,0x6d122e,0xed1038,0xffd29d),
  blackbeard:theme('ult_dark_quake',0x080619,0x221153,0x9454ff,0xccedff),
  roger:theme('ult_king_edge',0x27091c,0xbc3818,0xff4823,0xffe79a),
  shiki:theme('ult_rock_formation',0x182041,0xb75824,0xffac21,0xffeca0),
  rayleigh:theme('ult_dark_king_edge',0x081636,0x1d507c,0x84daff,0xf0ffff),
  gaban:theme('ult_twin_axe_finale',0x211121,0x8b3926,0xef6126,0xffdf7a),
  beckman:theme('ult_covering_fire',0x0e1935,0x743f38,0xff9344,0xffecc7),
  gear5:theme('g5_awakening',0x151440,0x596bc2,0xb995ff,0xf3fdff),
} as const;
export type BackdropId=keyof typeof STAGE_THEMES;
export type StageTheme=(typeof STAGE_THEMES)[BackdropId];

export function stageFor(f:Pick<FighterState,'moveId'|'def'>):BackdropId|undefined {
  const id=(f.def.id==='luffy'&&f.moveId==='g5_awakening'?'gear5':f.def.id) as BackdropId;
  return f.moveId && STAGE_THEMES[id]?.move===f.moveId?id:undefined;
}

export interface SceneBeat {
  id:BackdropId;
  player:0|1;
  facing:1|-1;
  instance:number;
  start:number;
  first:number;
  /** Frame at which the first strike was actually released, independent of hitstop. */
  release:number|null;
  weight:number;
  commitment:number;
  lastBeat:number;
  beat:number;
  end:number|null;
}

function initiate(f:FighterState,move:MoveData,id:BackdropId,tick:number):SceneBeat{
  const first=id==='gear5'?24:moveTiming(move).first;
  return {id,player:f.player,facing:f.facing,instance:f.moveInstance,start:tick-f.stateFrame,first,
    weight:0,commitment:0,release:null,lastBeat:-1,beat:-1,end:null};
}
function readCast(f:FighterState,id:BackdropId) {
  return id==='gear5'?f.def.gear5?.awakening:f.def.moves.find(m=>m.id===f.moveId);
}

/** Two possible sources, one continuous background. During simultaneous
 * ultimates a new charge cannot steal the stage every other tick. */
export class StageClock {
  private live:[SceneBeat|null,SceneBeat|null]=[null,null];
  private started:[number,number]=[-1,-1];
  private lead:0|1|null=null;
  private round=-1;
  private frame=-1;

  clear(){
    this.live=[null,null];
    this.started=[-1,-1];
    this.lead=null;
    this.frame=-1;
  }
  get current():SceneBeat|null {return this.lead===null?null:this.live[this.lead];}

  step(world:WorldState,quiet:boolean) {
    if(quiet||world.frame<this.frame||this.round!==world.round||world.phase==='intro'||world.phase==='match_end')this.clear();
    if(quiet||world.frame===this.frame)return;
    this.frame=world.frame;
    this.round=world.round;
    for(const f of world.fighters){
      const acting=world.phase==='fight'&&(f.state==='attack'||f.state==='throw');
      const id=acting?stageFor(f):undefined;
      let cue=this.live[f.player];
      const move=id?readCast(f,id):undefined;
      if(move&&id&&this.started[f.player]!==f.moveInstance){
        cue=initiate(f,move,id,world.frame);
        this.started[f.player]=f.moveInstance;
        this.live[f.player]=cue;
      }
      if(!cue)continue;
      const elapsed=world.frame-cue.start;
      const active=cue.id===id&&!!move&&cue.instance===f.moveInstance;
      if(active&&move){
        const timing=moveTiming(move);
        cue.commitment=f.state==='throw'?1:Math.max(cue.commitment,unit((f.stateFrame+1)/cue.first));
        if(cue.release===null&&(f.state==='throw'||f.stateFrame>=cue.first))cue.release=world.frame;
        const release=move.throwData?.releaseFrame;
        const beat=f.state==='throw'&&release!==undefined ? (f.stateFrame>=release?1:0) :
          id==='gear5'?(f.stateFrame>=24?0:-1):timing.beats.filter(v=>v.start<=f.stateFrame).length-1;
        if(beat>cue.beat){cue.beat=beat;cue.lastBeat=world.frame;}
        const recovery=f.state==='throw'&&release!==undefined ? f.stateFrame>release+10 :
          f.state==='attack'&&f.stateFrame>timing.last+12&&id!=='gear5';
        const detached=world.projectiles.some(p=>p.owner===f.player&&p.moveId===move.id);
        if(recovery&&!detached&&cue.end===null)cue.end=world.frame;
      }else if(cue.end===null) {
        const detached=world.phase==='fight'&&world.projectiles.some(p=>p.moveId===STAGE_THEMES[cue.id].move&&p.owner===cue.player);
        if(!detached||elapsed>150)cue.end=world.frame;
      }
      const fade=cue.end===null?1:unit(1-(world.frame-cue.end)/(cue.release===null?8:26));
      const envelope=unit(((cue.end??world.frame)-cue.start+1)/10)*(.51+.49*cue.commitment);
      cue.weight=fade*fade*(3-2*fade)*envelope;
      if(fade<=0)this.live[f.player]=null;
    }
    const left=this.live[0],right=this.live[1],current=this.current;
    if(!current||current.weight<.12||current.end!==null){
      const best=(left?.weight??0)>=(right?.weight??0)?left:right;
      this.lead=best?.player??null;
    }
  }
}
