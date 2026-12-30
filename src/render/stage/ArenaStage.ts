import type Phaser from 'phaser';
import { reducedMotion } from '../motionPrefs';
import { SCREEN_H, SCREEN_W, UI_SCALE, font, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { arenaKey, arenaReady } from './arenaArt';
import { sampleAccents, type Accent } from './arenaAtmosphere';
import { arenaChoice, matchArena, playableArena, type ArenaRequest } from './arenaChoice';
import type { ArenaId } from './arenaJourney';
import { ARENA_NAMES } from './arenaNames';
import { ARENA_TUNING, mirrorAccent, shadeBands, titleAlpha, type ArenaTuning, type PaintedArena, type TitleWorld } from './arenaTuning';
import { Marineford } from './Marineford';
import { ScrollingArena } from './scrollingArena';
import { KO_SHAKE_CAP } from '../fx/impactFeel';
import { lightFor } from './arenaLight';
import { paintDriftingLeaves, paintRain, paintWater } from './surfaceMotion';

export type { ArenaId } from './arenaJourney';

type Kick = { x: number; y: number } | null;
export interface FightStage {
  /** The stage actually on screen: the legacy one whenever the wanted picture is unavailable. */
  readonly arena: ArenaId;
  draw(cameraX: number, frame: number, kick?: Kick, zoom?: number): void;
  /** Opening name plate. While it shows, captions step down out of its band. */
  announce(world: TitleWorld, busy: boolean, captions?: { setY(y: number): void }): void;
}

/** Registry key: which arena was wanted and which one is on screen, for diagnostics. */
export const ARENA_STAGE = 'arenaStage';
const DESIGN_W = 960;
// Fixed overscan prevents impact impulses from repeatedly resizing the horizon.
const MARGIN_Y = Math.ceil(KO_SHAKE_CAP / 9) * 9;
const MARGIN_X = MARGIN_Y * 16 / 9;
// Name plate band: x 330..630, y 76..96, directly under the top bar.
const PLATE_X = 480;
const PLATE_Y = 86;
const PLATE_MAX_HALF = 150;
// Below the 100..130 objective band and above the round banner.
const CAPTION_Y = 152;

/** A finite distant landscape and a separately tracked walkable floor. */
export class ArenaStage {
  private readonly picture: Phaser.GameObjects.Image;
  private readonly scroll?: ScrollingArena;
  private moved = false;
  private readonly accents: Phaser.GameObjects.Graphics;
  private readonly light: ReturnType<typeof lightFor>;
  private readonly tuning: ArenaTuning;
  private drawnFrame = Number.NaN;
  private drawnReduced: boolean | null = null;

  constructor(scene: Phaser.Scene, private readonly arena: PaintedArena, wide = false) {
    this.tuning = ARENA_TUNING[arena];
    this.light = lightFor(scene, arena);
    // Dark first: nothing bright can ever show through.
    scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x07080c).setOrigin(0).setDepth(-21);
    this.picture = scene.add.image(-ui(MARGIN_X), -ui(MARGIN_Y), arenaKey(arena)).setOrigin(0)
      .setDisplaySize(SCREEN_W + 2 * ui(MARGIN_X), SCREEN_H + 2 * ui(MARGIN_Y)).setDepth(-20);
    if (wide) this.scroll = new ScrollingArena(scene, arena, this.picture);
    const shade = scene.add.graphics().setDepth(-12).setScale(UI_SCALE);
    // Continue the sky wash under the HUD so clean captures have no seam at y=72.
    shade.fillStyle(this.tuning.top.color, this.tuning.top.alpha).fillRect(0, 0, DESIGN_W, 72);
    for (const band of shadeBands(this.tuning)) {
      shade.fillStyle(band.color, band.alpha).fillRect(0, band.y, DESIGN_W, band.height);
    }
    this.accents = scene.add.graphics().setDepth(-10).setScale(UI_SCALE);
  }

  draw(cameraX: number, frame: number, kick?: Kick, zoom = 1): void {
    const reduced = reducedMotion();
    const layout = this.scroll?.draw(cameraX, zoom, reduced, kick ?? null,frame);
    if (layout) {
      this.accents.setScale(UI_SCALE * layout.scale).setPosition(layout.x,layout.y);
      this.light(Math.floor(frame),reduced,layout.x,layout.y,layout.scale);
    } else if (this.moved || (kick && !reduced)) {
      const x = !reduced && kick ? kick.x * UI_SCALE : 0;
      const y = !reduced && kick ? kick.y * UI_SCALE : 0;
      this.picture.setPosition(x - ui(MARGIN_X), y - ui(MARGIN_Y));
      this.accents.setPosition(x, y);
      this.moved = x !== 0 || y !== 0;
    }
    const logic = Math.floor(frame);
    if (reduced === this.drawnReduced && (reduced || logic === this.drawnFrame)) return;
    this.drawnFrame = logic;
    this.drawnReduced = reduced;
    if (!layout) this.light(logic, reduced, this.accents.x, this.accents.y);
    const g = this.accents;
    g.clear();
    if (reduced) return;
    if (this.arena === 'jetty') paintWater(g, logic);
    if (this.arena === 'tempest') paintRain(g, logic);
    if (this.arena === 'maple') paintDriftingLeaves(g, logic);
    for (const sampled of sampleAccents(this.arena, logic, reduced)) {
      paint(g, this.tuning.mirror ? mirrorAccent(sampled) : sampled);
    }
  }
}

function paint(g: Phaser.GameObjects.Graphics, a: Accent): void {
  switch (a.kind) {
    case 'dash':
      // Fine wind and rain streaks taper to a point instead of ending in a blunt bar.
      g.fillStyle(a.color, a.alpha).fillTriangle(a.x, a.y, a.x + a.dx, a.y + a.dy,
        a.x + a.dx * 0.56 + (Math.abs(a.dy) > Math.abs(a.dx) ? a.size : 0),
        a.y + a.dy * 0.56 + (Math.abs(a.dy) > Math.abs(a.dx) ? 0 : a.size));
      return;
    case 'dot':
      g.fillStyle(a.color, a.alpha).fillCircle(a.x, a.y, a.size / 2);
      return;
    case 'glint': {
      // A four-point star in one path, so its centre never doubles the alpha.
      const r = a.size / 2;
      const k = r * 0.28;
      g.fillStyle(a.color, a.alpha).beginPath()
        .moveTo(a.x, a.y - r).lineTo(a.x + k, a.y - k).lineTo(a.x + r, a.y).lineTo(a.x + k, a.y + k)
        .lineTo(a.x, a.y + r).lineTo(a.x - k, a.y + k).lineTo(a.x - r, a.y).lineTo(a.x - k, a.y - k)
        .closePath().fillPath();
      return;
    }
    case 'leaf': {
      // Three small lobes, a backlit edge and a short stem follow the leaf's current angle.
      const half = a.size / 2;
      const wide = a.size * 0.31;
      const cx = a.x - a.dx * half * 0.2;
      const cy = a.y - a.dy * half * 0.2;
      g.fillStyle(a.color, a.alpha).beginPath()
        .moveTo(a.x + a.dx * half, a.y + a.dy * half)
        .lineTo(a.x - a.dy * wide * 0.4, a.y + a.dx * wide * 0.4)
        .lineTo(cx - a.dy * wide, cy + a.dx * wide)
        .lineTo(a.x - a.dx * half * 0.6, a.y - a.dy * half * 0.6)
        .lineTo(cx + a.dy * wide, cy - a.dx * wide)
        .lineTo(a.x + a.dy * wide * 0.4, a.y - a.dx * wide * 0.4)
        .closePath().fillPath();
      g.lineStyle(0.7, 0xffb36a, a.alpha * 0.8).lineBetween(a.x - a.dx * half, a.y - a.dy * half, a.x, a.y);
      return;
    }
  }
}

/** Tells the player where the fight is, in the opening only. */
class ArenaTitle {
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private alpha = -1;

  constructor(scene: Phaser.Scene, arena: ArenaId, private readonly training: boolean) {
    this.label = scene.add.text(ui(PLATE_X), ui(PLATE_Y), ARENA_NAMES[arena], {
      fontFamily: UI.font, fontSize: font(13), color: UI.text, fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(57).setVisible(false);
    const half = Math.min(ui(PLATE_MAX_HALF), this.label.width / 2 + ui(34));
    const rule = ui(PLATE_Y) - ui(0.5);
    this.plate = scene.add.graphics().setDepth(56).setVisible(false);
    this.plate.fillStyle(0x081522, 0.8).fillRoundedRect(ui(PLATE_X) - half, ui(PLATE_Y - 9), half * 2, ui(18), ui(9));
    this.plate.fillStyle(0xffcd55, 0.85)
      .fillRect(ui(PLATE_X) - half + ui(6), rule, ui(14), ui(1))
      .fillRect(ui(PLATE_X) + half - ui(20), rule, ui(14), ui(1));
  }

  draw(world: TitleWorld, busy: boolean): boolean {
    const alpha = busy ? 0 : titleAlpha(world, this.training);
    if (alpha !== this.alpha) {
      this.alpha = alpha;
      this.plate.setAlpha(alpha).setVisible(alpha > 0);
      this.label.setAlpha(alpha).setVisible(alpha > 0);
    }
    return alpha > 0;
  }
}

/** Picks the stage for this match. A picture that is not ready yields to the legacy stage. */
export function openArena(scene: Phaser.Scene, groundY: number, request: ArenaRequest, wide = false): FightStage {
  const anime = request.art === 'anime';
  const wanted = matchArena(request, arenaChoice().get());
  const arena = playableArena(wanted, arenaReady(scene, wanted));
  const stage = arena === 'marineford'
    ? new Marineford(scene, groundY, anime ? 'anime' : 'classic', wide)
    : new ArenaStage(scene, arena, wide);
  const title = anime && request.scope !== 'sample' ? new ArenaTitle(scene, arena, request.mode === 'training') : null;
  scene.registry.set(ARENA_STAGE, { wanted, arena });
  return {
    arena,
    draw: (cameraX, frame, kick, zoom) => stage.draw(cameraX, frame, kick, zoom),
    announce: (world, busy, captions) => {
      if (title?.draw(world, busy)) captions?.setY(CAPTION_Y);
    },
  };
}
