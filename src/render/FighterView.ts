import Phaser from 'phaser';
import { SUBPIXEL, type FightSim, type FighterState } from '@core/index';
import { attachmentPoint, connectedHeldReaction, currentAnimation, frameName, heldReactionFrameIssues, isHeldReactionAnim, type AnimationOverride, type AnimTable, type AttachmentPoint, type CharacterPresentation } from './animations';
import { frameFramingBounds, prioritizeSilhouette, unionFightBounds, type FightBounds } from './fightFraming';
import type { GhostPose } from './fx/Afterimages';
import { closedRollPose } from './anime/rollPose';
import { framingWidth, GroundContact, iceContour } from './anime/groundContact';
import { reducedMotion } from './motionPrefs';
import { RENDER_SCALE } from './screen';
import { weightShift } from './duelMotion';
import { iceTint } from './fx/iceTime';
import { breathMouth } from './fx/duelProjectiles';

/** The outgoing drawing of a frame change, plus what replaced it. */
export interface PoseSwap extends GhostPose { from: string; to: string; acting: boolean }

/**
 * 角色精灵视图：每帧根据逻辑状态直接设置帧名（不用 Phaser 计时动画，保证与 60Hz 逻辑同步）。
 * 图集里缺某一帧时返回 false，由场景回退到色块绘制。
 */
export class FighterView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly continuous: boolean;
  private readonly strictFrames: boolean;
  private readonly support?: GroundContact;
  private activeTextureKey: string;
  private drawnFrame: string | null = null;
  private drawnPresentation: CharacterPresentation | undefined;
  private missing = new Set<string>();
  private foreground: Phaser.GameObjects.Sprite | null = null;
  private iceCoat: Phaser.GameObjects.Image | null = null;
  private foregroundTextureKey: string | null = null;
  private readonly framingGroups = new Map<string, FightBounds>();
  private nudgeX = 0;
  private rollLift = 0;
  private recoilLift = 0;
  private frontExtent = Infinity;
  private swap: PoseSwap | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly textureKey: string,
    private readonly charId: string,
    private readonly anims: AnimTable,
    private readonly presentation?: CharacterPresentation,
    private readonly worldLayer?: Phaser.GameObjects.Container,
    groundY?: number,
  ) {
    this.activeTextureKey = textureKey;
    this.sprite = scene.add.sprite(0, 0, textureKey).setOrigin(0.5, 1).setDepth(10).setVisible(false);
    this.worldLayer?.add(this.sprite);
    const metadata = this.sprite.texture.customData as { meta?: { capabilities?: { continuous?: boolean }; style?: string; pixelArt?: boolean } };
    // Explicit capability for candidates; the old pixel atlas and placeholders remain compatible.
    this.continuous = presentation?.continuous ?? metadata.meta?.capabilities?.continuous ?? (metadata.meta?.pixelArt === true || textureKey.endsWith('-placeholder'));
    this.strictFrames = presentation?.style === 'anime' || metadata.meta?.style === 'anime';
    if (this.strictFrames && worldLayer && groundY !== undefined) this.support = new GroundContact(scene, worldLayer, groundY);
    if (this.strictFrames) this.sprite.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    else if (metadata.meta?.pixelArt || textureKey.endsWith('-placeholder')) this.sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  /** 返回是否成功用精灵表现了该帧 */
  update(
    sim: FightSim,
    f: FighterState,
    screenX: number,
    screenY: number,
    tint: number | null,
    alpha: number,
    override?: AnimationOverride,
    scale = 1,
    /** Display-only horizontal shift in screen pixels; framing ignores it. */
    nudgeX = 0,
    silhouette = false,
    recoil = 0,
    footCycle?: number,
  ): boolean {
    const form = this.strictFrames && f.form === 'gear5' ? this.presentation?.forms?.gear5 : undefined;
    if (this.strictFrames && f.form === 'gear5' && !form) {
      this.missing.add(`${this.charId}/forms/gear5`);
      this.hide();
      return false;
    }
    const presentation = form ?? this.presentation;
    const anims = form?.anims ?? this.anims;
    const textureKey = form?.key ?? this.textureKey;
    this.drawnPresentation = presentation;
    const reaction = this.strictFrames ? connectedHeldReaction(sim, f) : null;
    const { anim, index: visualIndex } = reaction ?? currentAnimation(sim, f, anims,
      f.iceTime ? { anim:f.state,stateFrame:0 } : override);
    const index = !override && !this.continuous && f.state === 'attack' ? sim.currentFrame(f)?.sprite ?? 0 : visualIndex;
    let name = frameName(this.charId, anim, index);
    if (reaction && (!presentation || heldReactionFrameIssues(this.charId, anims, presentation.attachments, reaction.anim).length)) {
      this.missing.add(name);
      this.hide();
      return false;
    }
    const requestedTexture = presentation?.frameTextures?.[name] ?? textureKey;
    const shownTexture = this.activeTextureKey;
    // Read the outgoing drawing before a page switch or this update can touch the sprite.
    const outgoing = this.drawnFrame && this.drawnFrame !== name ? {
      x: this.sprite.x - this.nudgeX, y: this.sprite.y, originX: this.sprite.originX, originY: this.sprite.originY,
      flipX: this.sprite.flipX, scale: this.sprite.scaleX, rotation: this.sprite.rotation,
    } : null;
    if (requestedTexture !== this.activeTextureKey) {
      this.sprite.setTexture(requestedTexture);
      this.activeTextureKey = requestedTexture;
      if (this.strictFrames) this.sprite.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    if (!this.strictFrames && !this.sprite.texture.has(name)) {
      // 新精灵源不在机器上时仍可用保留的旧图集，不因视觉帧增加就切成色块。
      const legacy = frameName(this.charId, anim, sim.currentFrame(f)?.sprite ?? 0);
      if (this.sprite.texture.has(legacy)) name = legacy;
    }
    if (!this.sprite.texture.has(name)) {
      if (!this.missing.has(name)) this.missing.add(name);
      this.hide();
      return false;
    }
    const foregroundName = presentation?.foregroundFrames?.[name];
    if (foregroundName) {
      const key = presentation?.frameTextures?.[foregroundName] ?? textureKey;
      if (!this.foreground) {
        this.foreground = this.scene.add.sprite(0, 0, key).setVisible(false);
        this.worldLayer?.add(this.foreground);
        this.foregroundTextureKey = key;
        if (this.strictFrames) this.foreground.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      } else if (this.foregroundTextureKey !== key) {
        this.foreground.setTexture(key);
        this.foregroundTextureKey = key;
        if (this.strictFrames) this.foreground.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
      if (!this.foreground.texture.has(foregroundName) || !presentation?.attachments[foregroundName]) {
        this.missing.add(foregroundName);
        this.hide();
        return false;
      }
    } else this.foreground?.setVisible(false);
    // 出招 / 投技中的一方画在上层；否则 P1 在上
    const acting = f.state === 'attack' || f.state === 'throw';
    // Only explicitly partitioned throw drawings place the victim between layers,
    // including the authored release pose after the actual launch/switch of sides.
    const layeredThrow = !!foregroundName && f.state === 'throw' && !!sim.move(f)?.throwData;
    if (outgoing && this.drawnFrame && this.drawnFrame !== name) {
      this.swap = { key: shownTexture, frame: this.drawnFrame, ...outgoing, from: this.drawnFrame.split('/')[1] ?? '', to: anim, acting };
    }
    if (this.sprite.frame.name !== name) this.sprite.setFrame(name);
    this.drawnFrame = name;
    const fr = this.sprite.frame;
    const geometry = presentation?.attachments[name];
    const ox = geometry ? geometry.root.x / geometry.size.width : fr.customPivot ? fr.pivotX : 0.5;
    const oy = geometry ? geometry.root.y / geometry.size.height : fr.customPivot ? fr.pivotY : 1;
    const x = (this.strictFrames ? screenX : Math.round(screenX)) + nudgeX;
    const y = this.strictFrames ? screenY : Math.round(screenY);
    this.nudgeX = nudgeX;
    const roll = this.strictFrames && !override && !reducedMotion() && this.charId === 'twinkle'
      ? closedRollPose(name, geometry, f.stateFrame, f.facing) : null;
    const drawingScale = scale / (presentation?.textureDensity ?? 1);
    const inFront = this.strictFrames && prioritizeSilhouette(f, sim.state.fighters[f.player === 0 ? 1 : 0],
      geometry ? geometry.root.y * drawingScale / RENDER_SCALE : undefined);
    this.frontExtent = Infinity;
    if (geometry && this.strictFrames && f.state === 'attack') {
      // Do not reframe two planted fighters for an unused extended variant.
      // Always include the actual visible art, even on a whiff or a side switch.
      const other = sim.state.fighters[f.player === 0 ? 1 : 0];
      const gap = Math.abs(other.x - f.x) / SUBPIXEL;
      this.frontExtent = Math.max((framingWidth(geometry) - geometry.root.x) * drawingScale, (gap + 72) * RENDER_SCALE);
    }
    const rival = sim.state.fighters[f.player === 0 ? 1 : 0];
    const lean = f.iceTime ? 0 : !override && !f.airborne && f.state === 'hit_stand' && geometry && !foregroundName ? recoil
      : footCycle !== undefined && geometry && !foregroundName && !roll
        ? weightShift(f, rival, sim.move(f), footCycle) : 0;
    this.recoilLift = this.support?.draw(f, screenX, y, geometry, drawingScale, lean) ?? 0;
    this.rollLift = roll ? roll.radius * drawingScale : 0;
    if (roll || lean || this.sprite.rotation) this.sprite.setRotation(roll?.angle ?? lean);
    this.sprite
      .setOrigin(ox, roll?.origin ?? oy)
      .setScale(drawingScale)
      .setPosition(x, y - this.rollLift - this.recoilLift)
      .setFlipX(f.facing === -1)
      .setVisible(true)
      .setAlpha(alpha)
      // Place the victim under the ice even when the normal short-character
      // visibility rule would bring them to the front of a taller attacker.
      .setDepth(f.iceTime ? 9.5 : layeredThrow ? 9 : inFront ? 12.5 : acting ? 12 : f.player === 0 ? 11 : 10);
    if (silhouette) this.sprite.setTintFill(f.player === 0 ? 0x14192a : 0x722132);
    else if (tint === null) this.sprite.clearTint();
    else this.sprite.setTint(tint);
    if (f.iceTime && !silhouette && this.strictFrames && this.worldLayer) {
      if (!this.iceCoat) {
        this.iceCoat = this.scene.add.image(0,0,requestedTexture,name).setDepth(9.6);
        this.worldLayer.add(this.iceCoat);
      }
      if (this.iceCoat.texture.key!==requestedTexture || this.iceCoat.frame.name!==name)
        this.iceCoat.setTexture(requestedTexture,name);
      this.iceCoat.setOrigin(ox,oy).setScale(drawingScale).setFlipX(f.facing===-1)
        .setPosition(this.sprite.x,this.sprite.y).setRotation(this.sprite.rotation)
        .setTintFill(0x9cefff).setVisible(true).setAlpha(iceTint(f));
    } else this.iceCoat?.setVisible(false);
    if (foregroundName && this.foreground) {
      this.foreground.setFrame(foregroundName).setOrigin(ox, oy)
        .setScale(scale / (presentation?.textureDensity ?? 1))
        .setPosition(x, y).setFlipX(f.facing === -1)
        .setVisible(true).setAlpha(alpha).setDepth(13);
      if (silhouette) this.foreground.setTintFill(f.player === 0 ? 0x14192a : 0x722132);
      else if (tint === null) this.foreground.clearTint();
      else this.foreground.setTint(tint);
    }
    return true;
  }

  owns(node: Phaser.GameObjects.GameObject): boolean { return node === this.sprite || node === this.foreground || node === this.iceCoat || !!this.support?.owns(node); }

  hide(): void {
    this.support?.hide();
    this.iceCoat?.setVisible(false);
    this.sprite.setVisible(false);
    this.foreground?.setVisible(false);
    this.drawnFrame = null;
    this.swap = null;
  }

  /** The drawing replaced by the latest frame change, reported once. */
  takeSwap(): PoseSwap | null {
    const swap = this.swap;
    this.swap = null;
    return swap;
  }

  frozenOutline(): {x:number; y:number}[] | undefined {
    const pose = this.drawnFrame ? this.drawnPresentation?.attachments[this.drawnFrame] : undefined;
    return pose && this.sprite.visible ? iceContour(pose,this.sprite.scaleX/RENDER_SCALE,this.sprite.flipX?-1:1) : undefined;
  }

  /** Current shoulder/wrist/etc. in screen pixels, mirrored around the same root as the body. */
  socket(name: string): AttachmentPoint | null {
    const frame = this.drawnFrame ? this.drawnPresentation?.attachments[this.drawnFrame] : undefined;
    if (!frame || !this.sprite.visible) return null;
    const jaw = name === 'breath_origin' ? breathMouth(this.drawnFrame,frame.size) : undefined;
    const pose = jaw ? { ...frame, sockets: { breath_origin: jaw } } : frame;
    const point = attachmentPoint(pose, name, {
      x: this.sprite.x, y: this.sprite.y + this.rollLift, facing: this.sprite.flipX ? -1 : 1,
      scaleX: this.sprite.scaleX, scaleY: this.sprite.scaleY,
    });
    if (point && this.sprite.rotation && !this.rollLift) {
      const dx = point.x - this.sprite.x, dy = point.y - this.sprite.y;
      const c = Math.cos(this.sprite.rotation), s = Math.sin(this.sprite.rotation);
      point.x = this.sprite.x + dx * c - dy * s;
      point.y = this.sprite.y + dx * s + dy * c;
    }
    if (!point || !this.worldLayer) return point;
    return { x: this.worldLayer.x + point.x * this.worldLayer.scaleX, y: this.worldLayer.y + point.y * this.worldLayer.scaleY };
  }

  /** Includes the action's adjacent poses so a wide recovery/knockdown does not suddenly crop. */
  cameraBounds(): FightBounds | null {
    if (!this.drawnFrame || !this.sprite.visible || this.drawnPresentation?.style !== 'anime') return null;
    const presentation = this.drawnPresentation;
    const anim = this.drawnFrame.split('/')[1]!;
    const groupKey = `${this.activeTextureKey}:${anim}`;
    let local = this.framingGroups.get(groupKey);
    if (!local) {
      const families = isHeldReactionAnim(anim) ? [anim, 'hit_air', 'knockdown']
        : anim === 'hit_air' || anim === 'thrown' || anim === 'ko' ? [anim, 'knockdown'] : [anim];
      const names = Object.keys(presentation.attachments).filter(name => families.some(family => name.startsWith(`${this.charId}/${family}/`)));
      const bounds = unionFightBounds(names.map(name => frameFramingBounds(presentation.attachments[name]!, 0, 0, 1, 1)));
      if (!bounds) return null;
      local = bounds;
      this.framingGroups.set(groupKey, local);
    }
    // Cache the union in art space. Position, scale and facing remain live.
    const { flipX, scaleX, y } = this.sprite;
    const x = this.sprite.x - this.nudgeX;
    const front = Math.min(this.frontExtent, local.right * scaleX);
    return {
      left: x + (flipX ? -front : local.left * scaleX),
      right: x + (flipX ? -local.left * scaleX : front),
      top: y + this.rollLift + this.recoilLift + scaleX * local.top, bottom: y + this.rollLift + this.recoilLift + scaleX * local.bottom,
    };
  }

  /** 缺失帧列表（调试面板显示） */
  get missingFrames(): readonly string[] {
    return [...this.missing];
  }

  get key(): string {
    return this.activeTextureKey;
  }
}
