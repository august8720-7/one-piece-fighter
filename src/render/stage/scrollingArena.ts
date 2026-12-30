import type Phaser from 'phaser';
import { SUBPIXEL } from '@core/index';
import { UI_SCALE, ui } from '../screen';
import type { ArenaId } from './arenaJourney';
import { ArenaDepth } from './arenaDepth';

type Kick = { x:number; y:number } | null;
// Seam immediately below the fixed scenery. Only the empty walking surface repeats.
// All dimensions here are in the original 960×540 layout, regardless of pixel density.
const planes: Record<ArenaId, { cut:number; seam:number; width:number; drift:number }> = {
  jetty:      { cut:617/941, seam:355, width:1128, drift:.38 },
  belfry:     { cut:652/941, seam:372, width:1200, drift:.21 },
  maple:      { cut:598/941, seam:348, width:1248, drift:.26 },
  aurora:     { cut:652/941, seam:372, width:1180, drift:.23 },
  forge:      { cut:584/941, seam:341, width:1230, drift:.30 },
  tempest:    { cut:615/941, seam:355, width:1176, drift:.23 },
  marineford: { cut:591/1024, seam:334, width:1300, drift:.25 },
};
export const FIELD_WIDTH = 960;
const FOOT = 460;

export function arenaProjection(id: ArenaId, cameraX: number, zoom: number, reduced: boolean) {
  const p = planes[id];
  const cam = cameraX / SUBPIXEL;
  const seam = FOOT - (FOOT - p.seam) * zoom;
  // Keep enough image above the seam for full coverage, even on a very high launch.
  const backWidth = Math.max(1170, (seam + 24) / p.cut * 16 / 9) + (reduced ? 0 : 85 * Math.max(0,zoom-.68));
  const travel = (backWidth - FIELD_WIDTH) / 2 - 17;
  const pan = travel * Math.tanh(-cam * p.drift * (reduced ? .62 : 1) / travel);
  const backHeight = backWidth * 9 / 16;
  const x = (FIELD_WIDTH - backWidth) / 2 + pan;
  const y = seam - backHeight * p.cut;
  const tileWidth = p.width * zoom;
  const tileCenter = FIELD_WIDTH / 2 - cam * 2 * zoom;
  return { x, y, backWidth, backHeight, seam, tileWidth, tileCenter, cut:p.cut };
}

/**
 * The painting, atmospheric lights, and the walking surface share one horizon.
 * Feet and floor use exactly the same camera displacement and horizontal zoom.
 */
export class ScrollingArena {
  private readonly tiles: Phaser.GameObjects.Image[] = [];
  private readonly cut: number;
  private readonly ratio: number;
  private readonly rim: Phaser.GameObjects.Graphics;
  private readonly depth: ArenaDepth;
  private lastX=NaN;
  private lastZoom=0;
  private lastReduced=false;
  private lastLayout={scale:1,x:0,y:0};

  constructor(scene: Phaser.Scene, private readonly id: ArenaId, private readonly picture: Phaser.GameObjects.Image) {
    const { width, height } = picture.frame;
    this.cut = Math.round(height * planes[id].cut);
    this.ratio = this.cut / height;
    picture.setOrigin(0);
    this.depth=new ArenaDepth(scene,id);
    for (let index = 0; index < 5; index++) {
      this.tiles.push(scene.add.image(0, 0, picture.texture.key).setOrigin(0)
        .setDepth(-19).setCrop(0,this.cut,width,height-this.cut));
    }
    this.rim = scene.add.graphics().setScale(UI_SCALE).setDepth(-18);
    drawFloorDetails(this.rim,id,0,planes[id].seam,1);
  }

  draw(cameraX: number, zoom: number, reduced: boolean, kick: Kick, frame:number) {
    const p = arenaProjection(this.id, cameraX, zoom, reduced);
    const dx = kick?.x ?? 0, dy = kick?.y ?? 0;
    this.depth.draw(cameraX/SUBPIXEL,zoom,p.seam,dx,dy,frame,reduced);
    if(!kick && Math.abs(this.lastX-cameraX)<.25 && Math.abs(this.lastZoom-zoom)<.00001 &&
        this.lastReduced===reduced) return this.lastLayout;
    this.lastX=kick ? NaN : cameraX;
    this.lastZoom=zoom;
    this.lastReduced=reduced;
    this.picture.setPosition(ui(p.x+dx),ui(p.y+dy)).setDisplaySize(ui(p.backWidth),ui(p.backHeight));
    const nearest = Math.round((FIELD_WIDTH/2 - p.tileCenter) / p.tileWidth);
    const floorHeight = Math.max(560 - p.seam, (540 - planes[this.id].seam)*zoom);
    const fullHeight = floorHeight / (1 - this.ratio);
    const top = p.seam - this.ratio*fullHeight + dy;
    this.tiles.forEach((tile, index) => {
      const n = nearest+index-2;
      const left = p.tileCenter+(n-.5)*p.tileWidth + dx;
      const visible = left < 962 && left+p.tileWidth > -2;
      tile.setVisible(visible);
      if (visible) tile.setPosition(ui(left)-.6,ui(top)).setFlipX(n%2!==0)
        .setDisplaySize(ui(p.tileWidth)+1.2,ui(fullHeight));
    });
    this.rim.setPosition(ui(p.tileCenter+dx),ui(FOOT*(1-zoom)+dy)).setScale(UI_SCALE*zoom);
    // Light coordinates were measured in the original overscanned painting.
    const scale = p.backWidth / 992;
    this.lastLayout={scale, x:ui(p.x + 16*scale + dx), y:ui(p.y + 9*scale + dy)};
    return this.lastLayout;
  }
}

type G = Phaser.GameObjects.Graphics;
function drawFloorDetails(g:G, id:ArenaId, mid:number, seam:number, zoom:number) {
  const warm = id==='jetty' || id==='maple' || id==='forge';
  const light = warm ? 0xffdc90 : 0xd2f5ff;
  const dark = warm ? 0x421f19 : 0x18243b;
  g.fillStyle(0x122234,.22).fillRect(-2800,seam-.7,5600,1.8);
  g.fillStyle(light,.30).fillRect(-2800,seam-1.5,5600,.8);
  // Finite landmarks move in world space. Keep silhouettes away from the action.
  for (let n=-7; n<=7; n++) {
    const x=mid+n*208*zoom;
    const z=zoom;
    const random=(seed:number)=>.5+.5*Math.sin(n*52.59 + seed*117.42);
    const y=FOOT - z*(8+24*random(2));
    if(id==='jetty'||id==='forge'){
      const iron=id==='forge';
      const spread=iron?18:10;
      for(const sign of [-1,1]) {
        const cx=x+spread*sign*z;
        g.fillStyle(dark,.55).fillEllipse(cx,y+z,6.5*z,3.4*z);
        g.fillStyle(iron?0xa09991:0xc29255,.85).fillEllipse(cx,y,5*z,2.6*z);
        g.fillStyle(light,.8).fillEllipse(cx-z,y-.4*z,2.5*z,z);
      }
      if(iron){
        g.lineStyle(1,dark,.55).lineBetween(x-75*z,y+7*z,x+75*z,y+7*z);
        g.lineStyle(.65,light,.5).lineBetween(x-72*z,y+8*z,x+72*z,y+8*z);
      }
    } else if(id==='maple') {
      for(let j=0;j<5;j++){
        const px=x+62*z*(random(j)-.5), py=y-18*z*random(j+5);
        const size=z*(2.8+random(j+2)*3);
        g.fillStyle(dark,.24).fillEllipse(px+z,py+2*z,2*size,size*.55);
        g.fillStyle(j%2?0xba4023:0xd76526,.84).fillTriangle(px-size,py,px+size,py-z,px+z,py+size*.46);
        g.fillStyle(0xff9e3a,.85).fillTriangle(px-size*.6,py-size*.5,px+size*.5,py,px,py+z);
      }
    } else {
      const icy=id==='aurora'||id==='tempest';
      for(let i=0;i<4;i++){
        const cx=x+z*(random(i)-.5)*99, cy=y+z*(i-2)*4;
        const r=z*(4+random(i+4)*24);
        g.fillStyle(i===1?dark:light,icy?.24:.13).fillTriangle(cx-r,cy,cx+r,cy-z,cx,cy+(icy?.9:1.4)*z);
      }
    }
    if(Math.abs(n)===7) {
      // The last inset ahead of a wall becomes visible as the camera stops.
      const a=x+(n<0?-1:1)*28*z;
      g.lineStyle(3*z,dark,.34).lineBetween(a,seam+5,a,FOOT+14*z);
      g.lineStyle(1.1*z,light,.60).lineBetween(a+2*z,seam+5,a+2*z,FOOT+14*z);
      for(let i=0;i<4;i++)g.fillStyle(light,.57).fillEllipse(a,seam+(14+20*i)*z,4*z,2*z);
    }
  }
}
