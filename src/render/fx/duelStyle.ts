import type { FighterDef, MoveData } from '@core/index';

export type Gesture = 'thrust'|'rush'|'hook'|'rise'|'dive'|'sweep'|'cut'|'cross'|'spin'|'flurry'|'quake'|'slam'
  |'guard'|'slip'|'aura'|'grip'|'shot'|'wave'|'beam'|'shower'|'pillar'|'fall'|'spiral'|'draw';
export type Element = 'steam'|'steel'|'fire'|'haki'|'glass'|'storm'|'thunder'|'lava'|'ice'|'light'
  |'gravity'|'leaf'|'iron'|'sun'|'rift'|'void'|'royal'|'gold'|'silver'|'copper'|'powder';

export interface Style {
  element:Element;
  edge:number;
  color:number;
  core:number;
  moves:readonly Gesture[];
}

const style=(element:Element, edge:number, color:number, core:number, ...moves:Gesture[]):Style =>
  ({element,edge,color,core,moves});

// The nine gestures follow each character's real shortcut order. Keys can move;
// a vertical attack remains a vertical attack after rebinding.
export const DUEL_STYLES:Readonly<Record<string,Style>> = {
  luffy:style('steam',0x581c26,0xff8541,0xfff4c5, 'flurry','thrust','spiral','rush','guard','aura','flurry','slam','rush'),
  zoro:style('steel',0x082e40,0x33eba0,0xeaffd7, 'wave','cross','spin','cut','sweep','draw','spin','wave','cross'),
  sanji:style('fire',0x702030,0xff7c1e,0xffef93, 'hook','flurry','rise','rush','sweep','slip','flurry','spin','dive'),
  shanks:style('haki',0x250b29,0xff2346,0xffdf99, 'wave','cut','rise','thrust','sweep','slip','draw','flurry','cross'),
  whitebeard:style('glass',0x0b3552,0x61d7ff,0xf5ffff, 'wave','dive','rise','thrust','sweep','quake','wave','flurry','quake'),
  bigmom:style('storm',0x431038,0xff54b6,0xffefa2, 'shot','wave','pillar','cut','sweep','quake','shower','beam','shower'),
  kaido:style('thunder',0x20124d,0xa662ff,0xffe7fa, 'rush','shot','rise','sweep','thrust','slam','rush','dive','beam'),
  akainu:style('lava',0x521123,0xff491a,0xffe460, 'thrust','shot','grip','fall','quake','slip','flurry','shower','grip'),
  aokiji:style('ice',0x0d3577,0x52d2ff,0xedffff, 'shot','cut','rise','pillar','guard','slip','wave','pillar','quake'),
  kizaru:style('light',0x994613,0xffcc1c,0xffffdf, 'beam','hook','rise','cross','shower','slip','shower','dive','beam'),
  fujitora:style('gravity',0x231752,0xb867ef,0xf8d9ff, 'cut','wave','rise','fall','guard','sweep','quake','shower','fall'),
  ryokugyu:style('leaf',0x123a38,0x64cb60,0xf4ff9c, 'thrust','sweep','rise','pillar','grip','hook','rush','pillar','slam'),
  garp:style('iron',0x163453,0x3eaeff,0xe3f9ff, 'rush','flurry','rise','slam','grip','thrust','quake','shot','slam'),
  sengoku:style('sun',0x79401e,0xffb516,0xffffbc, 'wave','thrust','rise','slam','guard','rush','wave','hook','quake'),
  rocks:style('rift',0x270e24,0xff223c,0xffde91, 'cross','dive','rise','wave','grip','rush','flurry','slam','dive'),
  blackbeard:style('void',0x120e28,0x9850fe,0xe4cfff, 'spiral','quake','rise','slam','grip','rush','wave','flurry','quake'),
  roger:style('royal',0x380b1a,0xff4c2f,0xffef9b, 'thrust','dive','rise','sweep','cross','rush','draw','flurry','cut'),
  shiki:style('gold',0x64310d,0xffaf1c,0xffffba, 'wave','cross','rise','fall','sweep','slip','wave','flurry','fall'),
  rayleigh:style('silver',0x123557,0x63d4ff,0xf4ffff, 'thrust','cross','rise','draw','guard','slip','flurry','wave','cut'),
  gaban:style('copper',0x562328,0xff7a34,0xffedb0, 'rush','cross','rise','slam','grip','cut','flurry','dive','cross'),
  beckman:style('powder',0x332541,0xeaa449,0xfff8be, 'shot','thrust','shot','shot','flurry','slip','shower','beam','shower'),
};

const blueFlame:Style={...DUEL_STYLES.sanji!,edge:0x223582,color:0x23caff,core:0xf2ffff};
const moon:Style={...DUEL_STYLES.luffy!,edge:0x6c59b2,color:0xb7eeff,core:0xfffffc};
const fissure:Style={...DUEL_STYLES.whitebeard!,edge:0x2c2146,color:0x8bf5ff};
const sunfire:Style={...DUEL_STYLES.bigmom!,element:'fire',edge:0x8e1530,color:0xff681e,core:0xfffa96};

export function strikeStyle(id:string, action:string, form?:string|null,hit=0):Style | undefined {
  if (id==='sanji' && action==='ult_ifrit_finale') return blueFlame;
  if (id==='luffy' && form==='gear5') return moon;
  if (id==='blackbeard' && (action==='sp_quake_fist'||action==='sp_quake_front'||action==='sp_ground_quake'||
    action==='sp_dark_impact'&&hit===2||action==='ult_dark_quake'&&hit>0))return fissure;
  if (id==='bigmom' && action==='sp_heavenly_fire') return sunfire;
  if (id==='kaido' && action==='ult_blast_breath') return sunfire;
  return DUEL_STYLES[id];
}
export function gestureOf(def:FighterDef,move:MoveData):Gesture {
  const slot=def.skillSlots?.indexOf(move.id)??-1;
  const mark=DUEL_STYLES[def.id]?.moves[slot];
  if (mark) return mark;
  if (move.throwData) return 'grip';
  if (move.reflect) return 'guard';
  if (move.dodge) return 'slip';
  if (move.projectiles?.length) return 'shot';
  if (move.input.stance==='crouch') return 'sweep';
  if (move.input.stance==='air') return 'dive';
  if (move.id.startsWith('g5_')) return move.type==='ultimate'?'slam':'spiral';
  return /_(b|d)$/.test(move.id)?'hook':'thrust';
}
export const intensity = (m:MoveData) => m.type==='ultimate'?1.32:m.type==='super'?1.08:m.type==='special'?.82:m.type==='blowback'?.68:.45;

/** Preserve the bespoke root fans, pressure rings and falling thunder. */
export const retainedMaterial:ReadonlySet<string> = new Set([
  'ult_forest_crush','ult_buddha_shock','sp_golden_palm','ult_galaxy_impact','sp_ragnaraku','sp_galaxy_blow','sp_thunder_bagua',
]);
