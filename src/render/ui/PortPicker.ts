import type Phaser from 'phaser';
import { Btn, type InputFrame } from '@core/index';
import { characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { keyLabel } from '@input/keymap';
import { sfx } from '../../audio/Sfx';
import { interfaceFrame } from '../assets';
import { ui } from '../screen';
import { UI } from './MenuList';
import { fighterBrief } from './fighterBrief';
import { portStart, PORT_PICKS, portRecords } from './portFlow';
import { formatTime, type Run } from './portRun';
import { compass, harbor, heroArt, portButton, portText, PORT, routeStrip } from './portArt';

export class PortPicker {
  private selected: number;
  private done = false;
  private readonly cards: Phaser.GameObjects.Rectangle[] = [];
  private content: Phaser.GameObjects.GameObject[] = [];
  private readonly title: Phaser.GameObjects.Text;
  private readonly kind: Phaser.GameObjects.Text;
  private readonly strategy: Phaser.GameObjects.Text;
  private readonly best: Phaser.GameObjects.Text;
  private readonly controls: Phaser.GameObjects.Text;
  private readonly footer: Phaser.GameObjects.Text;

  constructor(private readonly scene: Phaser.Scene, initial: string, private readonly go: (run: Run) => void, private readonly back: () => void) {
    this.selected = Math.max(0, PORT_PICKS.findIndex(id => id === initial));
    const g = harbor(scene, 0.17);
    g.fillStyle(0x05182a, 0.82).fillRect(0, 0, ui(381), ui(540));
    g.fillStyle(0x061626, 0.97).fillRect(0, ui(421), ui(960), ui(119));
    g.lineStyle(ui(1), 0xb9d5df, 0.23).lineBetween(0, ui(421), ui(960), ui(421));
    compass(g, 40, 37, 13);
    portText(scene, 63, 36, '港口连战', 19, PORT.cream, 0, UI.font, true);
    portText(scene, 342, 37, '返回   Esc', 13, PORT.muted, 1).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.cancel());
    this.title = portText(scene, 35, 93, '', 39, PORT.cream, 0, UI.display, true);
    this.kind = portText(scene, 37, 134, '', 14, PORT.amber, 0, UI.font, true);
    this.strategy = portText(scene, 37, 164, '', 14, PORT.cream);
    this.controls = portText(scene, 37, 194, '', 13, '#abcbdb');
    g.lineStyle(ui(1), 0xa6bdcb, 0.35).lineBetween(ui(37), ui(219), ui(342), ui(219));
    this.best = portText(scene, 37, 241, '', 13, PORT.amber);
    portButton(scene, 30, 374, 317, '开始连战', 'ENTER   ›', () => this.confirm());
    this.footer = portText(scene, 930, 35, '', 14, PORT.cream, 1, UI.font, true)
      .setBackgroundColor('#091b2c').setPadding(ui(14), ui(7));
    const hub = getInputHub();
    const bind = hub.keyConfig.p1;
    portText(scene, 38, 453, '选择角色', 17, PORT.cream, 0, UI.font, true);
    portText(scene, 38, 483, `${keyLabel(bind.Left)} / ${keyLabel(bind.Right)}   或  ← →`, 13, PORT.muted);
    portText(scene, 38, 508, `${keyLabel(bind.C)}  切换操作`, 12, PORT.muted).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.toggle());
    PORT_PICKS.forEach((id, i) => {
      const x = 211 + i * 113;
      const box = scene.add.rectangle(ui(x), ui(481), ui(101), ui(88), 0x112a3c).setDepth(4)
        .setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => this.choose(i));
      this.cards.push(box);
      const portrait = interfaceFrame(scene, id, 'portrait');
      if (portrait) {
        const img = scene.add.image(ui(x), ui(468), portrait.key, portrait.frame).setDepth(5);
        img.setScale(ui(55) / Math.max(img.width, img.height));
      }
      portText(scene, x, 509, characters[id]!.name, 13, PORT.cream, 0.5, UI.font, true);
    });
    scene.input.keyboard?.on('keydown-ESC', () => this.cancel());
    this.render();
    hub.flush();
  }

  private render(): void {
    const id = PORT_PICKS[this.selected]!, def = characters[id]!, run = portStart(id);
    const { keyConfig, controlModes } = getInputHub();
    const brief = fighterBrief(def, keyConfig.p1, controlModes[0], 1, 'player');
    this.title.setText(def.name);
    this.kind.setText(brief.title);
    this.strategy.setText(brief.lines[0] ?? '');
    this.controls.setText((controlModes[0] === 'simple' ? '一键技能' : '经典搓招') + '    /    ' + brief.footer);
    for (const line of [this.strategy, this.controls]) line.setScale(Math.min(1, ui(310) / Math.max(1, line.width)));
    const record = portRecords().get(id);
    this.best.setText(`个人最佳   ${record.wins} / 6${record.bestFrames ? '     最快  ' + formatTime(record.bestFrames) : '       单局决胜 · 难度递增'}`);
    this.footer.setText('首战    ' + characters[run.foes[0]!]!.name + '    /    简单');
    this.cards.forEach((box, index) => {
      const focus = index === this.selected;
      box.setFillStyle(focus ? 0x554022 : 0x112a3c).setStrokeStyle(ui(focus ? 2 : 1), focus ? PORT.gold : 0x2c495c);
    });
    this.content.forEach(node => node.destroy());
    const begin = this.scene.children.length;
    heroArt(this.scene, id, 650, 409, 391, 365);
    routeStrip(this.scene, run.foes, 0, 57, 285, 53);
    this.content = this.scene.children.list.slice(begin);
  }
  private choose(next: number): void {
    if (this.done || next === this.selected) return;
    this.selected = next;
    sfx().play('menu_move');
    this.render();
  }
  private toggle(): void {
    if (this.done) return;
    const hub = getInputHub();
    hub.setControlModes([hub.controlModes[0] === 'simple' ? 'classic' : 'simple', hub.controlModes[1]]);
    this.render();
  }
  private cancel(): void {
    if (this.done) return;
    this.done = true;
    this.back();
  }
  private confirm(): void {
    if (this.done) return;
    this.done = true;
    const id = PORT_PICKS[this.selected]!;
    portRecords().select(id);
    sfx().play('menu_confirm');
    this.go(portStart(id));
  }
  update(frame: InputFrame): void {
    const keys = frame.p1 | frame.p2;
    if (keys & Btn.B) return this.cancel();
    const step = Number(!!(keys & Btn.Right)) - Number(!!(keys & Btn.Left));
    if (step) this.choose((this.selected + step + PORT_PICKS.length) % PORT_PICKS.length);
    if (frame.p1 & Btn.C) this.toggle();
    if (keys & (Btn.A | Btn.Start)) this.confirm();
  }
}
