import type Phaser from 'phaser';
import type { ControlMode, Facing, FighterDef, FightSim, InputFrame } from '@core/index';
import { getInputHub } from '@input/InputHub';
import { ROLE_PLAYSTYLES } from './rolePlaystyles';
import { rolePracticeProgress, type RolePracticeSession, type RolePracticeDef } from './rolePractice';
import { comboFor, drillById, trainingChoices, practiceCommand } from './comboPractice';
import { PracticePlayback } from './practicePlayback';
import { MenuList, UI } from './MenuList';
import { SCREEN_H, SCREEN_W, ui, font } from '../screen';

export type RolePracticeAction = { kind: 'choose'; id: string } | { kind: 'start' | 'retry' | 'next' | 'directory' | 'free' | 'cpu' | 'characters' | 'close' };

/** The existing arcade panels, with a compact live prompt and an explicit paused practice menu. */
export class RolePracticeCoach {
  private menu: MenuList | null = null;
  private nodes: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle)[] = [];
  private hud: Phaser.GameObjects.Text[] = [];
  private hudBox: Phaser.GameObjects.Rectangle | null = null;
  private actions: RolePracticeAction[] = [];
  private lastStatus = '';
  private lastMessage = '';
  private selected: RolePracticeSession | null = null;
  private visible = true;
  private facing: Facing = 1;
  private readonly launcher: Phaser.GameObjects.Text;
  private readonly progress = rolePracticeProgress();
  private playback = new PracticePlayback();
  private comboCleared = false;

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
    this.makeBackdrop(`${this.def.name} · ${combo ? '三招与连招' : '学会这三招'}`, `${style?.win ?? ''}\n留意：${style?.weakness ?? ''}`);
    const practices = trainingChoices(this.def.id);
    const items = practices.map((practice, index) => {
      const drill = drillById(practice.id);
      const prefix = drill ? `${this.comboCleared ? '✓ ' : ''}连招` : this.progress.has(practice.id) ? '✓' : `${index + 1}.`;
      return { label: `${prefix}   ${practice.title}     ${this.command(practice)}` };
    });
    items.push({ label: this.selected?.status === 'running' ? '继续当前练习' : '自由训练' }, { label: '挑战简单电脑' }, { label: '返回选人' });
    this.actions = [...practices.map(practice => ({ kind: 'choose', id: practice.id } as const)), { kind: this.selected?.status === 'running' ? 'close' : 'free' }, { kind: 'cpu' }, { kind: 'characters' }];
    this.menu = new MenuList(this.scene, ui(256), ui(184), items, 39, '18px', 222);
    this.hint('上下选择   /   Enter 确认   /   轻脚返回自由训练   /   练习可任选');
  }

  showSession(session: RolePracticeSession): void {
    this.playback = new PracticePlayback();
    this.launcher.setVisible(false);
    this.facing = 1;
    this.selected = session; this.lastStatus = ''; this.refresh(session);
  }

  private command(practice: RolePracticeDef, facing: Facing = 1): string {
    return practiceCommand(this.def, practice, getInputHub().keyConfig.p1, this.mode, facing);
  }

  afterStep(sim: FightSim, session: RolePracticeSession): void {
    this.playback.step(sim, session);
    if (session.status === 'passed' && this.lastStatus === 'running') {
      if (drillById(session.practice.id)) this.comboCleared = true;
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
      if (status === 'running') { this.clearMenu(); this.showHud(session); }
      else if (status === 'finishing') this.hud[0]?.setText(session.status === 'passed' ? '✓  完成' : '再试一次');
      else this.showResult(session);
    }
    if ((status === 'running' || status === 'finishing') && this.hud.length) {
      const command = this.command(session.practice, facing);
      const drill = drillById(session.practice.id);
      const goal = drill ? `接满 ${drill.hits} 段，对手会在挨打后防御` : session.practice.goal;
      const instruction = status === 'finishing' ? this.playback.result || session.practice.title : `${command}    ${goal}`;
      if (this.hud[1]!.text !== instruction) this.hud[1]!.setText(instruction);
      const message = status === 'finishing' && session.status === 'passed' ? drill?.tactic ?? '看完收招后，可以重试或继续。'
        : session.elapsed < 30 && session.practice.script !== 'stand' && session.practice.script !== 'guard'
          ? `对手将在 ${Math.ceil((30 - session.elapsed) / 6) / 10} 秒后行动`
          : session.message === session.practice.goal && !drill ? '' : session.message;
      if (message !== this.lastMessage) { this.hud[2]!.setText(message); this.lastMessage = message; }
    }
  }

  updateMenu(input: InputFrame): void {
    const action = this.menu?.update(input);
    if (action === 'back') this.act({ kind: 'free' });
    else if (action === 'select') { const selected = this.actions[this.menu!.index]; if (selected) this.act(selected); }
  }

  closeMenu(): void { this.clearMenu(); if (this.selected?.status === 'running') this.showHud(this.selected); }
  free(): void { this.selected = null; this.lastStatus = ''; this.clearMenu(); this.clearHud(); this.launcher.setVisible(this.visible); }
  setVisible(value: boolean): void {
    this.visible = value;
    this.launcher.setVisible(value && !this.active);
    for (const node of [...this.nodes, ...this.hud]) node.setVisible(value);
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
    const name = (id: string) => this.def.moves.find(move => move.id === id)?.name ?? '';
    const moves = drill ? `${name(drill.moveId)} → ${name(drill.follow)}` : name(session.practice.moveId);
    const description = passed ? this.playback.result || '目标达成' : ready ? session.practice.goal : session.message;
    this.makeBackdrop(`${this.def.name} · ${drill ? '连招' : `${index + 1}/3`} ${session.practice.title}${passed ? ' ✓' : ''}`, description);
    this.nodes.push(this.scene.add.text(SCREEN_W / 2, ui(160), `${this.command(session.practice)}     ${moves}`, {
      fontFamily: UI.mono, fontSize: font(17), color: UI.accent, wordWrap: { width: ui(760) }, align: 'center',
    }).setOrigin(0.5).setDepth(222));
    const options: { label: string; action: RolePracticeAction }[] = [
      { label: ready ? '开始练习' : '再练一次', action: { kind: ready ? 'start' : 'retry' } },
    ];
    if (next) options.splice(passed ? 0 : 1, 0, { label: `${passed ? '继续' : '跳到'} · ${next.title}`, action: { kind: 'next' } });
    options.push({ label: '练习目录', action: { kind: 'directory' } }, { label: '自由训练', action: { kind: 'free' } },
      { label: '挑战简单电脑', action: { kind: 'cpu' } }, { label: '返回选人', action: { kind: 'characters' } });
    this.actions = options.map(item => item.action);
    this.menu = new MenuList(this.scene, ui(315), ui(218), options, 38, '18px', 222);
    this.hint(drill ? '连招单独练习，不影响三招进度   /   F9 慢放   /   F6 重试' :
      this.progress.persistent ? '上下选择   /   Enter 确认   /   F6 重试   /   F12 跳过' : '本次进度暂不保存 · 练习与普通比赛仍可使用');
  }

  private showHud(session: RolePracticeSession): void {
    this.clearHud();
    this.hudBox = this.scene.add.rectangle(SCREEN_W / 2, ui(122), ui(594), ui(90), UI.panel, 0.94).setDepth(70).setStrokeStyle(ui(1), 0x607689);
    const index = trainingChoices(this.def.id).findIndex(practice => practice.id === session.practice.id);
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(82), `${drillById(session.practice.id) ? '连招' : `${index + 1}/3`}   ${session.practice.title}`, { fontFamily: UI.font, fontSize: font(16), color: UI.title, fontStyle: 'bold' }).setOrigin(0.5, 0).setDepth(71));
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(104), '', { fontFamily: UI.font, fontSize: font(14), color: UI.text, align: 'center' }).setOrigin(0.5, 0).setDepth(71));
    this.hud.push(this.scene.add.text(SCREEN_W / 2, ui(125), '', { fontFamily: UI.font, fontSize: font(12), color: '#a0dfbd', align: 'center' }).setOrigin(0.5, 0).setDepth(71));
    for (const [index, entry] of ([['F6 重试', 'retry'], ['F12 下一项', 'next'], ['F2 目录', 'directory'], ['F5 自由训练', 'free']] as const).entries()) {
      const button = this.scene.add.text(SCREEN_W / 2 + ui((index - 1.5) * 133), ui(154), entry[0], { fontFamily: UI.font, fontSize: font(12), color: UI.accent }).setOrigin(0.5).setDepth(72).setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => { if (this.visible) this.act({ kind: entry[1] }); });
      this.hud.push(button);
    }
    this.lastMessage = '';
  }

  private makeBackdrop(title: string, description: string): void {
    this.nodes.push(this.scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x07101a, 0.94).setOrigin(0).setDepth(220));
    this.nodes.push(this.scene.add.text(SCREEN_W / 2, ui(59), title, { fontFamily: UI.font, fontSize: font(29), color: UI.title, fontStyle: 'bold' }).setOrigin(0.5).setDepth(221));
    this.nodes.push(this.scene.add.text(SCREEN_W / 2, ui(109), description, { fontFamily: UI.font, fontSize: font(16), color: UI.text, wordWrap: { width: ui(790) }, align: 'center', lineSpacing: ui(5) }).setOrigin(0.5, 0).setDepth(221));
  }
  private hint(text: string): void { this.nodes.push(this.scene.add.text(SCREEN_W / 2, ui(485), text, { fontFamily: UI.font, fontSize: font(13), color: UI.dim }).setOrigin(0.5).setDepth(221)); }
  private clearMenu(): void { this.menu?.destroy(); this.menu = null; this.actions = []; for (const node of this.nodes) node.destroy(); this.nodes = []; }
  private clearHud(): void { for (const text of this.hud) text.destroy(); this.hud = []; this.hudBox?.destroy(); this.hudBox = null; }
}

