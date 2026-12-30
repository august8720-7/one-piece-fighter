import type Phaser from 'phaser';
import type { ControlMode, FighterDef, InputFrame } from '@core/index';
import { getInputHub } from '@input/InputHub';
import { PAD_HINTS } from '@input/gamepad';
import { keyLabel, type KeyBinding } from '@input/keymap';
import { interfaceFrame } from '../assets';
import { SCREEN_H, SCREEN_W, ui } from '../screen';
import { softShadow } from '../stage/arenaLight';
import { MenuList, UI } from './MenuList';
import { PORT, compass, portText } from './portArt';
import { roleChoiceCommand } from './rolePlaystyles';
import { drillById } from './comboPractice';
import type { RolePracticeDef } from './rolePractice';

export type RolePracticeAction = { kind: 'choose'; id: string } | { kind: 'start' | 'retry' | 'next' | 'directory' | 'free' | 'cpu' | 'characters' | 'close' };
export interface LessonRow { label: string; action: RolePracticeAction; practice?: RolePracticeDef }

export function directoryLabel(def: FighterDef, practice: RolePracticeDef): string {
  const move = def.moves.find(m => m.id === practice.moveId);
  return !move || drillById(practice.id) || practice.title.includes(move.name)
    ? practice.title : move.name + '  ·  ' + practice.title;
}

export function openerHint(isPad: boolean, first: string): string {
  if (!isPad) return '先按 Enter 再起手';
  return first === PAD_HINTS.A ? 'X 确认，松开再按 X' : 'X 确认后起手';
}

/** Keep short Chinese clauses together. Phaser otherwise leaves the last character on a new line. */
export function practiceLines(text: string): string {
  if (text.includes('\n') || text.length <= 23) return text;
  const breaks = Array.from(text.matchAll(/[，。！？；]/g), match => match.index! + 1)
    .filter(pos => pos <= 23 && text.length - pos <= 23 && pos < text.length);
  const split = breaks.sort((a, b) => Math.abs(a * 2 - text.length) - Math.abs(b * 2 - text.length))[0];
  return split ? text.slice(0, split) + '\n' + text.slice(split) : text;
}

/** Keep menu confirmation separate from the first attack, even when both use the same button. */
export class PracticeMenu {
  private readonly panel: Phaser.GameObjects.Container;
  private readonly list: MenuList;
  private readonly guide: Phaser.GameObjects.Container;
  private readonly focus: Phaser.GameObjects.Rectangle;
  private readonly confirm: Phaser.GameObjects.Text;
  private readonly speed: Phaser.GameObjects.Text;
  private readonly firstY: number;
  private readonly rowHeight: number;
  private lastKeys?: KeyBinding;
  private lastIndex = -1;
  private speedNotice = '';

  constructor(private readonly scene: Phaser.Scene, private readonly def: FighterDef, private readonly mode: ControlMode,
    private readonly rows: LessonRow[], chapter: string, title: string, description: string, persistent: boolean) {
    this.panel = scene.add.container(0, 0).setDepth(220);
    this.panel.add(scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, PORT.ink).setOrigin(0));
    const key = scene.textures.exists(UI.harborKey) ? UI.harborKey : 'marineford-backdrop';
    if (scene.textures.exists(key)) {
      this.panel.add(scene.add.image(0, -ui(78), key).setOrigin(0).setDisplaySize(SCREEN_W, SCREEN_H));
    }
    const g = scene.add.graphics();
    this.panel.add(g);
    g.fillStyle(0x021423, 0.15).fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.fillStyle(PORT.ink, 0.94).fillRect(0, 0, ui(454), SCREEN_H);
    g.fillStyle(PORT.ink).fillRect(ui(454), ui(412), ui(506), ui(128));
    g.lineStyle(ui(1), 0xaed1dd, 0.28).lineBetween(ui(40), ui(461), ui(414), ui(461))
      .lineBetween(ui(454), ui(412), SCREEN_W, ui(412));
    compass(g, 51, 39, 13);
    const body = interfaceFrame(scene, def.id, 'body');
    if (body) {
      const art = scene.add.image(ui(706), ui(402), body.key, body.frame).setOrigin(0.5, 1);
      art.setScale(Math.min(ui(432) / art.width, ui(369) / art.height));
      const shade = softShadow(scene);
      if (shade) this.panel.add(shade.setPosition(ui(706), ui(399)).setDisplaySize(art.displayWidth * 1.42, ui(44)).setAlpha(0.78));
      this.panel.add(art);
    }
    this.panel.add(portText(scene, 76, 39, def.name + '    /    ' + chapter, 16, PORT.amber, 0, UI.font, true));
    this.panel.add(portText(scene, 40, 87, title, 31, PORT.cream, 0, UI.font, true));
    const caption = portText(scene, 42, 121, practiceLines(description), 16, PORT.cream).setOrigin(0, 0);
    caption.setWordWrapWidth(ui(374), true).setLineSpacing(ui(5));
    this.panel.add(caption);
    this.panel.add(portText(scene, 42, 510, persistent ? '练习不计入连战成绩' : '本次进度暂不保存，仍可练习', 12, PORT.muted));
    this.speed = portText(scene, 414, 510, '', 12, PORT.muted, 1);
    this.rowHeight = rows.length >= 8 ? 34 : 38;
    this.focus = scene.add.rectangle(ui(227), 0, ui(384), ui(this.rowHeight - 2), 0x21415a, 0.9);
    this.confirm = portText(scene, 405, 0, '', 14, PORT.amber, 1, UI.mono, true);
    this.panel.add([this.speed, this.focus, this.confirm]);
    this.guide = scene.add.container(0, 0);
    this.panel.add(this.guide);
    this.firstY = rows[0]?.action.kind === 'choose' ? 180 : 218;
    this.list = new MenuList(scene, ui(61), ui(this.firstY), rows, this.rowHeight, '17px', 222, 355);
    this.list.alignPointerRows();
    this.syncGuide();
  }

  update(input: InputFrame): RolePracticeAction | undefined {
    const action = this.list.update(input);
    this.syncGuide();
    if (action === 'back') return { kind: 'free' };
    return action === 'select' ? this.rows[this.list.index]?.action : undefined;
  }
  setVisible(visible: boolean): void { this.panel.setVisible(visible); this.list.setVisible(visible); }
  destroy(): void { this.list.destroy(); this.panel.destroy(); }
  showSpeed(label: string): void {
    this.speedNotice = label;
    this.speed.setText(label || (this.lastKeys === PAD_HINTS ? '' : 'F6 重试    F9 慢放')).setColor(label ? PORT.amber : PORT.muted);
  }

  private syncGuide(): void {
    const hub = getInputHub(), keys = (hub.displayKeys ?? hub.keyConfig).p1;
    const index = this.list.index;
    if (this.lastKeys === keys && this.lastIndex === index) return;
    const y = ui(this.firstY + index * this.rowHeight + 11);
    this.focus.setY(y);
    this.confirm.setY(y);
    this.lastIndex = index;
    this.lastKeys = keys;
    this.guide.removeAll(true);
    const pad = keys === PAD_HINTS, confirm = pad ? 'X' : 'Enter';
    this.confirm.setText(confirm);
    this.showSpeed(this.speedNotice);
    const line = (x: number, y: number, text: string, size: number, color = PORT.muted, bold = false) => {
      const label = portText(this.scene, x, y, text, size, color, 0, UI.font, bold);
      this.guide.add(label);
      return label;
    };
    line(42, 483, `上下选择     ${confirm} 确认     ${keyLabel(keys.B)} 自由训练`, 14, PORT.cream);
    const row = this.rows[index]!;
    const exercise = row.practice;
    if (!exercise) {
      line(488, 453, row.label, 23, PORT.cream, true);
      line(488, 496, `按 ${confirm} 确认，或直接点击选项`, 15);
      return;
    }
    const drill = drillById(exercise.id);
    const command = (id: string) => roleChoiceCommand(this.def, id, keys, this.mode, 1);
    const action = (id: string, cmd: string, left: number, width: number) => {
      const key = line(left, 490, cmd, 22, PORT.night, true).setOrigin(0.5);
      const capWidth = Math.min(width * 0.55, Math.max(43, key.width / ui(1) + 22));
      if (key.width > ui(capWidth - 13)) key.setScale(ui(capWidth - 13) / key.width);
      key.setX(ui(left + capWidth / 2));
      const cap = this.scene.add.graphics();
      cap.fillStyle(0xaa6524).fillRoundedRect(ui(left), ui(472), ui(capWidth), ui(40), ui(6));
      cap.fillStyle(PORT.gold).fillRoundedRect(ui(left), ui(471), ui(capWidth), ui(37), ui(6));
      this.guide.addAt(cap, 0);
      const name = this.def.moves.find(m => m.id === id)?.name ?? id;
      const x = left + capWidth + 12;
      const label = line(x, 491, name, 17, PORT.cream, true);
      const limit = ui(left + width - x);
      if (label.width > limit) label.setScale(limit / label.width);
    };
    const first = command(exercise.moveId);
    const start = row.action.kind === 'start' || row.action.kind === 'retry';
    line(486, 447, start ? openerHint(pad, first) : '进入练习后出招', 15, PORT.muted, true);
    action(exercise.moveId, first, 486, drill ? 198 : 430);
    if (drill) {
      line(692, 490, '→', 22, PORT.amber);
      line(745, 447, '命中后马上接', 15, PORT.muted, true);
      action(drill.follow, command(drill.follow), 745, 202);
    }
  }
}
