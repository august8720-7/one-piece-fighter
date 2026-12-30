import type Phaser from 'phaser';
import type { ControlMode, Facing, FighterDef, FightSim, InputFrame } from '@core/index';
import { getInputHub } from '@input/InputHub';
import { ROLE_PLAYSTYLES } from './rolePlaystyles';
import { rolePracticeProgress, type RolePracticeSession, type RolePracticeDef } from './rolePractice';
import { comboFor, drillById, trainingChoices, practiceCommand } from './comboPractice';
import { PracticePlayback } from './practicePlayback';
import { UI } from './MenuList';
import { PracticeMenu, directoryLabel, type LessonRow, type RolePracticeAction } from './practiceMenu';
import { SCREEN_W, ui, font } from '../screen';

export type { RolePracticeAction } from './practiceMenu';

/** The existing arcade panels, with a compact live prompt and an explicit paused practice menu. */
export class RolePracticeCoach {
  private menu: PracticeMenu | null = null;
  private hud: Phaser.GameObjects.Text[] = [];
  private hudBox: Phaser.GameObjects.Rectangle | null = null;
  private lastStatus = '';
  private lastMessage = '';
  private selected: RolePracticeSession | null = null;
  private visible = true;
  private facing: Facing = 1;
  private readonly launcher: Phaser.GameObjects.Text;
  private readonly progress = rolePracticeProgress();
  private playback = new PracticePlayback();
  private readonly clearedCombos = new Set<string>();
  private speed = '';

  get blocksSimulation(): boolean { return this.menu !== null; }
  get active(): boolean { return this.selected !== null || this.blocksSimulation; }

  constructor(private readonly scene: Phaser.Scene, private readonly def: FighterDef, private readonly mode: ControlMode, private readonly act: (action: RolePracticeAction) => void) {
    this.launcher = scene.add.text(SCREEN_W - ui(14), ui(77), comboFor(def.id) ? 'F2  三招与连招' : 'F2  学会这三招', {
      fontFamily: UI.font, fontSize: font(12), color: UI.title, backgroundColor: '#152938', padding: { x: ui(8), y: ui(3) },
    }).setOrigin(1, 0).setDepth(72).setInteractive({ useHandCursor: true });
    this.launcher.on('pointerdown', () => { if (this.visible) this.act({ kind: 'directory' }); });
  }

  showDirectory(): void {
    this.clearMenu(); this.clearHud();
    const style = ROLE_PLAYSTYLES[this.def.id];
    this.launcher.setVisible(false);
    const combo = comboFor(this.def.id);
    const overview = [style?.win, style?.weakness].filter(Boolean).join('\n');
    const practices = trainingChoices(this.def.id);
    const items: LessonRow[] = practices.map((practice, index) => {
      const drill = drillById(practice.id);
      const prefix = drill ? `${this.clearedCombos.has(drill.id) ? '✓ ' : ''}${drill.meter ? '进阶' : '连招'}`
        : this.progress.has(practice.id) ? '✓' : `${index + 1}.`;
      return { label: `${prefix}   ${directoryLabel(this.def, practice)}`, practice, action: { kind: 'choose', id: practice.id } };
    });
    this.appendExits(items, this.selected?.status === 'running');
    this.menu = new PracticeMenu(this.scene, this.def, this.mode, items, '练习目录', combo ? '三招与连招' : '学会这三招', overview, this.progress.persistent);
    this.menu.showSpeed(this.speed);
  }

  private appendExits(items: LessonRow[], resume = false): void {
    items.push({ label: resume ? '继续当前练习' : '自由训练', action: { kind: resume ? 'close' : 'free' } },
      { label: '挑战简单电脑', action: { kind: 'cpu' } }, { label: '返回选人', action: { kind: 'characters' } });
  }

  showSession(session: RolePracticeSession): void {
    this.playback = new PracticePlayback();
    this.launcher.setVisible(false);
    this.facing = 1;
    this.selected = session; this.lastStatus = ''; this.refresh(session);
  }

  private command(practice: RolePracticeDef, facing: Facing = 1): string {
    const hub = getInputHub();
    return practiceCommand(this.def, practice, (hub.displayKeys ?? hub.keyConfig).p1, this.mode, facing);
  }

  afterStep(sim: FightSim, session: RolePracticeSession, skillSpeaking = false): void {
    this.playback.step(sim, session, skillSpeaking);
    if (session.status === 'passed' && this.lastStatus === 'running') {
      if (drillById(session.practice.id)) this.clearedCombos.add(session.practice.id);
      else this.progress.record(session.practice.id);
    }
    this.refresh(session, sim.state.fighters[0].facing);
  }

  refresh(session = this.selected, facing: Facing = this.facing): void {
    if (!session) return;
    this.facing = facing;
    this.selected = session;
    const status = this.playback.finishing ? 'finishing' : session.status;
    if (status !== this.lastStatus) {
      this.lastStatus = status;
      if (status === 'running') { this.clearMenu(); this.showHud(); }
      else if (status === 'finishing') this.updateTitle();
      else this.showResult(session);
    }
    if ((status === 'running' || status === 'finishing') && this.hud.length) {
      const command = this.command(session.practice, facing);
      const drill = drillById(session.practice.id);
      const goal = drill ? `接满 ${drill.hits} 段，对手会在挨打后防御` : session.practice.goal;
      const instruction = status === 'finishing' ? `${command}    ${this.playback.result || session.practice.title}` : `${command}    ${goal}`;
      if (this.hud[1]!.text !== instruction) this.hud[1]!.setText(instruction);
      const message = status === 'finishing' && session.status === 'passed' ? drill?.tactic ?? '看完收招后，可以重试或继续。'
        : session.elapsed < 30 && session.practice.script !== 'stand' && session.practice.script !== 'guard'
          ? `对手将在 ${Math.ceil((30 - session.elapsed) / 6) / 10} 秒后行动`
          : session.message === session.practice.goal && !drill ? '' : session.message;
      if (message !== this.lastMessage) { this.hud[2]!.setText(message); this.lastMessage = message; }
    }
  }

  setSpeed(divisor: number): void {
    const label = divisor === 0 ? '逐帧中   F9 恢复' : divisor === 1 ? '' : `1/${divisor} 速   F9 调速`;
    if (this.speed === label) return;
    this.speed = label;
    this.menu?.showSpeed(this.speed);
    this.updateTitle();
  }

  private updateTitle(): void {
    const session = this.selected;
    if (!session || !this.hud[0]) return;
    const index = trainingChoices(this.def.id).findIndex(practice => practice.id === session.practice.id);
    const title = this.playback.finishing ? session.status === 'passed' ? '✓  完成' : '再试一次'
      : `${drillById(session.practice.id) ? '连招' : `${index + 1}/3`}   ${session.practice.title}`;
    this.hud[0].setText(this.speed ? title + '     ·     ' + this.speed : title);
  }

  updateMenu(input: InputFrame): void {
    const action = this.menu?.update(input);
    if (action) this.act(action);
  }

  closeMenu(): void { this.clearMenu(); if (this.selected?.status === 'running') this.showHud(); }
  free(): void { this.selected = null; this.lastStatus = ''; this.clearMenu(); this.clearHud(); this.launcher.setVisible(this.visible); }
  setVisible(value: boolean): void {
    this.visible = value;
    this.launcher.setVisible(value && !this.active);
    for (const node of this.hud) node.setVisible(value);
    this.hudBox?.setVisible(value); this.menu?.setVisible(value);
  }
  destroy(): void { this.clearMenu(); this.clearHud(); this.launcher.destroy(); }

  private showResult(session: RolePracticeSession): void {
    this.clearMenu(); this.clearHud();
    const choices = trainingChoices(this.def.id);
    const index = choices.findIndex(practice => practice.id === session.practice.id);
    const next = choices[index + 1];
    const drill = drillById(session.practice.id);
    const passed = session.status === 'passed';
    const ready = session.status === 'ready';
    let description = passed ? this.playback.result || '目标达成' : ready ? session.practice.goal : session.message;
    if (passed && drill) {
      description += choices.some(item => !drillById(item.id) && !this.progress.has(item.id))
        ? '\n到练习目录试试其他招式。' : '\n可以挑战简单电脑，试试实战。';
    }
    const chapter = (drill ? drill.meter ? '进阶连招' : '连招练习' : `招式练习  ${index + 1} / 3`) + (passed ? '    ✓  已完成' : ready ? '' : '    再试一次');
    const options: LessonRow[] = [
      { label: ready ? '开始练习' : '再练一次', action: { kind: ready ? 'start' : 'retry' }, practice: session.practice },
    ];
    if (next) options.splice(passed ? 0 : 1, 0, { label: `${passed ? '继续' : '跳到'} · ${next.title}`, action: { kind: 'next' }, practice: next });
    options.push({ label: '练习目录', action: { kind: 'directory' } });
    this.appendExits(options);
    this.menu = new PracticeMenu(this.scene, this.def, this.mode, options, chapter, session.practice.title,
      description, this.progress.persistent);
    this.menu.showSpeed(this.speed);
  }

  private showHud(): void {
    this.clearHud();
    this.hudBox = this.scene.add.rectangle(SCREEN_W / 2, ui(122), ui(594), ui(90), UI.panel, 0.94).setDepth(70).setStrokeStyle(ui(1), 0x607689);
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(82), '', { fontFamily: UI.font, fontSize: font(16), color: UI.title, fontStyle: 'bold' }).setOrigin(0.5, 0).setDepth(71));
    this.updateTitle();
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(104), '', { fontFamily: UI.font, fontSize: font(14), color: UI.text, align: 'center' }).setOrigin(0.5, 0).setDepth(71));
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(125), '', { fontFamily: UI.font, fontSize: font(12), color: '#a0dfbd', align: 'center' }).setOrigin(0.5, 0).setDepth(71));
    for (const [index, entry] of ([['F6 重试', 'retry'], ['F12 下一项', 'next'], ['F2 目录', 'directory'], ['F5 自由训练', 'free']] as const).entries()) {
      const button = this.scene.add.text(SCREEN_W / 2 + ui((index - 1.5) * 133), ui(154), entry[0], { fontFamily: UI.font, fontSize: font(12), color: UI.accent }).setOrigin(0.5).setDepth(72).setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => { if (this.visible) this.act({ kind: entry[1] }); });
      this.hud.push(button);
    }
    this.lastMessage = '';
  }

  private clearMenu(): void { this.menu?.destroy(); this.menu = null; }
  private clearHud(): void { for (const text of this.hud) text.destroy(); this.hud = []; this.hudBox?.destroy(); this.hudBox = null; }
}

