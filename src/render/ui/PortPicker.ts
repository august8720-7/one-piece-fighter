import type Phaser from 'phaser';
import { Btn, type InputFrame } from '@core/index';
import { characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { keyLabel } from '@input/keymap';
import { PAD_HINTS } from '@input/gamepad';
import { sfx } from '../../audio/Sfx';
import { PortVoices } from './PortVoices';
import { CREW_EDITION, hasLocalDialogue } from '../../characters/crewEdition';
import { interfaceFrame } from '../assets';
import { ui } from '../screen';
import { UI } from './MenuList';
import { fighterBrief } from './fighterBrief';
import { comboFor } from './comboPractice';
import { watchPortRecords, arenaLabel, portStart, PORT_PICKS, portRecords, portTrials } from './portFlow';
import { formatTime, type Run } from './portRun';
import { MAX_STARS } from './portTrial';
import { cardPage } from './portRoster';
import { crewCursor, crewTile } from './crewGrid';
import { compass, harbor, heroArt, portButton, portText, PORT, routeStrip, star } from './portArt';

export class PortPicker {
  private selected: number;
  private readonly voices?: PortVoices;
  private done = false;
  private readonly cards: { box: Phaser.GameObjects.Rectangle; portrait?: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }[] = [];
  private readonly pageHint: Phaser.GameObjects.Text;
  private content: Phaser.GameObjects.GameObject[] = [];
  private readonly title: Phaser.GameObjects.Text;
  private readonly kind: Phaser.GameObjects.Text;
  private readonly strategy: Phaser.GameObjects.Text;
  private readonly best: Phaser.GameObjects.Text;
  private readonly stars: Phaser.GameObjects.Text;
  private readonly grade: Phaser.GameObjects.Text;
  private readonly controls: Phaser.GameObjects.Text;
  private readonly footer: Phaser.GameObjects.Text;
  private readonly practiceButton: Phaser.GameObjects.Text;
  private readonly backHint: Phaser.GameObjects.Text;
  private readonly startHint: Phaser.GameObjects.Text;
  private readonly chooseHint: Phaser.GameObjects.Text;
  private readonly modeHint: Phaser.GameObjects.Text;
  private pad = false;

  constructor(private readonly scene: Phaser.Scene, initial: string, private readonly go: (run: Run) => void,
    private readonly back: () => void, private readonly practice: (id: string) => void) {
    this.selected = Math.max(0, PORT_PICKS.findIndex(id => id === initial));
    // Raise the original pier behind the lower roster so the whole stance rests on stone.
    const g = harbor(scene, 0.13, 64);
    g.fillStyle(0x05182a, 0.82).fillRect(0, 0, ui(381), ui(540));
    g.fillStyle(0x061626).fillRect(0, ui(421), ui(960), ui(119));
    g.lineStyle(ui(1), 0xb9d5df, 0.23).lineBetween(0, ui(421), ui(960), ui(421));
    compass(g, 40, 37, 13);
    portText(scene, 63, 36, '港口连战', 19, PORT.cream, 0, UI.font, true);
    this.backHint = portText(scene, 342, 37, '', 13, PORT.muted, 1).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.cancel());
    this.title = portText(scene, 35, 93, '', 39, PORT.cream, 0, UI.display, true);
    star(g, 276, 85, 8, true);
    this.stars = portText(scene, 342, 86, '', 15, PORT.amber, 1, UI.font, true);
    this.grade = portText(scene, 342, 109, '', 12, PORT.muted, 1);
    this.kind = portText(scene, 37, 134, '', 14, PORT.amber, 0, UI.font, true);
    this.strategy = portText(scene, 37, 164, '', 14, PORT.cream);
    this.controls = portText(scene, 37, 194, '', 13, '#abcbdb');
    g.lineStyle(ui(1), 0xa6bdcb, 0.35).lineBetween(ui(37), ui(219), ui(342), ui(219));
    portText(scene, 37, 240, '六战对手', 13, '#9fe5eb', 0, UI.font, true);
    this.best = portText(scene, 342, 240, '', 12, PORT.muted, 1);
    this.startHint = portButton(scene, 30, 374, 317, '开始连战', '', () => this.confirm()).hint;
    this.footer = portText(scene, 930, 35, '', 14, PORT.cream, 1, UI.font, true)
      .setBackgroundColor('#091b2c').setPadding(ui(14), ui(7));
    this.practiceButton = portText(scene, 930, 76, '先练连招    F3', 13, PORT.amber, 1, UI.font, true)
      .setBackgroundColor('#091b2c').setPadding(ui(13), ui(8)).setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.startPractice());
    scene.input.keyboard?.addCapture('F3');
    scene.events.once('shutdown', () => scene.input.keyboard?.removeCapture('F3'));
    scene.input.keyboard?.on('keydown-F3', (event: KeyboardEvent) => {
      if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) this.startPractice();
    });
    const hub = getInputHub();
    this.pageHint = portText(scene, 38, 453, '选择角色', 17, PORT.cream, 0, UI.font, true);
    if (CREW_EDITION) {
      this.pageHint.setText(`${PORT_PICKS.length} 人参战`).setColor(PORT.amber);
    } else if (PORT_PICKS.length > 7) {
      this.pageHint.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        const { end } = cardPage(this.selected, PORT_PICKS.length);
        this.choose(end % PORT_PICKS.length);
      });
    }
    this.chooseHint = portText(scene, 38, 483, '', 13, PORT.muted);
    this.modeHint = portText(scene, 38, 508, '', 12, PORT.muted).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.toggle());
    PORT_PICKS.forEach((id, i) => {
      const { x, y, width, height, portrait: portraitSize } = CREW_EDITION ? crewTile(i, PORT_PICKS.length) : {
        x: 211 + (i - cardPage(i, PORT_PICKS.length).start) * 113, y: 481, width: 101, height: 88, portrait: 55,
      };
      const box = scene.add.rectangle(ui(x), ui(y), ui(width), ui(height), 0x112a3c).setDepth(4)
        .setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => this.choose(i));
      const label = portText(scene, CREW_EDITION ? x + 17 : x, CREW_EDITION ? y : 509, characters[id]!.name, 13, PORT.cream, 0.5, UI.font, true);
      label.setScale(Math.min(1, ui(CREW_EDITION ? 56 : 94) / Math.max(1, label.width)));
      const portrait = interfaceFrame(scene, id, 'portrait');
      if (portrait) {
        const img = scene.add.image(ui(CREW_EDITION ? x - 30 : x), ui(CREW_EDITION ? y : 468), portrait.key, portrait.frame).setDepth(5);
        img.setScale(ui(portraitSize) / Math.max(img.width, img.height));
        this.cards.push({ box, portrait: img, label });
      } else this.cards.push({ box, label });
    });
    scene.input.keyboard?.on('keydown-ESC', () => this.cancel());
    scene.events.once('shutdown', watchPortRecords(() => this.render()));
    if (hasLocalDialogue()) {
      this.voices = new PortVoices(scene);
      this.voices.choose(PORT_PICKS[this.selected]!, true);
    }
    this.render();
    hub.flush();
  }

  private showControls(): void {
    const def = characters[PORT_PICKS[this.selected]!]!;
    const { keyConfig, displayKeys, controlModes } = getInputHub();
    const bind = (displayKeys ?? keyConfig).p1;
    this.pad = bind === PAD_HINTS;
    this.chooseHint.setText(this.pad ? '左摇杆  /  方向键' : `${keyLabel(bind.Left)} / ${keyLabel(bind.Right)}   或  ← →`);
    if (CREW_EDITION) this.chooseHint.setText(this.pad ? '方向键选人' : 'WASD  /  方向键');
    this.modeHint.setText(`选人时 ${keyLabel(bind.C)} 切模式`);
    this.backHint.setText(this.pad ? '返回   手柄 A' : '返回   Esc');
    this.startHint.setText(this.pad ? '手柄 X   ›' : 'ENTER   ›');
    this.practiceButton.setText(this.pad ? '先练连招    手柄 B' : '先练连招    F3').setVisible(!!comboFor(def.id));
    const brief = fighterBrief(def, bind, controlModes[0], 1, 'player');
    this.kind.setText(brief.title);
    this.strategy.setText('对战中   ' + (brief.lines[0] ?? ''));
    this.controls.setText((controlModes[0] === 'simple' ? '一键技能' : '经典搓招') + '    /    ' + brief.footer);
    for (const line of [this.strategy, this.controls]) line.setScale(Math.min(1, ui(310) / Math.max(1, line.width)));
  }

  private render(): void {
    const id = PORT_PICKS[this.selected]!, def = characters[id]!, run = portStart(id);
    this.showControls();
    this.title.setText(def.name);
    this.title.setScale(Math.min(1, ui(223) / Math.max(1, this.title.width)));
    const record = portRecords().get(id);
    this.best.setText(`最佳连胜   ${record.wins} / 6${record.bestFrames ? '     最快  ' + formatTime(record.bestFrames) : '    ·    每战三星'}`);
    this.best.setScale(Math.min(1, ui(224) / Math.max(1, this.best.width)));
    const trials = portTrials(), grade = trials.grade(id);
    this.stars.setText(`${trials.stars(id)} / ${MAX_STARS}`);
    this.grade.setText(grade ? `最佳评级  ${grade}` : '尚未评级');
    this.footer.setText('首战    ' + arenaLabel(0) + '  ·  ' + characters[run.foes[0]!]!.name + '  ·  简单');
    const { page, pages, start, end } = cardPage(this.selected, PORT_PICKS.length);
    if (pages > 1 && !CREW_EDITION) this.pageHint.setText(`换页 ${page}/${pages} ›`);
    this.cards.forEach(({box, portrait, label}, index) => {
      const visible = CREW_EDITION || (index >= start && index < end);
      box.setVisible(visible);
      portrait?.setVisible(visible);
      label.setVisible(visible);
      const focus = index === this.selected;
      if (CREW_EDITION) label.setColor(focus ? PORT.night : PORT.cream);
      box.setFillStyle(focus ? CREW_EDITION ? PORT.gold : 0x554022 : 0x112a3c).setStrokeStyle(ui(focus ? 2 : 1), focus ? PORT.gold : 0x2c495c);
    });
    this.content.forEach(node => node.destroy());
    const begin = this.scene.children.length;
    const focus = this.cards[this.selected]!.box;
    if (!CREW_EDITION) portText(this.scene, focus.x / ui(1) - 50, 447, ' P1 ', 11, PORT.night, 0, UI.mono, true)
      .setBackgroundColor(PORT.amber).setDepth(6);
    heroArt(this.scene, id, 632, 405, 391, 355);
    routeStrip(this.scene, run.foes, 0, 57, 285, 53, false, trials.marks(id), true);
    this.content = this.scene.children.list.slice(begin);
  }
  private choose(next: number): void {
    if (this.done || next === this.selected) return;
    this.selected = next;
    this.voices?.choose(PORT_PICKS[next]!);
    sfx().play('menu_move');
    this.render();
  }
  private toggle(): void {
    if (this.done) return;
    const hub = getInputHub();
    hub.setControlModes([hub.controlModes[0] === 'simple' ? 'classic' : 'simple', hub.controlModes[1]]);
    this.showControls();
  }
  private cancel(): void {
    if (this.done) return;
    this.done = true;
    this.back();
  }
  private startPractice(): void {
    const id = PORT_PICKS[this.selected]!;
    if (this.done || !comboFor(id)) return;
    this.done = true;
    sfx().play('menu_confirm');
    this.practice(id);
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
    if (this.pad !== (getInputHub().displayKeys?.p1 === PAD_HINTS)) this.showControls();
    if (keys & Btn.B) return this.cancel();
    if (frame.p1 & Btn.D) return this.startPractice();
    const step = Number(!!(keys & Btn.Right)) - Number(!!(keys & Btn.Left));
    if (CREW_EDITION) {
      const vertical = Number(!!(keys & Btn.Down)) - Number(!!(keys & Btn.Up));
      if (vertical || step) this.choose(crewCursor(this.selected, PORT_PICKS.length, step, vertical));
    } else if (step) this.choose((this.selected + step + PORT_PICKS.length) % PORT_PICKS.length);
    if (frame.p1 & Btn.C) this.toggle();
    if (keys & (Btn.A | Btn.Start)) this.confirm();
  }
}
