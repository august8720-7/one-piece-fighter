import Phaser from 'phaser';
import { sfx } from '../../audio/Sfx';
import { CREW_EDITION } from '../../characters/crewEdition';
import { getInputHub } from '@input/InputHub';
import { FixedStep } from '../FixedStep';
import { SCREEN_H, SCREEN_W, font, ui } from '../screen';
import { MenuList, UI, drawPanel } from '../ui/MenuList';
import { confirmHint } from '../ui/controlHint';
import type { GameMode } from './FightScene';
import { adoptPresentation, readPresentation, type PresentationData } from '../presentation';

const ITEMS: { label: string; mode?: GameMode; scene?: string; tutorial?: boolean; practice?: boolean;
  heading: string; detail: string; tip: string }[] = [
  { label: '人机对战     VS CPU', mode: 'cpu', heading: '先赢两局，拿下比赛',
    detail: '选好自己，再选电脑对手。\n可以从简单难度开始。', tip: CREW_EDITION ? '选人时点击下方难度切换' : '选人时用 ↑ ↓ 调整难度' },
  { label: '角色练习     PRACTICE', mode: 'training', practice: true, heading: '先试出自己的打法',
    detail: CREW_EDITION ? '每人三招，再练基础和进阶两套连招。\n第一击打中后，对手会立刻尝试防御。'
      : '每人三招，再练一套实战连招。\n第一击打中后，对手会立刻尝试防御。', tip: '选人页按 F3 直达连招' },
  { label: '双人对战     VERSUS', mode: 'versus', heading: '同屏对战',
    detail: '两人各自选定角色并确认。\n支持一把键盘或两只手柄。', tip: '没有小键盘时可在设置中改键' },
  { label: '自由训练     TRAINING', mode: 'training', heading: '自己安排对手的动作',
    detail: '练习走位、防御、普通技与必杀技。\n可以反复重置站位，慢放看动作。', tip: 'F5 换木桩行为    F6 重置    F9 慢放' },
  { label: '新手引导     TUTORIAL', mode: 'training', tutorial: true, heading: '第一次玩，从这里开始',
    detail: '按画面提示，从移动、跳跃学起。\n跟着对手练习进攻和防御。', tip: 'F12 可跳过引导' },
  { label: '按键与声音   SETTINGS', scene: 'Settings', heading: '换成顺手的操作',
    detail: '调整按键、操作方式和声音。\n一键技能与经典搓招分别保存。', tip: '设置只保存在当前浏览器' },
];

export class MenuScene extends Phaser.Scene {
  private step = new FixedStep();
  private menu!: MenuList;
  private ribbon!: Phaser.GameObjects.Rectangle;
  private heading!: Phaser.GameObjects.Text;
  private detail!: Phaser.GameObjects.Text;
  private tip!: Phaser.GameObjects.Text;
  private selected = -1;

  constructor() {
    super('Menu');
  }

  init(data: PresentationData = {}): void { adoptPresentation(this.registry, data); }

  create(): void {
    sfx().resume(); sfx().playMusic('menu');
    drawPanel(this, '选择模式', 'MODE SELECT');
    const back = () => this.scene.start('Title', readPresentation(this.registry));
    this.input.keyboard?.on('keydown-ESC', back);
    this.add.text(ui(34), ui(44), '‹ 返回   Esc', {
      fontFamily: UI.font, fontSize: font(15), color: UI.text, backgroundColor: '#14283b', padding: { x: ui(10), y: ui(6) },
    }).setInteractive({ useHandCursor: true }).on('pointerdown', back);
    this.step = new FixedStep();
    this.selected = -1;
    this.add.rectangle(ui(480), ui(274), ui(792), ui(318), 0x081522, 0.9).setDepth(1);
    this.add.rectangle(ui(448), ui(274), ui(1), ui(270), 0x48667b).setDepth(2);
    this.ribbon = this.add.rectangle(ui(266), ui(153), ui(333), ui(42), 0x263f50).setDepth(2);
    this.menu = new MenuList(this, ui(139), ui(141), ITEMS.map(item => {
      const [label, value] = item.label.split(/\s{2,}/);
      return { label: label!, value: value ?? '' };
    }), 48, '18px', 5, 290, 274);
    const text = (y: number, size: number, color: string, bold = false) => this.add.text(ui(484), ui(y), '', {
      fontFamily: UI.font, fontSize: font(size), color, fontStyle: bold ? 'bold' : 'normal', lineSpacing: ui(11),
    }).setDepth(3);
    text(166, 13, UI.p2, true).setText('ONE PIECE    /    FIGHTER');
    this.heading = text(207, 23, UI.text, true);
    this.detail = text(265, 16, '#c8d9e4');
    this.tip = text(366, 14, UI.title);
    this.showMode();
    this.add.text(SCREEN_W / 2, SCREEN_H - ui(57), `↑ ↓ 选择      ${confirmHint()}`, {
      fontFamily: UI.font, fontSize: font(15), color: UI.text,
    }).setOrigin(0.5);
    getInputHub().flush();
  }

  private showMode(): void {
    if (this.selected === this.menu.index) return;
    this.selected = this.menu.index;
    const item = ITEMS[this.selected]!;
    this.ribbon.setY(ui(153 + this.selected * 48));
    this.heading.setText(item.heading);
    this.detail.setText(item.detail);
    this.tip.setText(item.tip);
  }

  override update(_t: number, dt: number): void {
    const steps = this.step.advance(dt);
    const hub = getInputHub();
    for (let i = 0; i < steps; i++) {
      const action = this.menu.update(hub.edges());
      this.showMode();
      if (action === 'select') {
        const it = ITEMS[this.menu.index]!;
        const profile = readPresentation(this.registry);
        if (it.scene) this.scene.start(it.scene, { back: 'Menu', backData: profile, ...profile });
        else this.scene.start('CharacterSelect', { mode: it.mode, tutorial: it.tutorial, practice: it.practice, ...profile, scope: 'full' });
        return;
      }
      if (action === 'back') {
        this.scene.start('Title', readPresentation(this.registry));
        return;
      }
    }
  }
}
