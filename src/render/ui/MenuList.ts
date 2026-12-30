import type Phaser from 'phaser';
import { Btn, type InputFrame } from '@core/index';
import { sfx } from '../../audio/Sfx';
import { ui, font } from '../screen';
import { readPresentation } from '../presentation';

export interface MenuItem {
  label: string;
  value?: string;
  /** 灰显不可选 */
  disabled?: boolean;
}

export type MenuAction = 'select' | 'back' | 'left' | 'right' | null;

export const UI = {
  harborKey: 'port-dusk-1213',
  font: '"Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", Arial, sans-serif',
  display: 'Impact, "Arial Black", "Microsoft YaHei UI", sans-serif',
  mono: 'Consolas, "Cascadia Mono", "Microsoft YaHei", monospace',
  title: '#ffcd55',
  text: '#f4efe4',
  dim: '#a9bfce',
  accent: '#ffba5e',
  p1: '#ff6571',
  p2: '#62d9f3',
  panel: 0x0b1220,
};

/**
 * 纵向菜单：上下移动光标，A / Start 确认，B 返回，左右交给调用方处理。
 * 两名玩家的输入都能操作（谁按都行）。
 */
export class MenuList {
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly values: Phaser.GameObjects.Text[] = [];
  private readonly cursor: Phaser.GameObjects.Text;
  private pending: MenuAction = null;
  index = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    private readonly y: number,
    private items: MenuItem[],
    private readonly lineH = 16,
    fontSize = '11px',
    depth = 5,
    rowWidth = 0,
    valueOffset = 0,
  ) {
    this.lineH = ui(lineH);
    fontSize = font(fontSize);
    this.cursor = scene.add.text(x - ui(22), y, '▶', { fontFamily: UI.font, fontSize, color: UI.accent }).setDepth(depth);
    items.forEach((it, i) => {
      const t = scene.add
        .text(x, y + i * this.lineH, it.label, { fontFamily: UI.font, fontSize, color: it.disabled ? UI.dim : UI.text })
        .setDepth(depth);
      if (rowWidth) {
        t.setFixedSize(ui(rowWidth), this.lineH - ui(1));
        t.on('pointerover', () => {
          if (!this.items[i]?.disabled && !this.pending) { this.index = i; this.refresh(); }
        });
      }
      if (valueOffset) {
        const value = scene.add.text(x + ui(valueOffset), y + i * this.lineH, it.value ?? '', {
          fontFamily: UI.mono, fontSize, color: UI.dim,
        }).setOrigin(1, 0).setDepth(depth);
        this.values.push(value);
      }
      this.hook(t, i);
      this.texts.push(t);
    });
    this.refresh();
  }

  private hook(text: Phaser.GameObjects.Text, i: number): void {
    text.setInteractive({ useHandCursor: true });
    text.on('pointerdown', () => {
      if (this.items[i]?.disabled) return;
      this.index = i;
      this.pending = 'select';
      this.refresh();
    });
  }

  /** Match the full selection band, including the cursor. Other menus retain their existing hit areas. */
  alignPointerRows(): void {
    for (const text of this.texts) {
      const input = text.input;
      if (!input) continue;
      // setInteractive() already installed a rectangle on the text.
      input.hitArea.setTo(-ui(26), -ui(7), text.width + ui(30), this.lineH);
      input.customHitArea = true;
    }
  }

  setItems(items: MenuItem[]): void {
    this.items = items;
    items.forEach((it, i) => {
      this.texts[i]?.setText(it.label);
      this.values[i]?.setText(it.value ?? '');
    });
    this.refresh();
  }

  setLabel(i: number, label: string): void {
    this.items[i]!.label = label;
    this.texts[i]?.setText(label);
  }

  setVisible(v: boolean): void {
    this.cursor.setVisible(v);
    for (const t of this.texts) t.setVisible(v);
    for (const t of this.values) t.setVisible(v);
  }

  /** 每逻辑帧调用；返回动作 */
  update(edges: InputFrame): MenuAction {
    if (this.pending) {
      const a = this.pending;
      this.pending = null;
      if (a === 'select') sfx().play('menu_confirm');
      return a;
    }
    const e = edges.p1 | edges.p2;
    if (e & Btn.Up) this.move(-1);
    if (e & Btn.Down) this.move(1);
    if (e & (Btn.Up | Btn.Down)) { sfx().play('menu_move'); this.refresh(); }
    if (e & (Btn.A | Btn.Start)) {
      if (this.items[this.index]?.disabled) return null;
      sfx().play('menu_confirm');
      return 'select';
    }
    if (e & Btn.B) {
      sfx().play('menu_move');
      return 'back';
    }
    if (e & Btn.Left) return 'left';
    if (e & Btn.Right) return 'right';
    return null;
  }

  private move(dir: number): void {
    const n = this.items.length;
    for (let k = 0; k < n; k++) {
      this.index = (this.index + dir + n) % n;
      if (!this.items[this.index]!.disabled) break;
    }
  }

  private refresh(): void {
    this.cursor.setY(this.y + this.index * this.lineH);
    this.texts.forEach((t, i) => {
      const it = this.items[i]!;
      const color = it.disabled ? UI.dim : i === this.index ? UI.title : UI.text;
      if (t.style.color !== color) t.setColor(color);
      const value = this.values[i];
      const valueColor = i === this.index ? UI.title : UI.dim;
      if (value && value.style.color !== valueColor) value.setColor(valueColor);
    });
  }

  destroy(): void {
    this.cursor.destroy();
    for (const t of this.texts) t.destroy();
    for (const t of this.values) t.destroy();
  }
}

/** 通用背景板 + 标题：顶上战争黄昏色，不依赖外网字体 */
export function drawPanel(scene: Phaser.Scene, title: string, subtitle = ''): void {
  const { width, height } = scene.scale;
  const g = scene.add.graphics();
  const anime = readPresentation(scene.registry).art === 'anime';
  if (anime) {
    g.fillStyle(0x051425).fillRect(0, 0, width, height);
    const key = scene.textures.exists(UI.harborKey) ? UI.harborKey : 'marineford-backdrop';
    if (scene.textures.exists(key)) {
      scene.add.image(width / 2, height / 2, key).setDisplaySize(width, height).setAlpha(0.35);
    }
    const shade = scene.add.graphics();
    shade.fillStyle(0x031527, 0.53).fillRect(0, 0, width, ui(92));
    shade.fillStyle(0xffcf75, 0.74).fillRect(width / 2 - ui(48), ui(91), ui(96), ui(2));
    shade.fillStyle(0x021222, 0.51).fillRect(0, height - ui(78), width, ui(78));
  } else {
    const bands = [0x141018, 0x1e1520, 0x2c1a24, 0x4a2430, 0x6a322c, 0x7a3a28];
    const bh = height / bands.length;
    bands.forEach((c, i) => g.fillStyle(c, 1).fillRect(0, i * bh, width, bh + 1));
    g.fillStyle(0xffb703, 0.28).fillCircle(width * 0.78, height * 0.4, ui(56));
    g.fillStyle(0xffd60a, 0.1).fillCircle(width * 0.78, height * 0.4, ui(110));
    g.fillStyle(0x2f4858, 0.35).fillRect(0, height * 0.72, width, height * 0.28);
    g.fillStyle(0xc9a227, 1).fillRect(0, 0, width, ui(5));
    g.fillStyle(0x5c3d24, 1).fillRect(0, ui(5), width, ui(2));
    g.fillStyle(0xc9a227, 1).fillRect(0, height - ui(5), width, ui(5));
    g.fillStyle(0x5c3d24, 1).fillRect(0, height - ui(7), width, ui(2));
  }
  if (title) {
    scene.add
      .text(width / 2, ui(anime ? 13 : 24), title, { fontFamily: UI.display, fontSize: font(anime ? 32 : 36), color: UI.text, fontStyle: 'bold' })
      .setOrigin(0.5, 0)
      .setStroke('#07101c', ui(4));
  }
  if (subtitle) {
    scene.add.text(width / 2, ui(anime ? 62 : 72), subtitle, { fontFamily: UI.font, fontSize: font(13), color: anime ? '#d4e3ed' : UI.dim }).setOrigin(0.5, 0);
  }
}
