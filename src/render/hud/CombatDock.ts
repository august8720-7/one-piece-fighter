import type Phaser from 'phaser';
import type { FightSim, ControlMode } from '@core/index';
import { keyLabel, type KeyBinding } from '@input/keymap';
import { font, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { SKILL_REASON, type SkillBar } from './SkillBar';

/** Only solo matches use this compact view. Training and local co-op keep all nine direct controls. */
export class CombatDock {
  private readonly toggle: Phaser.GameObjects.Text;
  private readonly line: Phaser.GameObjects.Text;
  private open = false;
  get compact(): boolean { return !this.open; }

  constructor(scene: Phaser.Scene, private readonly bar: SkillBar, private readonly mode: ControlMode,
    private readonly stage: number, private readonly allowed: () => boolean, private readonly moveList: () => void) {
    this.toggle = scene.add.text(ui(480), ui(490), '', { fontFamily: UI.font, fontSize: font(13), color: '#ffda86',
      backgroundColor: '#193249', padding: { x: ui(13), y: ui(5) }, fontStyle: 'bold' })
      .setDepth(57).setOrigin(0.5).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.switch());
    this.line = scene.add.text(ui(480), ui(518), '', { fontFamily: UI.font, fontSize: font(12), color: '#c1d8e3' })
      .setDepth(57).setOrigin(0.5);
    this.layout();
  }

  switch(): void {
    if (!this.allowed()) return;
    if (this.mode === 'classic') { this.moveList(); return; }
    this.open = !this.open;
    this.layout();
  }

  private layout(): void {
    this.bar.setExpanded(this.open);
    this.toggle.setX(ui(this.open ? 562 : 480));
    this.toggle.setText(this.mode === 'classic' ? 'Tab    出招表' : this.open ? 'Tab    收起' : 'Tab    技能盘');
    this.line.setVisible(!this.open);
  }

  draw(sim: FightSim, keys: KeyBinding): void {
    if (this.open) return;
    const w = sim.state, p1 = w.fighters[0];
    const latest = sim.skillFeedback[0];
    let message = '';
    if (latest && w.phase === 'fight' && w.frame - latest.frame < 68 && latest.reason !== 'phase') {
      const id = sim.skillAvailability(0, latest.slot).moveId;
      const move = sim.effectiveMoves(p1).find(item => item.id === id);
      if (move) message = latest.reason === 'ready' ? move.name : move.name + '  ·  ' + SKILL_REASON[latest.reason];
    } else if (this.stage <= 1 && w.round === 1 && w.frame < 475 && (w.phase === 'fight' || w.phase === 'intro')) {
      message = `${keyLabel(keys.Left)} / ${keyLabel(keys.Right)} 移动    ${keyLabel(keys.Up)} 跳    按住 ${keyLabel(p1.facing === 1 ? keys.Left : keys.Right)} 防御    ${keyLabel(keys.A)} / ${keyLabel(keys.B)} 轻击    ${keyLabel(keys.C)} / ${keyLabel(keys.D)} 重击    Esc 暂停`;
    }
    if (this.line.text !== message) this.line.setText(message);
  }
}
