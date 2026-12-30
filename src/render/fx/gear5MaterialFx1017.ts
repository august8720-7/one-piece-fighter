import type Phaser from 'phaser';
import type { AttachmentPoint } from '../animations';

export type Gear5Material = 'fire' | 'wind';

export interface FireMaterialPalette { outer: number; flame: number; alternateFlame: number; core: number }
export const GEAR5_FIRE_PALETTE: Readonly<FireMaterialPalette> = {
  outer: 0xff5c20, flame: 0xff7e24, alternateFlame: 0xffcc53, core: 0xffef9b,
};

/** Material only: never selects a limb texture or changes combat geometry. */
export function gear5MaterialFor(characterId: string, form: 'gear5' | null, moveId: string | null,
  state: string, active: boolean): Gear5Material | null {
  if (characterId !== 'luffy' || form !== 'gear5' || state !== 'attack' || !active) return null;
  if (moveId === 'ult_red_hawk') return 'fire';
  if (moveId === 'sp_storm') return 'wind';
  return null;
}

/** Points and scale are in the same pre-camera Phaser layer pixels as the real sprite. */
export function drawGear5Material(graphics: Phaser.GameObjects.Graphics, kind: Gear5Material,
  palm: AttachmentPoint, wrist: AttachmentPoint, age: number, facing: number, scale: number,
  palette: Readonly<FireMaterialPalette> = GEAR5_FIRE_PALETTE): void {
  const distance = Math.hypot(palm.x - wrist.x, palm.y - wrist.y);
  const dx = distance > 0.01 ? (palm.x - wrist.x) / distance : facing;
  const dy = distance > 0.01 ? (palm.y - wrist.y) / distance : 0;
  // Keep the turbulent edge on the same vertical side after a left/right reflection.
  const nx = -dy * facing, ny = dx * facing;
  const radius = Math.max(3, Math.min(5.5, distance / scale * 1.3)) * scale;
  if (kind === 'wind') {
    graphics.lineStyle(0.65 * scale, 0xc3f5ff, 0.74);
    graphics.strokeEllipse(palm.x, palm.y, radius * 2.7, radius * 1.65);
    for (let i = -1; i <= 1; i++) {
      const drift = ((age + i + 4) % 4) * 0.6 * scale;
      const x = palm.x - dx * (radius + drift) + nx * i * radius * 0.65;
      const y = palm.y - dy * (radius + drift) + ny * i * radius * 0.65;
      graphics.lineBetween(x, y, x - dx * 7 * scale, y - dy * 7 * scale);
    }
    return;
  }
  // Wrap five curved tongues around the actual shoe or fist. Buoyancy acts upward
  // independently of the attack direction. The tips flicker out of phase.
  graphics.fillStyle(palette.outer, 0.11);
  for (let j = 0; j < 4; j++) {
    const a = 1.47 - j * 0.22;
    graphics.fillEllipse(palm.x - dx * radius * 0.45, palm.y - dy * radius * 0.45, radius * 2.55 * a, radius * 1.94 * a);
  }
  for (let i = -2; i <= 2; i++) {
    const phase = age * 0.45 + i * 2.23;
    const half = radius * (0.41 - Math.abs(i) * 0.046);
    const tail = (21 - Math.abs(i) * 4.9) * scale * (1 + 0.18 * Math.sin(phase));
    const offset = i * radius * 0.31;
    const x = palm.x + nx * offset, y = palm.y + ny * offset;
    const curl = radius * (Math.sin(phase - 1.9) * 0.74 + i * 0.1);
    const tx = x - dx * tail + nx * curl, ty = y - dy * tail + ny * curl - 0.37 * tail;
    graphics.fillStyle(i % 2 === 0 ? palette.flame : palette.alternateFlame, 0.75);
    graphics.beginPath();
    for (let n = 0; n <= 12; n++) {
      const t = 1 - Math.abs(6 - n) / 6;
      const k = (n < 6 ? 1 : -1) * half * (1 - t) * (1 + 0.32 * Math.sin(t * 8));
      const bend = k + curl * t + Math.sin(phase - t * 6) * radius * t * (1 - t);
      const bx = x - dx * t * tail + nx * bend, by = y - dy * t * tail + ny * bend - 0.37 * tail * t * t;
      if (n === 0) graphics.moveTo(bx, by);
      else graphics.lineTo(bx, by);
    }
    graphics.lineTo(x + dx * radius * 0.6, y + dy * radius * 0.6).closePath().fillPath();
    // Small detached sparks follow the tip rather than producing a second focal point.
    const gap = (0.14 + 0.09 * Math.cos(phase)) * tail, size = radius * 0.095;
    const ex = tx - dx * gap, ey = ty - dy * gap - gap * 0.76;
    graphics.fillTriangle(ex - nx * size, ey - ny * size, ex + nx * size, ey + ny * size,
      ex - dx * size * 4, ey - dy * size * 4 - size * 3);
  }
  graphics.fillStyle(palette.core, 0.76);
  graphics.fillCircle(palm.x, palm.y, radius * 0.35);
  graphics.beginPath().moveTo(palm.x - nx * radius * 0.29, palm.y - ny * radius * 0.29)
    .lineTo(palm.x - dx * radius * 1.85, palm.y - dy * radius * 1.85 - radius * 0.29)
    .lineTo(palm.x + nx * radius * 0.34, palm.y + ny * radius * 0.34).closePath().fillPath();
}
