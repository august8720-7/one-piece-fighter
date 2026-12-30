import Phaser from 'phaser';
import { RENDER_SCALE } from '../screen';

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  gravity: number;
  /** 线形火花（沿速度方向拉长） */
  streak: boolean;
}

/**
 * Graphics 粒子池：打击火花、防御火花、尘土、灼烧火星。
 * 屏幕坐标；每逻辑帧 tick 一次，每渲染帧 draw 一次。
 */
export class Particles {
  private readonly pool: Particle[] = [];
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly floor: Phaser.GameObjects.Graphics;
  private seed = 12345;
  private active = 0;

  constructor(scene: Phaser.Scene, capacity = 512, worldLayer?: Phaser.GameObjects.Container) {
    this.gfx = scene.add.graphics().setDepth(60);
    this.floor = scene.add.graphics().setDepth(7);
    worldLayer?.add(this.floor);
    worldLayer?.add(this.gfx);
    for (let i = 0; i < capacity; i++) {
      this.pool.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, color: 0xffffff, gravity: 0, streak: false });
    }
  }

  private rnd(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  /** Live particles occupy a dense prefix. Starting one never searches the pool. */
  private spawn(x: number, y: number, vx: number, vy: number, life: number, size: number, color: number,
    gravity = 0, streak = false): void {
    if (this.active === this.pool.length) return;
    const slot = this.pool[this.active++]!;
    slot.alive = true;
    slot.x = x; slot.y = y;
    slot.vx = vx * RENDER_SCALE; slot.vy = vy * RENDER_SCALE;
    slot.maxLife = slot.life = life;
    slot.size = size * RENDER_SCALE;
    slot.color = color; slot.gravity = gravity * RENDER_SCALE; slot.streak = streak;
  }

  /** 命中火花：向四周放射的线形火花 + 中心闪光 */
  hitSpark(x: number, y: number, power: number, color = 0xffd60a, dir: 1 | -1 = 1): void {
    const n = 5 + Math.min(9, Math.floor(power / 12));
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sp = 2 + this.rnd() * (3 + power / 40);
      this.spawn(x, y, Math.cos(a) * sp + dir * 1.5, Math.sin(a) * sp,
        10 + Math.floor(this.rnd() * 8), 0.72 + this.rnd() * 1.4, i % 3 === 0 ? 0xfff6df : color, 0.15, true);
    }
    // A brief bright core supports the painted impact without hiding it in a white disc.
    this.spawn(x, y, 0, 0, 3, 1.6 + Math.min(2, power / 60), 0xfffaef);
  }

  /** 防御火花：短促、偏蓝、朝防御方后侧 */
  blockSpark(x: number, y: number, dir: 1 | -1, color = 0x7d8cff): void {
    for (let i = 0; i < 7; i++) {
      const a = (this.rnd() - 0.5) * 1.6;
      const sp = 2 + this.rnd() * 2;
      this.spawn(x, y, Math.cos(a) * sp * dir, Math.sin(a) * sp,
        8 + Math.floor(this.rnd() * 6), 1.5, i % 2 ? color : 0xe4eaff, 0, true);
    }
  }

  /** 尘土：落地 / 倒地 */
  dust(x: number, y: number, amount = 8): void {
    for (let i = 0; i < amount; i++) {
      this.spawn(x + (this.rnd() - 0.5) * 20 * RENDER_SCALE, y, (this.rnd() - 0.5) * 2.5, -0.6 - this.rnd() * 1.2,
        14 + Math.floor(this.rnd() * 10), 2 + this.rnd() * 2, 0x8d99ae, 0.03);
    }
  }

  /** 灼烧火星：持续小量上飘 */
  ember(x: number, y: number): void {
    this.spawn(x + (this.rnd() - 0.5) * 16 * RENDER_SCALE, y, (this.rnd() - 0.5) * 1.2, -1.4 - this.rnd(),
      12 + Math.floor(this.rnd() * 8), 0.96, this.rnd() > 0.5 ? 0xffbd57 : 0xf97034, 0.026, true);
  }

  /** 流星下落拖尾：橙红熔岩条 */
  meteorTrail(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      this.spawn(x + (this.rnd() - 0.5) * 10 * RENDER_SCALE, y + this.rnd() * 6 * RENDER_SCALE, (this.rnd() - 0.5) * 0.8, -2.2 - this.rnd() * 1.4,
        8 + Math.floor(this.rnd() * 6), 0.45 + this.rnd() * 0.7, i % 3 === 0 ? 0xffe066 : i % 2 ? 0xff6b35 : 0xff9f1c, 0.08, true);
    }
  }

  /** 落点预告：地面一圈熔岩光 */
  groundMark(x: number, y: number): void {
    this.spawn(x, y, 0, 0, 26, 14, 0xff6b35, 0);
    this.spawn(x, y, 0, 0, 26, 8, 0xffe066, 0);
  }

  /** 熔岩落地爆裂 */
  groundBurst(x: number, y: number): void {
    for (let i = 0; i < 22; i++) {
      const a = -Math.PI * 0.15 - this.rnd() * Math.PI * 0.7;
      const sp = 2.2 + this.rnd() * 5;
      this.spawn(x + (this.rnd() - 0.5) * 18 * RENDER_SCALE, y, Math.cos(a) * sp, Math.sin(a) * sp,
        16 + Math.floor(this.rnd() * 12), 2 + this.rnd() * 3, i % 4 === 0 ? 0xffe066 : i % 2 ? 0xff6b35 : 0xc1121f, 0.22, i % 2 === 0);
    }
    this.spawn(x, y, 0, 0, 5, 7, 0xff9f1c);
    this.spawn(x, y, 0, 0, 3, 3, 0xffffff);
  }

  /** 施法时身上往上冒的岩浆火星 */
  castAura(x: number, y: number): void {
    for (let i = 0; i < 4; i++) {
      this.spawn(x + (this.rnd() - 0.5) * 28 * RENDER_SCALE, y - this.rnd() * 20 * RENDER_SCALE, (this.rnd() - 0.5) * 0.7, -1.4 - this.rnd() * 1.2,
        14 + Math.floor(this.rnd() * 8), 0.65 + this.rnd() * 0.65, this.rnd() > 0.4 ? 0xff6b35 : 0xffd60a, -0.02);
    }
  }

  /** The decisive point emits a small spray, biased towards travel and away from the floor. */
  koBurst(x: number, y: number, color = 0xffd60a, dir: 1 | -1 = 1): void {
    for (let i = 0; i < 19; i++) {
      const a = (i + this.rnd()) * 2 * Math.PI / 19;
      const sp = 2.5 + this.rnd() * 5.5;
      this.spawn(x, y, Math.cos(a) * sp + dir * 1.85, Math.sin(a) * sp - 1.9,
        15 + Math.floor(this.rnd() * 16), 0.75 + this.rnd() * 1.4, i % 3 ? color : 0xfff6df, 0.18, true);
    }
  }

  tick(): void {
    // Compact in place, preserving the drawing order of overlapping embers.
    let kept = 0;
    for (let i = 0; i < this.active; i++) {
      const p = this.pool[i]!;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      if (--p.life <= 0) { p.alive = false; continue; }
      if (kept !== i) {
        this.pool[i] = this.pool[kept]!;
        this.pool[kept] = p;
      }
      kept++;
    }
    this.active = kept;
  }

  /** Reproject existing particles when the fight camera moves; local travel is unchanged. */
  shiftCamera(dx: number): void {
    for (let i = 0; i < this.active; i++) this.pool[i]!.x += dx;
  }

  draw(): void {
    this.gfx.clear();
    this.floor.clear();
    for (let i = 0; i < this.active; i++) {
      const p = this.pool[i]!;
      const t = p.life / p.maxLife;
      if (p.streak) {
        // Never draw a tail back through the point of contact before a spark has travelled.
        const age = p.maxLife - p.life;
        if (!age) continue;
        const length = Math.min(age, 2.3);
        const dx = p.vx * length, dy = (p.vy - (length + 1) * p.gravity * 0.5) * length;
        const k = p.size * 0.44 * (0.45 + 0.55 * t) / Math.max(0.1, Math.sqrt(dx * dx + dy * dy));
        this.gfx.fillStyle(p.color, t).fillTriangle(p.x - dx, p.y - dy, p.x - dy * k, p.y + dx * k, p.x + dy * k, p.y - dx * k);
      } else {
        const g = !p.gravity && p.vx === 0 && p.vy === 0 ? this.floor : this.gfx;
        g.fillStyle(p.color, t * 0.9).fillCircle(p.x, p.y, p.size * (0.5 + t * 0.5));
      }
    }
  }

  clear(): void {
    for (let i = 0; i < this.active; i++) this.pool[i]!.alive = false;
    this.active = 0;
    this.seed = 12345;
    this.floor.clear();
    this.gfx.clear();
  }
}
