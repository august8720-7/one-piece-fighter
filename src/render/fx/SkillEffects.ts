import Phaser from 'phaser';
import { GROUND_Y, SUBPIXEL, firstActiveFrame, toWorldBox, type FightSim, type HitEvent, type PlayerIndex, type ProjectileEndEvent, type ProjectileState, type WorldState } from '@core/index';
import { RENDER_SCALE, UI_SCALE } from '../screen';
import { MOVE_PRESENTATIONS, PROJECTILE_PRESENTATIONS, moveBodyVisual, projectileAnimationAge, projectileMoveMaterial, type ProjectileVisualPose } from './movePresentation';
import { hasPresentationRuntime, presentationAnimationDuration, resolvePresentationFrame } from './fxRuntime';
import type { AttachmentPoint } from '../animations';
import { drawGear5Material, gear5MaterialFor } from './gear5MaterialFx1017';
import { drawSanjiHakiImpact, drawSanjiHakiWave, sanjiHakiContact, sanjiHakiPhase, SANJI_HAKI_PRESENTATION } from './sanjiHakiFx1019';
import { sanjiFootFirePose, sanjiFootFirePresentation } from './sanjiFootFireFx1019';
import { drawProceduralEmitter1021, drawProceduralProjectile1021, proceduralEmitterActive1021,
  proceduralEmitterPoint1021, proceduralMoveStyle1021, proceduralProjectileStyle1021,
  PROJECTILE_EMITTER_SOCKET1021, type ProceduralProjectileStyle } from './proceduralProjectileFx1021';
import { drawZoroWind1021, zoroWindActive1021, zoroWindPose1021, ZORO_WIND_PRESENTATION1021 } from './zoroWindFx1021';
import { drawKizaruFootLight1021, kizaruFootLightPose1021, kizaruFootLightApplies1023 } from './kizaruFootLight1021';
import { drawZoroAsura1021, zoroAsuraPhase1021, zoroAsuraPose1021, ZORO_ASURA1021 } from './zoroAsuraFx1021';

interface Burst { character: string; frame: string; x: number; y: number; width: number; height: number; life: number; total: number; facing: number; ground: boolean; fixedScale?: boolean; reflected?: boolean; opacity?: number }
interface ProceduralEnd { style: ProceduralProjectileStyle; x: number; y: number; width: number; height: number; facing: number; reflected: boolean; life: number; total: number }

/** Reused texture instances; timings follow simulation steps, positions remain in world space. */
export class SkillEffects {
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private readonly bursts: Burst[] = [];
  private cursor = 0;
  private readonly recovered = new Map<PlayerIndex, string>();
  private materialGraphics: Phaser.GameObjects.Graphics | null = null;
  private hakiGraphics: Phaser.GameObjects.Graphics | null = null;
  private readonly hakiContacts: { x: number; y: number; life: number; facing: number }[] = [];
  private proceduralGraphics: Phaser.GameObjects.Graphics | null = null;
  private readonly proceduralEnds: ProceduralEnd[] = [];
  constructor(private readonly scene: Phaser.Scene, private readonly worldLayer?: Phaser.GameObjects.Container) {}

  private image(character: string, reference: string, x: number, y: number, width: number, height: number, facing = 1, alpha = 1, originY = 0.5, depth = 35, age: number | null = 0): boolean {
    const resolved = resolvePresentationFrame(this.scene, `fx-${character}`, reference, age);
    if (!resolved) return false;
    const { key, frame } = resolved;
    if (this.cursor >= 96) return true;
    let image = this.sprites[this.cursor++];
    if (!image) {
      image = this.scene.add.image(x, y, key, frame);
      this.worldLayer?.add(image);
      this.sprites.push(image);
    }
    image.setTexture(key, frame).setVisible(true).setPosition(x, y).setOrigin(0.5, originY)
      .setDisplaySize(width, height).setFlipX(facing < 0).setAlpha(alpha).setDepth(depth).clearTint();
    return true;
  }

  tick(): void {
    for (let i = this.bursts.length - 1; i >= 0; i--) if (--this.bursts[i]!.life <= 0) this.bursts.splice(i, 1);
    for (let i = this.hakiContacts.length - 1; i >= 0; i--) if (--this.hakiContacts[i]!.life <= 0) this.hakiContacts.splice(i, 1);
    for (let i = this.proceduralEnds.length - 1; i >= 0; i--) if (--this.proceduralEnds[i]!.life <= 0) this.proceduralEnds.splice(i, 1);
  }

  clear(): void {
    this.bursts.length = 0;
    this.recovered.clear();
    for (const image of this.sprites) image.setVisible(false);
    this.materialGraphics?.clear().setVisible(false);
    this.hakiContacts.length = 0;
    this.hakiGraphics?.clear().setVisible(false);
    this.proceduralEnds.length = 0;
    this.proceduralGraphics?.clear().setVisible(false);
  }

  private burst(character: string, frame: string, x: number, y: number, width: number, height: number, life: number, facing = 1, ground = false, visual?: Pick<Burst, 'fixedScale' | 'reflected' | 'opacity'>): void {
    if (this.bursts.length >= 40) this.bursts.shift();
    life = Math.max(life, presentationAnimationDuration(this.scene, `fx-${character}`, frame) ?? 0);
    this.bursts.push({ character, frame, x, y, width, height, life, total: life, facing, ground, ...visual });
  }

  /** Called on the existing real recovery event, once per actual move instance. */
  recover(sim: FightSim, player: PlayerIndex): void {
    const fighter = sim.state.fighters[player], move = sim.move(fighter);
    const art = move && MOVE_PRESENTATIONS[fighter.def.id]?.[move.id];
    if (!move || !art?.recoverFrame) return;
    const identity = `${sim.state.round}:${fighter.def.id}:${fighter.moveInstance}:${move.id}`;
    if (this.recovered.get(player) === identity) return;
    this.recovered.set(player, identity);
    const boxes = [...move.frames].reverse().find(frame => frame.hitboxes?.length)?.hitboxes;
    if (!boxes?.length) return;
    const left = Math.min(...boxes.map(box => box[0])), top = Math.min(...boxes.map(box => box[1]));
    const right = Math.max(...boxes.map(box => box[0] + box[2])), bottom = Math.max(...boxes.map(box => box[1] + box[3]));
    this.burst(fighter.def.id, art.recoverFrame,
      fighter.x + fighter.facing * (left + right) / 2 * SUBPIXEL, fighter.y + (top + bottom) / 2 * SUBPIXEL,
      right - left, bottom - top, 12, fighter.facing, false, { fixedScale: true, opacity: art.bodyAlpha ?? 0.92 });
  }

  contact(hit: HitEvent, world: WorldState): void {
    const attacker = world.fighters[hit.attacker]!;
    if (sanjiHakiContact(hit, attacker)) {
      if (this.hakiContacts.length >= SANJI_HAKI_PRESENTATION.maximumContacts) this.hakiContacts.shift();
      this.hakiContacts.push({ x: hit.x, y: hit.y, life: SANJI_HAKI_PRESENTATION.contactTicks, facing: attacker.facing });
    }
    if (hit.kind === 'block' || hit.kind === 'reflect' || hit.kind === 'tech') {
      this.burst('common', 'rebound', hit.x, hit.y, 34, 56, 9, attacker.facing);
      return;
    }
    if (hit.kind !== 'hit' && hit.kind !== 'armor' && hit.kind !== 'clash') return;
    const material = hit.projectile ? projectileMoveMaterial(hit.moveId) ?? attacker.def.id : attacker.def.id;
    const art = MOVE_PRESENTATIONS[material]?.[hit.moveId];
    const character = art ? material : 'common';
    const frame = art?.impact ?? 'impact';
    const size = Math.min(72, 22 + hit.damage * 0.12);
    // Contact embellishment stays local, never paints a second damage field.
    this.burst(character, frame, hit.x, hit.y, size, size, 10, attacker.facing);
  }

  projectileEnd(event: ProjectileEndEvent, pose?: ProjectileVisualPose): void {
    const procedural = proceduralProjectileStyle1021(event.kind);
    if (procedural) {
      if (['round_end', 'round_reset', 'position_reset'].includes(event.reason)) {
        this.proceduralEnds.length = 0; return;
      }
      // A real prior/birth-step pose supplies this box. Missing pose never invents one.
      if (!pose) return;
      const box = toWorldBox(pose.box, event.x, event.y, pose.facing);
      if (this.proceduralEnds.length >= 32) this.proceduralEnds.shift();
      this.proceduralEnds.push({ style: procedural, x: box.x + box.w / 2, y: box.y + box.h / 2,
        width: box.w / SUBPIXEL, height: box.h / SUBPIXEL, facing: pose.facing, reflected: pose.reflected, life: 6, total: 6 });
      return;
    }
    const style = PROJECTILE_PRESENTATIONS[event.kind];
    if (!style) return;
    if (style.contactBody && pose && (event.reason === 'hit' || event.reason === 'block' || event.reason === 'clash')) {
      const box = toWorldBox(pose.box, event.x, event.y, pose.facing);
      // Preserve the real last projectile frame; impact/fade clips age separately.
      const contactFrame = resolvePresentationFrame(this.scene, `fx-${style.character}`, style.frame, pose.animationAge === undefined ? 0 : pose.animationAge);
      if (contactFrame) this.burst(style.character, contactFrame.frame,
        box.x + box.w / 2 + pose.facing * box.w * style.offsetX, box.y + box.h / 2 + box.h * style.offsetY,
        box.w / SUBPIXEL * style.widthScale, box.h / SUBPIXEL * style.heightScale, 8, pose.facing, false,
        { fixedScale: true, reflected: pose.reflected });
    }
    if (event.reason === 'ground' && style.groundFrame) {
      this.burst(style.character, style.groundFrame, event.x, GROUND_Y, 52, 70, 14, 1, true);
      if (event.kind === 'meteor') this.burst('akainu', 'smoke', event.x, GROUND_Y, 52, 48, 27, 1, true);
    } else if (event.reason === 'timeout' || event.reason === 'out_of_bounds') {
      this.burst(style.character, style.fadeFrame, event.x, event.y, 32, 32, 12);
    }
    // hit/block/clash have their own contact event; resets are silent cleanups.
  }

  begin(): void { this.cursor = 0; this.materialGraphics?.clear().setVisible(false); this.hakiGraphics?.clear().setVisible(false); this.proceduralGraphics?.clear().setVisible(false); }

  private proceduralMaterial(): Phaser.GameObjects.Graphics {
    if (!this.proceduralGraphics) {
      this.proceduralGraphics = this.scene.add.graphics().setDepth(35);
      this.worldLayer?.add(this.proceduralGraphics);
    }
    return this.proceduralGraphics.setVisible(true);
  }

  private hakiMaterial(): Phaser.GameObjects.Graphics {
    if (!this.hakiGraphics) {
      this.hakiGraphics = this.scene.add.graphics().setDepth(36);
      this.worldLayer?.add(this.hakiGraphics);
    }
    return this.hakiGraphics.setVisible(true);
  }

  projectile(p: ProjectileState, sim: FightSim, sx: (x: number) => number, sy: (y: number) => number): boolean {
    const procedural = proceduralProjectileStyle1021(p.kind);
    if (procedural) {
      const b = sim.projectileBox(p);
      drawProceduralProjectile1021(this.proceduralMaterial(), procedural,
        { x: sx(b.x + b.w / 2), y: sy(b.y + b.h / 2), width: b.w / SUBPIXEL * RENDER_SCALE,
          height: b.h / SUBPIXEL * RENDER_SCALE, facing: p.facing, reflected: p.reflected }, sim.state.frame);
      return true;
    }
    const style = PROJECTILE_PRESENTATIONS[p.kind];
    if (!style) return false;
    const b = sim.projectileBox(p);
    const x = sx(b.x + b.w / 2), y = sy(b.y + b.h / 2);
    const width = b.w / SUBPIXEL * RENDER_SCALE, height = b.h / SUBPIXEL * RENDER_SCALE;
    const previousCursor = this.cursor;
    const sourceMoves = sim.state.fighters.find(fighter => fighter.def.id === style.character)?.def.moves ?? [];
    const result = this.image(style.character, style.frame, x + p.facing * width * style.offsetX,
      y + height * style.offsetY, width * style.widthScale, height * style.heightScale, p.facing, 1, 0.5, 35, projectileAnimationAge(p, sourceMoves));
    if (result && p.reflected && this.cursor > previousCursor) this.sprites[this.cursor - 1]?.setTint(0x89dfff);
    return result;
  }

  fighters(sim: FightSim, sx: (x: number) => number, sy: (y: number) => number,
    bodyInCharacterArt?: (player: PlayerIndex) => boolean,
    screenSocket?: (player: PlayerIndex, name: string) => AttachmentPoint | null): void {
    const world = sim.state;
    for (const f of world.fighters) {
      const id = f.def.id, move = sim.move(f), fd = sim.currentFrame(f);
      const art = move && MOVE_PRESENTATIONS[id]?.[move.id];
      const visual = move && art ? moveBodyVisual(f, move, art) : null;
      const embeddedBody = !!bodyInCharacterArt?.(f.player);
      const x = sx(f.x), y = sy(f.y);
      const haki = sanjiHakiPhase(id, f.state, f.stateFrame, move);
      if (haki) {
        const eye = screenSocket?.(f.player, 'eye');
        const localEye = eye && this.worldLayer
          ? { x: (eye.x - this.worldLayer.x) / this.worldLayer.scaleX,
            y: (eye.y - this.worldLayer.y) / this.worldLayer.scaleY } : eye;
        drawSanjiHakiWave(this.hakiMaterial(), { x, y }, haki, f.facing, RENDER_SCALE, localEye);
      }
      if (f.install && (id === 'luffy' || id === 'labubu')) {
        for (let i = 0; i < 2; i++) {
          const t = (world.frame + i * 25) % 50;
          this.image(id, id === 'luffy' ? 'steam' : 'charge', x + (i ? 20 : -24) * UI_SCALE, y - (34 + t * 2) * UI_SCALE, 62 * UI_SCALE, 104 * UI_SCALE, f.facing, 0.30 * (1 - t / 70), 0.5, 8, world.frame);
        }
      }
      if (f.state === 'throw' && id === 'akainu' && move?.id === 'ult_meigou_end') {
        const release = move.throwData?.releaseFrame ?? 0;
        const victim = world.fighters[f.player === 0 ? 1 : 0];
        if (!f.hasHit && victim?.state === 'thrown' && f.stateFrame >= 0 && f.stateFrame < release) {
          const charge = f.stateFrame / Math.max(1, release - 1);
          const pulse = Math.sin(f.stateFrame * Math.PI / 9) * 0.04;
          // Inspected hold-pose palm is (+31, -66) world pixels. Keep this small
          // aura on its lower edge, below the face and behind the solid grasp (depth 13).
          // It is drawn from the current hold state, never queued as a release burst.
          this.image(id, 'flame', sx(f.x + f.facing * 31 * SUBPIXEL), sy(f.y - 63 * SUBPIXEL),
            (14 + charge * 10) * RENDER_SCALE, (8 + charge * 4) * RENDER_SCALE,
            f.facing, 0.36 + charge * 0.30 + pulse, 0.5, 12);
        }
        continue;
      }
      if (!move || f.state !== 'attack') continue;
      if (id === ZORO_ASURA1021.characterId && move.id === ZORO_ASURA1021.moveId) {
        const phase = zoroAsuraPhase1021(id, f.state, move, f.stateFrame);
        const pose = zoroAsuraPose1021(screenSocket?.(f.player, 'weapon_grip'), screenSocket?.(f.player, 'weapon_tip'), this.worldLayer);
        if (phase && pose) drawZoroAsura1021(this.proceduralMaterial(), pose, phase, RENDER_SCALE);
        continue;
      }
      if (id === 'zoro' && move.id === 'sp_dragon_twister') {
        const pose = zoroWindPose1021(ZORO_WIND_PRESENTATION1021.sockets.map(name => screenSocket?.(f.player, name)), this.worldLayer);
        if (pose && zoroWindActive1021(id, f.state, move.id, !!fd?.hitboxes?.length)) {
          const boxes = fd!.hitboxes!.map(box => toWorldBox(box, f.x, f.y, f.facing));
          const left = Math.min(...boxes.map(box => box.x)), top = Math.min(...boxes.map(box => box.y));
          const right = Math.max(...boxes.map(box => box.x + box.w)), bottom = Math.max(...boxes.map(box => box.y + box.h));
          drawZoroWind1021(this.proceduralMaterial(), pose,
            { x: sx(left), y: sy(top), width: (right - left) / SUBPIXEL * RENDER_SCALE, height: (bottom - top) / SUBPIXEL * RENDER_SCALE },
            f.stateFrame - firstActiveFrame(move), f.facing, RENDER_SCALE);
        }
        continue;
      }
      if (kizaruFootLightApplies1023(id, move.id)) {
        const pose = kizaruFootLightPose1021(id, f.state, move.id, !!fd?.hitboxes?.length,
          screenSocket?.(f.player, 'attack_foot_tip'), screenSocket?.(f.player, 'attack_ankle'), this.worldLayer);
        if (pose) drawKizaruFootLight1021(this.proceduralMaterial(), pose, f.stateFrame, RENDER_SCALE);
        continue;
      }
      const procedural = proceduralMoveStyle1021(id, move.id);
      if (procedural) {
        if (proceduralEmitterActive1021(id, move, f.stateFrame)) {
          const point = proceduralEmitterPoint1021(screenSocket?.(f.player, PROJECTILE_EMITTER_SOCKET1021), this.worldLayer);
          if (point) drawProceduralEmitter1021(this.proceduralMaterial(), procedural, point, RENDER_SCALE);
        }
        // No attached fallback from a logical spawn, root, hitbox or unrelated atlas body.
        continue;
      }
      const footFire = sanjiFootFirePresentation(id, move.id);
      if (footFire) {
        const pose = sanjiFootFirePose(id, f.state, move.id, !!fd?.hitboxes?.length,
          screenSocket?.(f.player, footFire.tipSocket),
          screenSocket?.(f.player, footFire.ankleSocket), this.worldLayer);
        if (pose) {
          if (!this.materialGraphics) {
            this.materialGraphics = this.scene.add.graphics().setDepth(35);
            this.worldLayer?.add(this.materialGraphics);
          }
          this.materialGraphics.setVisible(true);
          drawGear5Material(this.materialGraphics, 'fire', pose.tip, pose.ankle,
            f.stateFrame, f.facing, RENDER_SCALE, footFire.palette);
        }
        // Missing current shoe points never fall through to a legacy body atlas or hitbox-based flame.
        // The separate real-contact path remains responsible for the final Haki impact.
        continue;
      }
      const material = gear5MaterialFor(id, f.form, move.id, f.state, !!fd?.hitboxes?.length);
      if (material) {
        const palm = screenSocket?.(f.player, 'palm') ?? screenSocket?.(f.player, 'fist_center');
        const wrist = screenSocket?.(f.player, 'wrist');
        if (palm && wrist) {
          // FighterView.socket returns screen pixels after camera-container framing.
          // Invert that framing once; this Graphics shares the character's layer.
          const local = (point: AttachmentPoint): AttachmentPoint => this.worldLayer
            ? { x: (point.x - this.worldLayer.x) / this.worldLayer.scaleX,
              y: (point.y - this.worldLayer.y) / this.worldLayer.scaleY } : point;
          if (!this.materialGraphics) {
            this.materialGraphics = this.scene.add.graphics().setDepth(35);
            this.worldLayer?.add(this.materialGraphics);
          }
          this.materialGraphics.setVisible(true);
          drawGear5Material(this.materialGraphics, material, local(palm), local(wrist), f.stateFrame, f.facing, RENDER_SCALE);
        }
        // Both legacy material atlases contain solid extra arms. Gear5 already
        // supplies its real arm, so only the socket-bound material above is drawn.
        continue;
      }
      // Artwork supplies solid limbs, while vapor, terrain and motion trails remain independent.
      // Contact bursts and detached projectiles keep their own actual-event paths.
      if (art?.bodyLayout === 'aura' || art?.body === 'steam' || art?.body === 'melt' || art?.body === 'charge' || (move?.dodge && art?.body === 'spark')) {
        if (!embeddedBody || art.independentBody) {
          this.image(id, art.body, x, y - 85 * UI_SCALE, 88 * UI_SCALE, 164 * UI_SCALE, f.facing, art.body === 'melt' ? 0.7 : 0.45, 0.5, 35, f.stateFrame);
        }
        continue;
      }
      if (!fd?.hitboxes?.length) {
        const firstActive = move.frames.findIndex(frame => !!frame.hitboxes?.length);
        const startup = move.frames.slice(0, firstActive < 0 ? 1 : firstActive).reduce((n, frame) => n + frame.duration, 0);
        if (art?.charged && f.stateFrame < startup) {
          const t = f.stateFrame / Math.max(1, startup);
          const future = art.chargeLayout === 'bounds' ? move.frames[firstActive]?.hitboxes : undefined;
          if (future?.length) {
            const left = Math.min(...future.map(box => box[0])), top = Math.min(...future.map(box => box[1]));
            const right = Math.max(...future.map(box => box[0] + box[2])), bottom = Math.max(...future.map(box => box[1] + box[3]));
            this.image(id, art.chargeFrame!, sx(f.x + f.facing * (left + right) / 2 * SUBPIXEL), sy(f.y + (top + bottom) / 2 * SUBPIXEL),
              (right - left) * RENDER_SCALE * (0.3 + t * 0.7), (bottom - top) * RENDER_SCALE * (0.3 + t * 0.7), f.facing, 0.4 + t * 0.25, 0.5, 35, f.stateFrame);
          } else this.image(id, art.chargeFrame ?? (id === 'akainu' ? 'flame' : 'steam'), x + f.facing * 24 * UI_SCALE, y - 85 * UI_SCALE, (30 + t * 35) * UI_SCALE, (25 + t * 35) * UI_SCALE, f.facing, 0.4 + t * 0.25, 0.5, 35, f.stateFrame);
        }
        continue;
      }
      if (embeddedBody && !art?.independentBody) continue;
      const layout = art?.bodyLayout ?? (hasPresentationRuntime(this.scene, `fx-${id}`) ? 'bounds' : 'hitboxes');
      const boxes = layout === 'bounds' ? (() => {
        const left = Math.min(...fd.hitboxes.map(box => box[0])), top = Math.min(...fd.hitboxes.map(box => box[1]));
        const right = Math.max(...fd.hitboxes.map(box => box[0] + box[2])), bottom = Math.max(...fd.hitboxes.map(box => box[1] + box[3]));
        return [[left, top, right - left, bottom - top] as const];
      })() : fd.hitboxes;
      for (const [bx, by, bw, bh] of boxes) {
        const centerX = sx(f.x + (bx + bw / 2) * f.facing * SUBPIXEL);
        const centerY = sy(f.y + (by + bh / 2) * SUBPIXEL);
        const body = visual?.reference ?? art?.body ?? (id === 'luffy' ? 'wind' : 'flame');
        const alpha = art?.bodyAlpha ?? (art ? 0.92 : 0.40);
        this.image(id, body, centerX, centerY, bw * RENDER_SCALE, bh * RENDER_SCALE, f.facing, alpha, 0.5, 35, visual?.age ?? f.stateFrame);
      }
    }
  }

  finish(sx: (x: number) => number, sy: (y: number) => number): void {
    for (const end of this.proceduralEnds) drawProceduralProjectile1021(this.proceduralMaterial(), end.style,
      { x: sx(end.x), y: sy(end.y), width: end.width * RENDER_SCALE, height: end.height * RENDER_SCALE,
        facing: end.facing, reflected: end.reflected }, end.total - end.life, end.life / end.total * 0.65);
    for (const contact of this.hakiContacts) {
      drawSanjiHakiImpact(this.hakiMaterial(), { x: sx(contact.x), y: sy(contact.y) }, contact.life, RENDER_SCALE, contact.facing);
    }
    for (const b of this.bursts) {
      const age = b.total - b.life;
      const scale = b.fixedScale ? 1 : 0.75 + Math.min(1, age / 5) * 0.25;
      const alpha = Math.min(1, b.life / (b.frame === 'smoke' ? 25 : 7)) * (b.opacity ?? 1);
      const previousCursor = this.cursor;
      this.image(b.character, b.frame, sx(b.x), sy(b.y) - (b.frame === 'smoke' ? age * 0.5 * UI_SCALE : 0),
        b.width * RENDER_SCALE * scale, b.height * RENDER_SCALE * scale, b.facing, alpha, b.ground ? 1 : 0.5, b.frame === 'smoke' ? 25 : 42, age);
      if (b.reflected && this.cursor > previousCursor) this.sprites[this.cursor - 1]?.setTint(0x89dfff);
    }
    for (let i = this.cursor; i < this.sprites.length; i++) this.sprites[i]!.setVisible(false);
  }
}
