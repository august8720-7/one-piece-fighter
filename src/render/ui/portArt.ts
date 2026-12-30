import Phaser from 'phaser';
import { characters } from '@characters/index';
import { interfaceFrame } from '../assets';
import { SCREEN_H, SCREEN_W, ui, font } from '../screen';
import { UI } from './MenuList';
import { softShadow } from '../stage/arenaLight';
import harborUrl from '../../../assets-src/harbor-dusk-1213.webp?url';

export const PORT = { gold: 0xffce70, amber: '#ffcf75', cream: '#fff5dc', muted: '#b5c9d6', ink: 0x071929, night: '#081c2d' };
const backdrop = UI.harborKey;
export function loadPortArt(scene: Phaser.Scene): void {
  if (!scene.textures.exists(backdrop)) scene.load.image(backdrop, harborUrl);
}

export function portText(scene: Phaser.Scene, x: number, y: number, value: string, size: number,
  color: string = PORT.cream, align = 0, family = UI.font, bold = false) {
  return scene.add.text(ui(x), ui(y), value, {
    fontFamily: family, fontSize: font(size), color, fontStyle: bold ? 'bold' : 'normal',
  }).setOrigin(align, 0.5).setDepth(5);
}

export function harbor(scene: Phaser.Scene, shade = 0.18, lift = 0): Phaser.GameObjects.Graphics {
  scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, PORT.ink).setOrigin(0);
  if (scene.textures.exists(backdrop)) scene.add.image(0, -ui(lift), backdrop).setOrigin(0).setDisplaySize(SCREEN_W, SCREEN_H);
  else if (scene.textures.exists('marineford-backdrop')) scene.add.image(0, 0, 'marineford-backdrop').setOrigin(0).setDisplaySize(SCREEN_W, SCREEN_H);
  const g = scene.add.graphics().setDepth(1);
  g.fillStyle(0x041629, shade).fillRect(0, 0, SCREEN_W, SCREEN_H);
  // Soft sidelight across the original still. Banded blending works in both Canvas and WebGL.
  for (let i = 0; i < 72; i++) {
    const left = ui(7 * i);
    g.fillStyle(0x031425, 0.68 * (1 - i / 72)).fillRect(left, 0, ui(7), SCREEN_H);
    g.fillStyle(0x031425, 0.9 * (1 - i / 72) ** 2).fillRect(0, SCREEN_H - ui((i + 1) * 2), SCREEN_W, ui(2));
  }
  return g;
}

export function compass(g: Phaser.GameObjects.Graphics, cx: number, cy: number, radius: number, alpha = 1): void {
  const x = ui(cx), y = ui(cy), r = ui(radius);
  g.lineStyle(ui(1), PORT.gold, alpha * 0.65).strokeCircle(x, y, r * 0.82);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI * 0.25;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const len = i % 2 ? r * 0.53 : r;
    g.fillStyle(PORT.gold, alpha).fillTriangle(x + dx * len, y + dy * len, x, y, x - dy * r * 0.17, y + dx * r * 0.17);
    g.fillStyle(PORT.gold, alpha * 0.46).fillTriangle(x + dx * len, y + dy * len, x, y, x + dy * r * 0.17, y - dx * r * 0.17);
  }
}

/** Geometry instead of a glyph, so a star never depends on the installed fonts. */
export function star(g: Phaser.GameObjects.Graphics, cx: number, cy: number, radius: number, filled: boolean, color: number = PORT.gold): void {
  const points: Phaser.Geom.Point[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5, r = ui(i % 2 ? radius * 0.46 : radius);
    points.push(new Phaser.Geom.Point(ui(cx) + Math.cos(angle) * r, ui(cy) + Math.sin(angle) * r));
  }
  if (filled) g.fillStyle(color, 1).fillPoints(points, true);
  else g.lineStyle(ui(1), 0x7f97a7, 0.9).strokePoints(points, true, true);
}

export function heroArt(scene: Phaser.Scene, id: string, x: number, floor: number, maxW: number, maxH: number, flip = false) {
  const asset = interfaceFrame(scene, id, 'body');
  if (!asset) return;
  const art = scene.add.image(ui(x), ui(floor), asset.key, asset.frame).setDepth(3).setOrigin(0.5, 1).setFlipX(flip);
  art.setScale(Math.min(ui(maxW) / art.width, ui(maxH) / art.height));
  const span = Math.min(maxW, art.displayWidth / ui(1));
  const shade = softShadow(scene)?.setPosition(ui(x), ui(floor - 3)).setDisplaySize(ui(span * 1.6), ui(maxH * 0.13)).setAlpha(0.74);
  return (visible: boolean) => { art.setVisible(visible); shade?.setVisible(visible); };
}

export function portButton(scene: Phaser.Scene, x: number, y: number, w: number, label: string, key: string,
  action: () => void, primary = true) {
  const height = primary ? 46 : 38;
  const bg = scene.add.graphics().setDepth(4);
  const points = [[x + 12, y - height / 2], [x + w, y - height / 2], [x + w - 12, y + height / 2], [x, y + height / 2]]
    .map(([px, py]) => new Phaser.Geom.Point(ui(px!), ui(py!)));
  let selected = primary, hover = false;
  const draw = () => {
    bg.clear().fillStyle(selected ? hover ? 0xffe1a1 : PORT.gold : hover ? 0x21425b : 0x0d263b, selected ? 1 : 0.94).fillPoints(points, true);
    if (!selected) bg.lineStyle(ui(1), 0x7da8bf, hover ? 1 : 0.6).strokePoints(points, true);
  };
  draw();
  const text = portText(scene, x + 25, y - 1, label, primary ? 19 : 15, primary ? PORT.night : PORT.cream, 0, UI.font, true);
  const hint = portText(scene, x + w - 25, y, key, 12, primary ? '#63471d' : PORT.muted, 1, UI.mono, true);
  const hit = scene.add.rectangle(ui(x + w / 2), ui(y), ui(w - 4), ui(height), 0, 0.001).setDepth(7).setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => { hover = true; draw(); }).on('pointerout', () => { hover = false; draw(); }).on('pointerdown', action);
  return {
    hint,
    select(next: boolean): void {
      if (selected === next) return;
      selected = next;
      text.setColor(selected ? PORT.night : PORT.cream);
      hint.setColor(selected ? '#63471d' : PORT.muted);
      draw();
    },
  };
}

export function routeStrip(scene: Phaser.Scene, foes: readonly string[], wins: number, x: number, y: number, spacing: number, failed = false,
  marks?: readonly number[], preview = false) {
  const g = scene.add.graphics().setDepth(4);
  const size = Math.min(42, spacing - 9);
  foes.forEach((id, i) => {
    const cx = x + spacing * i, done = i < wins, next = i === wins;
    const border = done ? 0x77d8bc : next ? failed ? 0xff796f : preview ? 0x74d5de : PORT.gold : 0x607687;
    if (i > 0) g.lineStyle(ui(1), border, 0.9).lineBetween(ui(cx - spacing + size / 2), ui(y), ui(cx - size / 2), ui(y));
    g.fillStyle(0x0b2135, 0.94).fillCircle(ui(cx), ui(y), ui(size / 2));
    const avatar = interfaceFrame(scene, id, 'portrait');
    if (avatar) {
      const face = scene.add.image(ui(cx), ui(y), avatar.key, avatar.frame).setDepth(5);
      face.setScale(ui(size * 0.79) / Math.max(face.width, face.height)).setAlpha(done ? 0.43 : next ? 1 : 0.76);
    }
    g.lineStyle(ui(next ? 2 : 1), border, 1).strokeCircle(ui(cx), ui(y), ui(size / 2));
    portText(scene, cx, y + size / 2 + 12, done ? '✓' : characters[id]!.name, done ? 14 : 10,
      done ? '#77d8bc' : next ? failed ? '#ff9487' : preview ? '#9fe5eb' : PORT.amber : PORT.muted, 0.5, UI.font, next);
    // Collected stars of each bout: win, arena goal, pace.
    if (marks) for (let bit = 0; bit < 3; bit++) star(g, cx + (bit - 1) * 9, y + size / 2 + 26, 3.8, (((marks[i] ?? 0) >> bit) & 1) === 1);
  });
}
