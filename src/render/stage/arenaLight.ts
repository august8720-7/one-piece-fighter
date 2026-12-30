import type Phaser from 'phaser';
import { ui } from '../screen';
import type { PaintedArena } from './arenaTuning';

interface Glow {
  x: number;
  y: number;
  width: number;
  height: number;
  tint: number;
  base: number;
  amplitude: number;
  period: number;
  travel?: number;
  rise?: number;
  angle?: number;
  phase?: number;
}

// Sampled along the green edge of the painted curtain. Nearby shafts brighten in
// sequence, sharing the same falloff texture as the harbour lamps.
const curtain = [81, 96, 99, 118, 149, 161, 172, 134, 146, 153, 138, 165, 161, 161, 142, 134, 118, 99, 87, 113, 105, 81, 71];
const rays: readonly Glow[] = curtain.map((y, i) => ({
  x: 60 + i * 40, y: y - 16, width: 24 + (i * 17 % 34), height: 68 + (i * 29 % 87),
  tint: i % 4 ? 0x6ff8ca : 0x73defc, base: 0.09, amplitude: 0.086, period: 7.8,
  phase: -i * 0.63, rise: 4 + (i % 4), travel: 12 + i % 5, angle: (i - 11) * 0.94,
}));

// Anchors read from the six 960 × 540 compositions after the fixed overscan.
// All luminance changes stay behind the actors. No full-screen white flashes.
const LIGHTS: Readonly<Record<PaintedArena, readonly Glow[]>> = {
  jetty: [
    { x: 398, y: 302, width: 342, height: 46, tint: 0x9aeadd, base: 0.12, amplitude: 0.035, period: 9, travel: 119 },
    { x: 510, y: 341, width: 430, height: 17, tint: 0x65d8cc, base: 0.11, amplitude: 0.035, period: 12, travel: 145 },
  ],
  belfry: [
    { x: 429, y: 224, width: 590, height: 112, tint: 0xffdeae, base: 0.19, amplitude: 0.04, period: 32, travel: 156, rise: 8 },
    { x: 637, y: 302, width: 584, height: 76, tint: 0xffefde, base: 0.16, amplitude: 0.04, period: 19, travel: 107, rise: 13 },
    { x: 264, y: 328, width: 234, height: 47, tint: 0xe0d7d5, base: 0.2, amplitude: 0.04, period: 14, travel: 64, rise: 5 },
    { x: 532, y: 272, width: 734, height: 96, tint: 0xffe3c2, base: 0.13, amplitude: 0.08, period: 23, travel: 172, rise: 14, angle: -4 },
    { x: 356, y: 290, width: 486, height: 74, tint: 0xc6d2ed, base: 0.15, amplitude: 0.08, period: 27, travel: 143, rise: 16, angle: 4 },
  ],
  maple: [
    { x: 302, y: 115, width: 520, height: 195, tint: 0xffbb73, base: 0.16, amplitude: 0.045, period: 18, travel: 23 },
    { x: 131, y: 394, width: 230, height: 51, tint: 0xffb565, base: 0.18, amplitude: 0.05, period: 6.3, travel: 11, angle: -9 },
    { x: 802, y: 372, width: 194, height: 39, tint: 0xff9256, base: 0.15, amplitude: 0.03, period: 5.7, travel: 7, angle: -6 },
  ],
  aurora: [
    { x: 249, y: 102, width: 259, height: 87, tint: 0x61eabe, base: 0.24, amplitude: 0.12, period: 8, travel: 35, angle: 16 },
    { x: 455, y: 137, width: 311, height: 66, tint: 0x4ebfc9, base: 0.22, amplitude: 0.09, period: 12, travel: 58, rise: 13, angle: 5 },
    { x: 722, y: 111, width: 288, height: 85, tint: 0x73fcd8, base: 0.21, amplitude: 0.1, period: 11, travel: 60, angle: -17 },
    { x: 901, y: 232, width: 47, height: 59, tint: 0xffcf75, base: 0.23, amplitude: 0.06, period: 3.2 },
    ...rays,
  ],
  forge: [
    { x: 946, y: 284, width: 206, height: 170, tint: 0xff6d23, base: 0.25, amplitude: 0.08, period: 2.3 },
    { x: 895, y: 368, width: 294, height: 61, tint: 0xf57937, base: 0.23, amplitude: 0.09, period: 2.3, phase: 0, angle: -6 },
    { x: 517, y: 129, width: 153, height: 60, tint: 0xeb653a, base: 0.22, amplitude: 0.09, period: 7 },
    { x: 956, y: 279, width: 89, height: 50, tint: 0xffb342, base: 0.27, amplitude: 0.09, period: 0.79, rise: 2 },
    { x: 865, y: 414, width: 249, height: 25, tint: 0xff7c34, base: 0.13, amplitude: 0.05, period: 2.3, phase: 0, angle: -7 },
  ],
  tempest: [
    { x: 208, y: 314, width: 422, height: 100, tint: 0xd9e8f2, base: 0.16, amplitude: 0.05, period: 5, travel: 36, rise: 12 },
    { x: 898, y: 143, width: 60, height: 62, tint: 0xffdd90, base: 0.29, amplitude: 0.2, period: 6.5 },
    { x: 679, y: 330, width: 415, height: 42, tint: 0xadcada, base: 0.16, amplitude: 0.04, period: 9, travel: 79 },
  ],
};

const SOFT = 'opf-arena-light';
const SHADOW = 'opf-contact-shadow';
const TAU = 2 * Math.PI;

/** One small neutral falloff texture shared across all rounds, independent of the painting. */
function prepareLight(scene: Phaser.Scene, key = SOFT): boolean {
  if (scene.textures.exists(key)) return true;
  if (!scene.textures.createCanvas) return false;
  const texture = scene.textures.createCanvas(key, 128, 128);
  if (!texture) return false;
  const ctx = texture.getContext();
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  const rgb = key === SHADOW ? '#040b18' : '#ffffff';
  gradient.addColorStop(0, rgb + 'ff');
  gradient.addColorStop(0.25, rgb + 'bb');
  gradient.addColorStop(0.55, rgb + '4d');
  gradient.addColorStop(0.85, rgb + '06');
  gradient.addColorStop(1, rgb + '00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  texture.refresh();
  return true;
}

/** Separate colour baked into the same ramp so Canvas and WebGL agree even without tint. */
export function softShadow(scene: Phaser.Scene) {
  return prepareLight(scene, SHADOW) ? scene.add.image(0, 0, SHADOW).setDepth(2) : null;
}

export function duelGlow(scene: Phaser.Scene) {
  return prepareLight(scene) ? scene.add.image(0,0,SOFT).setDepth(5).setBlendMode('ADD').setVisible(false) : null;
}

export function lightFor(scene: Phaser.Scene, arena: PaintedArena) {
  const specs = LIGHTS[arena];
  const sprites = prepareLight(scene) ? specs.map(spec => scene.add.image(ui(spec.x), ui(spec.y), SOFT)
    .setDisplaySize(ui(spec.width), ui(spec.height)).setTint(spec.tint).setAlpha(spec.base)
    .setDepth(-14).setAngle(spec.angle ?? 0)) : [];
  return (frame: number, reduced: boolean, dx: number, dy: number, scale = 1): void => {
    for (let i = 0; i < sprites.length; i++) {
      const s = specs[i]!;
      const angle = TAU * frame / (60 * s.period) + (s.phase ?? i * 1.97);
      const wave = reduced ? 0 : Math.sin(angle);
      const glow = reduced ? 0 : (0.7 * wave + 0.3 * Math.cos(2 * angle));
      sprites[i]!.setPosition(dx + ui((s.x + wave * (s.travel ?? 0))*scale),
        dy + ui((s.y + (reduced ? 0 : Math.cos(angle) * (s.rise ?? 0)))*scale))
        .setDisplaySize(ui(s.width*scale),ui(s.height*scale)).setAlpha(s.base + s.amplitude * glow);
    }
  };
}
