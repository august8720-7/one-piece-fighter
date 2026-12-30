import type Phaser from 'phaser';
import type { ProceduralProjectilePose, ProceduralProjectileStyle } from './proceduralProjectileFx1021';
import { CREW_EDITION } from '../../characters/crewEdition';

export type CrewMaterial = 'meteor' | 'roots' | 'iron' | 'fracture' | 'light' | 'sun' | 'spark' | 'breath' | 'shock' | 'blaze' | 'rift'
  | 'void' | 'silver' | 'gold' | 'stone' | 'bullet';
type G = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
const TAU = Math.PI * 2;
const palette: Record<CrewMaterial, [number,number]> = {
  meteor: [0xec6434,0xffdf87], roots:[0x49945b,0xdff493], iron:[0x527293,0xe6fcff],
  fracture:[0x51c8de,0xf4ffff], light:[0xffbd22,0xfffbd0], sun:[0xff862c,0xffed97],
  spark:[0x9454f7,0xf4eeff], breath:[0xf35a25,0xffeb7a], shock:[0xf2a425,0xfff2a2], blaze:[0xec477b,0xfff0ba],
  rift:[0xd12540,0xffdb9b], void:[0x8d45e6,0xe3a8ff], silver:[0x65cef5,0xf0fcff],
  gold:[0xffaf23,0xfff9d3], stone:[0xcd935b,0xffdf95], bullet:[0xffac2c,0xfffada],
};

function item(characterId:string,moveId:string,kind:string, material:CrewMaterial):ProceduralProjectileStyle {
  const [color,core] = palette[material];
  return { characterId,moveId,kind,material,color,core };
}
export const CREW_SHOTS: readonly ProceduralProjectileStyle[] = CREW_EDITION ? [
  item('kizaru','sp_light_scatter','kizaru_light_scatter','light'),
  item('fujitora','sp_fixed_meteor','fujitora_meteor','meteor'),
  item('fujitora','sp_meteor_line','fujitora_meteor','meteor'),
  item('fujitora','ult_heavenfall','fujitora_giant_meteor','meteor'),
  item('ryokugyu','sp_root_pillar','ryokugyu_root_pillar','roots'),
  item('ryokugyu','sp_forest_line','ryokugyu_root_pillar','roots'),
  item('garp','sp_cannonball','garp_cannonball','iron'),
  item('whitebeard','sp_quake_wave','whitebeard_quake_wave','fracture'),
  item('whitebeard','sp_air_quake','whitebeard_air_quake','fracture'),
  item('whitebeard','ult_world_quake','whitebeard_world_quake','fracture'),
  item('bigmom','sp_heavenly_fire','bigmom_heavenly_fire','sun'),
  item('bigmom','sp_ikoku','bigmom_ikoku','blaze'),
  item('bigmom','sp_thunder','bigmom_thunder','spark'),
  item('bigmom','sp_fire_thunder','bigmom_fire_thunder','sun'),
  item('bigmom','sp_maser_sword','bigmom_maser','blaze'),
  item('bigmom','ult_final_feast','bigmom_final_feast','spark'),
  item('kaido','sp_vajra_arrow','kaido_vajra_arrow','spark'),
  item('kaido','ult_blast_breath','kaido_blast_breath','breath'),
  item('sengoku','sp_palm_wave','sengoku_palm_wave','shock'),
  item('sengoku','sp_twin_shock','sengoku_twin_shock','shock'),
  item('rocks','sp_split_wave','rocks_sp_split_wave','rift'),
  item('blackbeard','sp_dark_wave','blackbeard_dark_wave','void'),
  item('blackbeard','sp_quake_front','blackbeard_quake_front','fracture'),
  item('shiki','sp_sword_wave','shiki_sp_sword_wave','gold'),
  item('shiki','sp_falling_rock','shiki_sp_falling_rock','stone'),
  item('shiki','sp_twin_waves','shiki_sp_twin_waves','gold'),
  item('shiki','ult_rock_formation','shiki_ult_rock_formation','stone'),
  item('rayleigh','sp_silver_wave','rayleigh_sp_silver_wave','silver'),
  item('beckman','sp_level_shot','beckman_sp_level_shot','bullet'),
  item('beckman','sp_upward_shot','beckman_sp_upward_shot','bullet'),
  item('beckman','sp_low_shot','beckman_sp_low_shot','bullet'),
  item('beckman','sp_three_shots','beckman_sp_three_shots','bullet'),
  item('beckman','sp_heavy_shot','beckman_sp_heavy_shot','bullet'),
  item('beckman','ult_covering_fire','beckman_ult_covering_fire','bullet'),
] : [];
export const castByKind: Readonly<Record<string,ProceduralProjectileStyle>> = Object.fromEntries(CREW_SHOTS.map(s=>[s.kind,s]));

function curve(g:G, pts:Point[], color:number, width:number, opacity:number) {
  if (pts.length<2) return;
  g.lineStyle(Math.max(.6,width),color,opacity).beginPath().moveTo(pts[0]!.x,pts[0]!.y);
  for(const p of pts.slice(1)) g.lineTo(p.x,p.y);
  g.strokePath();
}
function flare(g:G,x:number,y:number,r:number,glow:number,core:number,a:number) {
  g.fillStyle(glow,.18*a).fillCircle(x,y,r*1.39);
  g.fillStyle(glow,.58*a).fillCircle(x,y,r*.85);
  g.fillStyle(core,.98*a).fillCircle(x,y,r*.51);
  for(let i=0;i<4;i++){
    const angle=i*Math.PI*.5+.16,u=Math.cos(angle),v=Math.sin(angle);
    const d=(i%2===0?1.85:1.48)*r;
    g.fillStyle(core,.96*a).fillTriangle(x-r*v*.17,y+r*u*.17,x+d*u,y+d*v,x+r*v*.17,y-r*u*.17);
  }
}

/** Contacts, material colours and strokes follow the live projectile bounds. */
export function drawCrewShot(g:G,s:ProceduralProjectileStyle,b:ProceduralProjectilePose,age:number,a:number):void {
  const {x,y,width:w,height:h}=b,d=b.facing<0?-1:1;
  // Vertical strikes in the multi-projectile sequence are lightning, horizontal shots are fire.
  const storm = s.kind==='bigmom_fire_thunder'||s.kind==='bigmom_final_feast';
  const vertical = storm && h>w*1.25;
  const [hot,core] = b.reflected ? [0x6eeaff,0xefffff] as const
    : storm ? (vertical ? palette.spark : palette.sun) : [s.color,s.core] as const;
  const r=Math.min(w,h)*.49,t=age*.17,unit=Math.max(1.4,r*.092);
  const pt=(px:number,py:number)=>({x:x+w*px*d,y:y+h*py});
  const stroke=(p:Point[],size=1)=>{curve(g,p,hot,unit*size*3.6,.45*a);curve(g,p,core,unit*size*.9,.97*a)};
  if(s.material==='bullet'){
    const lift=s.moveId==='sp_upward_shot'?.429:0;
    const trail=(u:number)=>pt(-u,u*lift*w/h);
    const head=pt(.32,-.32*lift*w/h);
    const tail=trail(s.moveId==='sp_heavy_shot'?1.45:2.25);
    curve(g,[tail,head],hot,h*.78,.36*a);
    curve(g,[trail(.97),head],core,h*.36,.96*a);
    g.fillStyle(hot,a).fillCircle(x,y,r*.87);
    g.fillStyle(core,a).fillCircle(head.x,head.y,r*.7);
    return;
  }
  if(s.material==='stone'){
    const rim=Array.from({length:9},(_,i)=>{
      const theta=i/9*TAU+.045*age;
      const rad=.46+.04*Math.sin(5*i+2);
      return pt(Math.cos(theta)*rad,Math.sin(theta)*rad);
    });
    for(let i=-1;i<=1;i++) {
      const tip=pt(i*.28,-.81-.12*Math.sin(t+i));
      g.fillStyle(hot,.41*a).fillTriangle(x+w*(i*.28-.07),y,x+w*(i*.28+.07),y,tip.x,tip.y);
    }
    g.fillStyle(0x362538,a).fillPoints(rim,true);
    const f=pt(-.09,-.03);
    rim.forEach((p,i)=>{
      const q=rim[(i+1)%rim.length]!;
      const lit=i>=4&&i<=7;
      g.fillStyle(lit?hot:0x805546,(lit?.91:.72)*a)
        .fillTriangle(f.x,f.y,p.x,p.y,q.x,q.y);
      if(lit)curve(g,[p,q],core,unit*1.1,.94*a);
    });
    curve(g,rim.concat(rim[0]!),0x3d263a,unit*.91,.9*a);
    curve(g,[rim[5]!,pt(.025,-.17),pt(-.1,.12),rim[1]!],0x362239,unit*.82,.94*a);
    return;
  }
  if(s.material==='void'){
    for(let i=0;i<6;i++){
      const phase=t+i*TAU/6;
      const curl=Array.from({length:14},(_,j)=>{
        const z=j/13,u=phase+z*2.31;
        return pt((.1+z*.34)*Math.cos(u)-z*z*.13,(.09+z*.37)*Math.sin(u));
      });
      curve(g,curl,hot,r*.27,.62*a);
      curve(g,curl,0x1c1030,r*.16,.98*a);
      curve(g,curl.slice(7,12),core,r*.038,.8*a);
    }
    g.fillStyle(0x110e21,.98*a).fillEllipse(x,y,w*.6,h*.55);
    g.lineStyle(unit,core,.76*a).strokeEllipse(x,y,w*.48,h*.44);
    return;
  }
  if(s.material==='silver'||s.material==='gold'){
    const edge=Array.from({length:23},(_,i)=>{
      const u=i/11-1;
      return pt(.37-.78*u*u,u*.49);
    });
    curve(g,edge,hot,unit*4,.4*a);
    curve(g,edge.slice(2,21),hot,unit*2.18,.87*a);
    curve(g,edge.slice(1,22),core,unit*.95,.99*a);
    for(let i=-1;i<=1;i++)curve(g,[pt(-.69,i*.21+.05*Math.cos(t)),pt(.1,i*.21)],core,unit*.62,.7*a);
    return;
  }
  if(s.material==='rift'){
    const wave=Array.from({length:21},(_,j)=>{
      const u=j/20;
      return pt(.37-1.18*(u-.55)**2-.21*(1-u),u-.5);
    });
    curve(g,wave,hot,unit*6,.46*a);
    curve(g,wave,0x210e21,unit*3.25,.98*a);
    curve(g,wave.slice(2,19),core,unit*.95,.92*a);
    for(let i=0;i<4;i++){
      const n=(i+1)/5;
      const u=n-.5;
      const v=pt(-.51+.08*Math.sin(t+i),u+.08);
      stroke([wave[(i+1)*4]!,pt(-.04,u-.045),pt(.055,u+.032),v],.65);
    }
    return;
  }
  if(s.material==='meteor'){
    const a0=age*.055;
    for(let i=0;i<8;i++) {
      const u=(i-3.5)/8,l=.7+.16*Math.sin(t+i*4.2);
      g.fillStyle(i%2?hot:0xea3c26,.66*a).fillTriangle(x+(u-.16)*w,y-.1*h,x+(u+.12)*w,y+.04*h,x+(u*.72-d*.12)*w,y-h*l);
    }
    g.fillStyle(0x2c202c,a).fillCircle(x,y,r*.98);
    for(let i=0;i<9;i++){
      const u=i*TAU/9+a0,v=u+TAU/9;
      const x1=x+r*Math.cos(u),y1=y+r*Math.sin(u),x2=x+r*Math.cos(v),y2=y+r*Math.sin(v);
      g.fillStyle([0x613433,0x884339,0x492a30][i%3]!,a).fillTriangle(x1,y1,x2,y2,x+r*.18,y-r*.13);
      g.lineStyle(unit,hot,.93*a).lineBetween(x1,y1,x2,y2);
      if(i%2)stroke([{x:x1,y:y1},{x:x+(x1-x)*.63,y:y+(y1-y)*.66},{x:x+(x1-x)*.34-r*.12,y:y+(y1-y)*.29}],.43);
    }
    return;
  }
  if(s.material==='roots'){
    for(let i=-1;i<=1;i++){
      const p=Array.from({length:10},(_,j)=>pt(i*.21+.09*Math.sin(t*.4+j*.63+i*2),.48-j*(i===0?.108:.09)));
      curve(g,p,0x14382d,w*.24,a);curve(g,p,hot,w*.154,.96*a);curve(g,p,core,w*.036,.88*a);
      for(const j of [2,4,6,8]){
        const c=p[j]!,v=(j%4===0?-1:1)*d;
        g.fillStyle(hot,a).fillTriangle(c.x-w*.1,c.y,c.x+w*.1,c.y,c.x+v*w*.31,c.y-h*.11);
        g.lineStyle(unit,core,.8*a).lineBetween(c.x,c.y,c.x+v*w*.29,c.y-h*.11);
      }
    }
    return;
  }
  if(s.material==='iron'){
    for(let i=-1;i<=1;i++)g.lineStyle(unit*(i?1.1:1.9),core,.6*a).lineBetween(x-d*r*.5,y+i*r*.55,x-d*r*(i?1.6:2.3),y+i*r*.52);
    g.fillStyle(0x121b28,a).fillCircle(x,y,r);
    g.lineStyle(unit*1.15,hot,a).strokeCircle(x,y,r*.94);
    g.fillStyle(0x2f4053,a).fillCircle(x-r*.13,y-r*.18,r*.72);
    g.fillStyle(core,.9*a).fillEllipse(x-r*.31,y-r*.48,r*.58,r*.27);
    return;
  }
  if(s.material==='light'){flare(g,x,y,r*(.82+.13*Math.sin(t)),hot,core,a);return}
  if(!vertical && (storm||s.material==='sun'||s.material==='breath')){
    g.fillStyle(hot,.24*a).fillEllipse(x,y,w*1.13,h*1.11);
    for(let i=-3;i<=3;i++){
      const u=i*.12,len=.8+.24*Math.sin(i+t);
      g.fillStyle(i%2?0xf55125:hot,.82*a).fillTriangle(x+d*w*.17,y+(u-.12)*h,x+d*w*.22,y+(u+.12)*h,x-d*w*len,y+(u+.1*Math.sin(t+i))*h);
      if(i%2)g.lineStyle(unit,core,.69*a).lineBetween(x,y+u*h,x-d*w*len*.65,y+(u+.06)*h);
    }
    g.fillStyle(hot,.95*a).fillEllipse(x,y,w*.88,h*.94);
    g.fillStyle(core,.95*a).fillEllipse(x+d*w*.05,y-h*.02,w*.63,h*.6);
    g.fillStyle(0xfffcdd,a).fillEllipse(x+d*w*.1,y-h*.07,w*.36,h*.39);
    return;
  }
  if(s.material==='fracture'){
    g.fillStyle(hot,.14*a).fillEllipse(x,y,w,h);
    for(let i=0;i<7;i++){
      const u=i*TAU/7+.22,dx=Math.cos(u),dy=Math.sin(u);
      const p=[pt(0,0),pt(.17*dx,.18*dy),pt(.28*dx+.08*dy,.29*dy-.035*dx),pt(.47*dx,.48*dy)];
      stroke(p,.68);stroke([p[2]!,pt(.33*dx-.18*dy,.41*dy+.1*dx)],.41);
    }
    g.fillStyle(core,a).fillCircle(x,y,r*.23);
    return;
  }
  if(vertical||s.material==='spark'){
    for(let i=-1;i<=1;i++){
      const p=Array.from({length:8},(_,j)=>pt(i*.235+((j%2?1:-1)*.12+.044*Math.cos(t+j*1.17+i))*(1-.07*j),-.45+j*.13));
      stroke(p,1.15);
    }
    flare(g,x,y,r*.59,hot,core,a);return;
  }
  for(let i=0;i<3;i++){
    const p=Array.from({length:17},(_,j)=>{const f=j/8-1;return pt(.4-i*.20-.55*f*f,.485*f*(1-.12*i))});
    stroke(p,1.62-i*.31);
  }
}

/** Energy on the real strike. No collision box is moved by the drawing. */
export function drawCrewStrike(g:G,id:string,move:string,box:{x:number;y:number;w:number;h:number},facing:number,age:number){
  const {x,y,w,h}=box;
  if (!(w>0&&h>0))return;
  const strong=move.startsWith('ult_')||/galaxy|golden|ragnaraku|thunder|three_thousand|thicket/.test(move);
  const tone:Record<string,number>={zoro:0x6afdb1,kizaru:0xffd755,fujitora:0xbf9bff,garp:0x48bbff,sengoku:0xffca46,ryokugyu:0x6fc95f,whitebeard:0x81faff,bigmom:0xff73c7,kaido:0xb999ff};
  const main=tone[id]??0xf4b86d;
  const width=Math.min(10,Math.max(2,Math.min(w,h)*.064));
  const centerX=x+w*(facing>0?.67:.33),centerY=y+.5*h;
  if (move==='ult_forest_crush') {
    // A rising fan of roots is limited to the hit frame, even on a whiff.
    const long=age>=38;
    for(let n=0;n<5;n++){
      const u=(n+.5)/5;
      const p=Array.from({length:10},(_,j)=>{
        const q=j/9, bend=.08*Math.sin(q*6+n+age*.12)*q;
        return {x:x+w*(.5+facing*(u-.5+bend)),y:y+h*(.97-q*(long?.77:.56)*(.85+.15*Math.cos(n*2)))};
      });
      curve(g,p,0x132f29,width*2.2,.93);
      curve(g,p,0x5e9a47,width*1.53,.94);
      curve(g,p,0xd2ff72,width*.34,.97);
      const v=p[9]!, side=n%2?-1:1;
      g.fillStyle(0xb2f471,.97).fillTriangle(v.x-width,v.y,v.x+width,v.y,v.x+side*width*1.3,v.y-h*.12);
    }
    g.lineStyle(width*.55,0xd7ef87,.89).strokeEllipse(x+w*.5,y+h*.91,w*.93,h*.16);
    return;
  }
  if (id==='sengoku' && (move==='ult_buddha_shock'||move==='sp_golden_palm')) {
    const u=age*.07;
    for(let n=0;n<3;n++){
      const cx=x+w*(.5+facing*(n-1)*.22),dy=h*(.58+.17*n);
      g.lineStyle(width*(1.1-n*.17),0xed7c1e,.68).strokeEllipse(cx,y+h*.51,w*.36,dy);
      g.lineStyle(width*.36,0xfff8c0,.91).strokeEllipse(cx,y+h*.51,w*.32,dy*.96);
      for(let j=0;j<9;j++){
        const angle=u+j*TAU/9;
        const dx=Math.cos(angle)*w*.16,dy0=Math.sin(angle)*dy*.48;
        g.fillStyle(0xffed99,.94).fillCircle(cx+dx,y+h*.51+dy0,width*.39);
      }
    }
    flare(g,centerX,y+h*.48,width*2.45,0xf09b31,0xfffbe5,.9);
    return;
  }
  if (move==='ult_galaxy_impact'||move==='sp_ragnaraku'||move==='sp_galaxy_blow'||move==='sp_thunder_bagua') {
    const ground=move==='ult_galaxy_impact'||move==='sp_ragnaraku';
    const ox=x+w*(.5+facing*(ground?-.13:.03)),oy=y+h*(ground?.79:.44);
    const lightning=id==='kaido'?0xa779ef:0xff6644;
    for(let j=0;j<10;j++){
      const u=TAU*j/10+age*.029;
      const p=Array.from({length:6},(_,n)=>{
        const r=n/5, v=u+.17*Math.sin(j+age*.48+n*2.64);
        const dx=Math.cos(v)*r,dy=Math.sin(v)*r;
        return {x:ox+w*.48*dx, y:oy+h*dy*(ground ? (dy < 0 ? .71 : .19) : .45)};
      });
      curve(g,p,lightning,width*1.46,.56);
      curve(g,p,0x1c112c,width*.72,.97);
      curve(g,p.slice(0,3),0xfff1f5,width*.27,.98);
    }
    if(ground)g.lineStyle(width*.7,0xffe0ae,.85).strokeEllipse(ox,oy,w*.82,h*.21);
    flare(g,ox,oy,width*2.35,lightning,0xfffdea,.97);
    return;
  }
  if(id==='blackbeard'){
    const pulling=move==='sp_dark_upper'||(move==='sp_dark_impact'&&age<27);
    const ground=move==='sp_ground_quake';
    const cx=ground?x+w*.5:centerX,cy=ground?y+h*.78:centerY;
    const power=strong?1.3:1;
    for(let n=0;n<8;n++){
      const q=TAU*n/8+age*(pulling?.08:.008);
      const branch=Array.from({length:7},(_,i)=>{
        const u=i/6;
        const angle=q+(pulling?u*2.1:.18*Math.sin(n*1.41+i*2.6));
        const dx=Math.cos(angle),dy=Math.sin(angle);
        return {x:cx+w*dx*u*(ground?.46:.34), y:cy+h*dy*u*(ground?(dy<0?.7:.2):.44)};
      });
      curve(g,branch,pulling?0x8846fe:0x65c9ff,width*2*power,.48);
      curve(g,branch,0x160d30,width*power,.94);
      curve(g,branch.slice(1,6),pulling?0xd899ff:0xd9ffff,width*.32,.99);
    }
    if(ground)g.lineStyle(width*.74,0xc5fdff,.93).strokeEllipse(cx,cy,w*.94,h*.3);
    g.fillStyle(pulling?0x251435:0xc5fdff,.84).fillCircle(cx,cy,width*(pulling?2.35:1.65));
    return;
  }
  if(id==='roger'||id==='rayleigh'||id==='shiki'||id==='gaban'||id==='beckman'){
    const axe=id==='gaban', king=id==='roger', parry=move==='sp_blade_parry';
    const [glow,edge]: [number,number] = king?[0xff3647,0xffe99e] : axe?[0xff803e,0xfff0bb]
      : id==='rayleigh'?[0x7de9ff,0xfffdff] : id==='shiki'?[0xffd139,0xfffdca] : [0x7097de,0xe9f6ff];
    const forward=/thrust|push/.test(move), up=/upward|rising|sky_scissor/.test(move);
    const low=/low|ground|mountain|overhead/.test(move);
    const surge=move==='sp_divine_departure'||strong;
    const twin=(axe&&(/braced|mountain/.test(move)||(strong&&age>=55)))||move==='sp_cross_swords';
    const hand=move==='sp_axe_barrage'?(age>=16&&age<25):move==='sp_four_axes'?
      ((age>=20&&age<29)||age>=39):move==='ult_twin_axe_finale'?((age>=25&&age<34)||(age>=44&&age<55)):false;
    const wide=width*(surge?1.18:axe?1:.72);
    for(let pass=0;pass<(twin?2:1);pass++){
      const arc=Array.from({length:25},(_,i)=>{
        const u=i/24,f=Math.sin(Math.PI*u);
        const side=parry?.65+.16*f:forward?.02+.96*u:.1+.76*u+.105*f;
        const sweep=up?.91-.83*u:low?.11+.81*u:.22+.54*u;
        const height=parry?.04+.92*u:forward?.48+.04*f:
          (hand!==!!pass?1-sweep:sweep)+(axe?.13:-.11)*f;
        return {x:x+w*(facing===1?side:1-side),y:y+h*height};
      });
      curve(g,arc,glow,wide*3.6,.35);
      curve(g,arc.slice(2,24),king?0x271020:glow,wide*1.9,.94);
      curve(g,arc.slice(4,22),edge,wide*.64,.99);
      if(parry)g.lineStyle(width*.6,edge,.86).strokeEllipse(centerX,centerY,w*.46,h*.9);
      if(surge){
        const origin=arc[15]!;
        for(let n=0;n<6;n++){
          const angle=TAU*n/6+age*.07,dx=w*.29*Math.cos(angle),dy=h*.33*Math.sin(angle);
          const vein=[origin,{x:origin.x+.45*dx-.13*dy,y:origin.y+.45*dy+.14*dx},
            {x:origin.x+.53*dx+.09*dy,y:origin.y+.54*dy-.15*dx},{x:origin.x+dx,y:origin.y+dy}];
          curve(g,vein,glow,wide*1.1,.94);
          curve(g,vein,king?0x200f23:edge,wide*.46,.99);
        }
        flare(g,origin.x,origin.y,wide*1.27,glow,edge,.93);
      }
    }
    return;
  }
  if(id==='rocks'){
    const diagonal=/crushing|ruin|sky_rend|dominating/.test(move);
    const up=move==='sp_sky_rend'||(move==='sp_sunder_combo'&&age>32);
    const rev=(move==='sp_ravaging_edges'&&age>=20)||(move==='sp_sunder_combo'&&age>=24&&age<33);
    const line=Array.from({length:23},(_,i)=>{
      const u=i/22, p=rev?1-u:u;
      const cy=diagonal?(up?1-p:p):.26+.49*p;
      const cx=diagonal?.14+.68*Math.sin(.7+u*2.32):.08+.87*u;
      return {x:x+w*(facing===1?cx:1-cx), y:y+h*(cy+.17*Math.sin(u*Math.PI))};
    });
    const blade=Math.max(2,width*(strong?1.2:.85));
    curve(g,line,0xff263e,blade*3.5,.33);
    curve(g,line.slice(1,22),0x2c0918,blade*2.0,.93);
    curve(g,line.slice(2,21),0xff4455,blade*.85,.99);
    curve(g,line.slice(5,18),0xffefc8,blade*.3,.95);
    if(strong||/sunder|dominating/.test(move)){
      const p=line[11]!;
      for(let j=0;j<6;j++){
        const t=j*TAU/6+.08*age;
        const dx=Math.cos(t)*w*.38,dy=Math.sin(t)*h*.4;
        const bolt=[p,{x:p.x+.37*dx-.17*dy,y:p.y+.29*dy+.09*dx},
          {x:p.x+.49*dx+.08*dy,y:p.y+.54*dy-.09*dx},{x:p.x+dx,y:p.y+dy}];
        curve(g,bolt,0xff243e,blade,.84);
        curve(g,bolt,0x170c1a,blade*.38,1);
      }
      flare(g,p.x,p.y,blade*1.7,0xfb2634,0xffecba,.94);
    }
    return;
  }
  const low=/ground|crush|sweep|tremor|impact/.test(move);
  if(low){
    for(let i=0;i<2;i++)g.lineStyle(width/(1+i),i?0xffffff:main,i?.83:.55).strokeEllipse(x+w/2,y+h*.88,w*(1-i*.15),h*(.23+i*.07));
  }
  for(let i=0;i<(strong?3:2);i++){
    const offset=.1*Math.sin(age*.24+i*.8);
    const p=Array.from({length:14},(_,j)=>{
      const t=j/13,dy=(t-.5)*(.82-.14*i);
      const side=.43-.12*i-1.3*dy*dy;
      return { x:x+w*(.5+facing*side), y:y+h*(.49+dy+offset) };
    });
    curve(g,p,main,width*(2.25-i*.3),.32);
    curve(g,p,i===0?0xfffbea:main,width*(.64-i*.08),.9);
  }
  if(strong){
    flare(g,centerX,centerY,Math.min(22,.125*Math.min(w,h)),main,0xfffee1,.85);
    for(let j=0;j<6;j++){
      const angle=j*TAU/6+age*.09;
      const a=Math.cos(angle)*w,b=Math.sin(angle)*h;
      curve(g,[{x:centerX+a*.05,y:centerY+b*.05},{x:centerX+a*.18-b*.07,y:centerY+b*.17+a*.04},{x:centerX+a*.34,y:centerY+b*.34}],main,width*.65,.8);
    }
  }
}
