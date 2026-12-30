import Phaser from 'phaser';
import { reducedMotion } from '../motionPrefs';

interface SpriteGhost {
  sprite: Phaser.GameObjects.Sprite;
  life: number;
  maxLife: number;
  alpha: number;
}

interface BoxGhost {
  alive: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
  life: number;
  maxLife: number;
}

/** A drawing exactly as the fighter sprite last showed it: same page, root, mirror and scale. */
export interface GhostPose {
  rotation?: number;
  key: string;
  frame: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  flipX: boolean;
  scale: number;
}

/**
 * 击飞 / 突进 / 换帧残影。精灵图集可用时叠半透明帧，否则画色块。
 * 屏幕坐标；每逻辑帧 tick，每渲染帧 draw。残影只是原画的低透明度副本，不做任何形变。
 */
export class Afterimages {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly sprites: SpriteGhost[] = [];
  private readonly boxes: BoxGhost[] = [];
  /** Hard ceiling on ghost sprites alive at once, shared by every kind of afterimage. */
  static readonly SPRITE_CAP = 8;
  private static readonly BOX_CAP = 24;

  constructor(scene: Phaser.Scene, private readonly worldLayer?: Phaser.GameObjects.Container) {
    this.scene = scene;
    this.gfx = scene.add.graphics().setDepth(9);
    this.worldLayer?.add(this.gfx);
    for (let i = 0; i < Afterimages.BOX_CAP; i++) {
      this.boxes.push({ alive: false, x: 0, y: 0, w: 0, h: 0, color: 0xffffff, life: 0, maxLife: 1 });
    }
  }

  /** Number of ghost sprites currently showing. */
  get active(): number {
    return this.sprites.reduce((n, ghost) => n + (ghost.life > 0 ? 1 : 0), 0);
  }

  spawnSprite(key: string, frame: string, x: number, y: number, flip: boolean, tint?: number, scale = 1, life = 8, alpha = 0.4): void {
    if (reducedMotion() || !this.scene.textures.exists(key) || !this.scene.textures.get(key).has(frame)) return;
    const slot = this.nextSprite(key);
    slot.sprite.setTexture(key, frame);
    const fr = slot.sprite.frame;
    this.show(slot, fr.customPivot ? fr.pivotX : 0.5, fr.customPivot ? fr.pivotY : 1, Math.round(x), Math.round(y), flip, scale, life, alpha, tint);
  }

  /** The outgoing pose of a frame change or a fast move, placed pixel for pixel where it was drawn. */
  spawnPose(pose: GhostPose, life: number, alpha: number, tint?: number): void {
    if (life <= 0 || reducedMotion() || !this.scene.textures.exists(pose.key) || !this.scene.textures.get(pose.key).has(pose.frame)) return;
    const slot = this.nextSprite(pose.key);
    slot.sprite.setTexture(pose.key, pose.frame);
    this.show(slot, pose.originX, pose.originY, pose.x, pose.y, pose.flipX, pose.scale, life, alpha, tint);
    slot.sprite.rotation = pose.rotation ?? 0;
  }

  private show(slot: SpriteGhost, originX: number, originY: number, x: number, y: number, flip: boolean, scale: number, life: number, alpha: number, tint?: number): void {
    slot.life = life;
    slot.maxLife = life;
    slot.alpha = alpha;
    slot.sprite.rotation = 0;
    slot.sprite
      .setOrigin(originX, originY)
      .setPosition(x, y)
      .setFlipX(flip)
      .setScale(scale)
      .setVisible(true)
      .setAlpha(alpha)
      .setDepth(9);
    if (tint === undefined) slot.sprite.clearTint();
    else slot.sprite.setTint(tint);
  }

  spawnBox(x: number, y: number, w: number, h: number, color: number): void {
    if (reducedMotion()) return;
    const slot = this.boxes.find((b) => !b.alive) ?? this.boxes[0]!;
    slot.alive = true;
    slot.x = x;
    slot.y = y;
    slot.w = w;
    slot.h = h;
    slot.color = color;
    slot.life = 8;
    slot.maxLife = 8;
  }

  tick(): void {
    for (const g of this.sprites) {
      if (g.life <= 0) continue;
      if (--g.life <= 0) g.sprite.setVisible(false);
      else g.sprite.setAlpha(g.alpha * (g.life / g.maxLife));
    }
    for (const b of this.boxes) {
      if (!b.alive) continue;
      if (--b.life <= 0) b.alive = false;
    }
  }

  /** A ghost remains at its recorded world position while the camera pans. */
  shiftCamera(dx: number): void {
    for (const ghost of this.sprites) if (ghost.life > 0) ghost.sprite.x += dx;
    for (const ghost of this.boxes) if (ghost.alive) ghost.x += dx;
  }

  draw(): void {
    const g = this.gfx;
    g.clear();
    for (const b of this.boxes) {
      if (!b.alive) continue;
      g.fillStyle(b.color, 0.32 * (b.life / b.maxLife)).fillRect(b.x, b.y, b.w, b.h);
    }
  }

  clear(): void {
    for (const g of this.sprites) {
      g.life = 0;
      g.sprite.setVisible(false);
    }
    for (const b of this.boxes) b.alive = false;
    this.gfx.clear();
  }

  /** Reuse an expired ghost, then grow up to the cap, then recycle the one closest to gone. */
  private nextSprite(key: string): SpriteGhost {
    const idle = this.sprites.find((ghost) => ghost.life <= 0);
    if (idle) return idle;
    if (this.sprites.length < Afterimages.SPRITE_CAP) {
      const sprite = this.scene.add.sprite(0, 0, key).setVisible(false).setDepth(9).setOrigin(0.5, 1);
      this.worldLayer?.add(sprite);
      const ghost: SpriteGhost = { sprite, life: 0, maxLife: 1, alpha: 0.4 };
      this.sprites.push(ghost);
      return ghost;
    }
    let oldest = this.sprites[0]!;
    for (const ghost of this.sprites) if (ghost.life < oldest.life) oldest = ghost;
    return oldest;
  }
}
