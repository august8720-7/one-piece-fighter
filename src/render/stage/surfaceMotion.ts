import type Phaser from 'phaser';
import { hash01 } from '../fx/impactFeel';

type Brush = Phaser.GameObjects.Graphics;
const TAU = Math.PI * 2;

// Coordinates measured on the 960 × 540 stage after overscan. A finite lifetime lets
// a highlight disappear before the next facet is assigned, without a repeating lattice.
export function paintWater(g: Brush, frame: number): void {
  const time = frame / 60;
  for (let i = 0; i < 53; i++) {
    const period = 80 + (i * 31 % 73);
    const step = frame + Math.floor(period * hash01(92, i));
    const seed = Math.floor(step / period) * 53 + i;
    const phase = (step % period) / period;
    const depth = hash01(seed, 11);
    const x = 194 + hash01(seed, 29) * 550 + (phase - 0.5) * (6 + depth * 21);
    const y = 264 + 79 * depth + 1.2 * Math.sin(0.053 * x + time * 1.6 + depth * 8);
    const wave = 0.5 + 0.32 * Math.sin(0.047 * x + 0.28 * y - time * 2)
      + 0.18 * Math.sin(0.089 * x - 0.61 * y + time * 2.8);
    const alpha = Math.sin(Math.PI * phase) ** 2 * (0.07 + 0.45 * wave * wave);
    if (alpha < 0.016) continue;
    const span = (2.8 + 9 * depth) * (0.62 + hash01(seed, 13) * 0.54 + 0.25 * wave);
    const height = 0.65 + 0.94 * depth;
    const skew = (hash01(seed, 14) - 0.5) * span;
    g.fillStyle(0xbdf9f1, alpha).fillTriangle(x - span, y, x + skew, y - height, x + span, y - 0.35);
    if (depth > 0.32) {
      const drift = span * (0.6 + wave * 0.47);
      g.fillStyle(0x074667, alpha * 0.62).fillTriangle(x - span * 0.65, y + height,
        x - skew, y + 2.2 * height, x + span * 0.74, y + height);
      g.fillStyle(0xfff8dd, alpha * 0.85).fillTriangle(x + skew, y + 3.3, x + drift, y + 2.4, x + drift + 3, y + 3.2);
    }
  }
}

// The distant wet haze is part of the painting. These closer drops strike a definite
// point on the stone. The two tiny jets share the point and fall back to the same level.
export function paintRain(g: Brush, frame: number): void {
  const time = frame / 60;
  for (let i = 0; i < 24; i++) {
    const period = 40 + (i * 7 % 13);
    const step = frame + Math.floor((i + hash01(i, 13)) * period / 24);
    const seed = Math.floor(step / period) * 24 + i;
    const age = (step % period) - 30;
    const depth = hash01(seed, 26);
    const x = 17 + hash01(seed, 81) * 895;
    const floor = 361 + depth * 93;
    const speed = 8.8 + 3.4 * depth;
    const slope = 0.48 + 0.037 * Math.sin(time * 1.8 + x / 400);
    const opacity = (0.13 + depth * 0.15) * (x < 205 || x > 755 ? 1 : 0.72);
    if (age < 0) {
      const px = x - age * speed * slope, py = floor + age * speed;
      if (px >= 972) continue;
      const length = Math.min(16 + depth * 9, speed * (30 + age));
      g.fillStyle(0xc1d8e9, opacity * Math.min(1, (30 + age) / 5)).fillTriangle(
        px, py, px + 0.93 + 0.7 * depth, py, px + slope * length, py - length);
    } else if (age < 10) {
      const t = age / 10;
      const lift = t * (1 - t) * (11 + depth * 18);
      const span = (3 + depth * 6) * t;
      const alpha = (1 - t) * opacity;
      g.fillStyle(0xe1f5ff, alpha * 1.4).fillTriangle(x - span - 1, floor, x, floor - 0.9, x + span + 1, floor);
      if (age < 8) {
        g.lineStyle(0.84 + depth * 0.6, 0xcce7fa, alpha * 1.7);
        g.lineBetween(x - span, floor - lift, x - 0.7 * span, floor - lift * 0.63);
        g.lineBetween(x + 0.46 * span, floor - lift * 0.69, x + 0.31 * span, floor - lift * 0.44);
      }
    }
  }
}

/** Skitter across the stone, losing height and horizontal velocity after contact. */
export function paintDriftingLeaves(g: Brush, frame: number): void {
  for (let i = 0; i < 6; i++) {
    const period = 324 + i * 13;
    const step = frame + Math.floor((i + 0.32) * period / 6);
    const age = step % period;
    const seed = Math.floor(step / period) * 6 + i;
    const landing = 210 + 40 * hash01(seed, 31);
    const t = Math.min(age / landing, 1), rest = Math.max(0, age - landing);
    const phase = hash01(seed, 24) * TAU;
    const side = i % 3 === 0;
    const floor = 368 + 63 * hash01(seed, 47);
    const startX = (side ? 62 : 729) + hash01(seed, 17) * 169;
    const startY = 78 + hash01(seed, 8) * 53;
    const swing = t * 11 + phase;
    const ease = Math.exp(-rest * 0.078);
    const x = startX - (side ? 42 : 143) * t + 22 * Math.sin(swing) - 24 * (1 - ease);
    if (x < -12) continue;
    const y = startY + (floor - startY) * t + 6 * Math.sin(swing * 2) * (1 - t)
      - 8 * Math.abs(Math.sin(rest * 0.2)) * ease;
    const angle = (0.69 * Math.cos(swing) + 0.4 * Math.sin(phase)) * ease;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const length = 3.7 + 2.7 * hash01(seed, 19);
    const width = length * (0.22 + 0.47 * (0.5 + 0.5 * Math.cos(1.7 * swing)) * ease);
    const alpha = (side ? 0.8 : 0.61) * Math.min(1, age / 26, (period - age) / 60);
    if (floor - y < 22) {
      g.fillStyle(0x491d24, alpha * 0.44 * (1 - (floor - y) / 22)).fillEllipse(x, floor + 0.5, length * 2.3, 2);
    }
    g.fillStyle(i % 2 ? 0xd64422 : 0xea8025, alpha);
    g.fillTriangle(x + dx * length, y + dy * length, x - dx * length, y - dy * length, x + dy * width, y - dx * width);
    g.fillTriangle(x + dx * length, y + dy * length, x - dx * length, y - dy * length, x - dy * width, y + dx * width);
    g.lineStyle(0.72, 0xffb251, alpha).lineBetween(x + dx * length, y + dy * length, x - dx * length * 0.9, y - dy * length * 0.9);
  }
}
