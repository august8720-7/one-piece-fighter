import type Phaser from 'phaser';
import { moveTitle } from '../../characters/crewEdition';
import { Btn, type FightSim, type ControlMode } from '@core/index';
import { keyLabel, type KeyBinding } from '@input/keymap';
import { PAD_HINTS } from '@input/gamepad';
import { font, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { skillReason, type SkillBar, type SkillClicks } from './SkillBar';
import { fightHint } from './fightHint';

const POINTER_INPUTS = [
  ['←', Btn.Left], ['→', Btn.Right], ['蹲', Btn.Down], ['跳', Btn.Up],
  ['轻拳', Btn.A], ['轻脚', Btn.B], ['重拳', Btn.C], ['重脚', Btn.D],
  ['翻滚', Btn.A | Btn.B], ['觉醒', Btn.Awakening],
] as const;

/** Only solo matches use this compact view. Training and local co-op keep all nine direct controls. */
export class CombatDock {
  private readonly toggle: Phaser.GameObjects.Text;
  private readonly line: Phaser.GameObjects.Text;
  private readonly mouseToggle: Phaser.GameObjects.Text;
  private readonly pauseButton: Phaser.GameObjects.Text;
  private readonly buttons: Phaser.GameObjects.Text[] = [];
  private mouse = false;
  private open = false;
  private nextAdvice = 0;
  private advice = '';
  private highlighted = 0;
  private pad = false;
  private readonly preference: { mouse: boolean };
  get compact(): boolean { return !this.open; }
  get usingMouse(): boolean { return this.mouse; }

  constructor(scene: Phaser.Scene, private readonly bar: SkillBar, private readonly mode: ControlMode,
    private readonly stage: number, private readonly allowed: () => boolean, private readonly moveList: () => void,
    private readonly clicks: SkillClicks, pause: () => void, preference = { mouse: false }, private readonly training = false,
    awakening = false) {
    this.preference = preference;
    this.mouse = preference.mouse;
    this.open = (this.training || this.mouse) && this.mode === 'simple';
    this.toggle = scene.add.text(ui(480), ui(490), '', { fontFamily: UI.font, fontSize: font(13), color: '#ffda86',
      backgroundColor: '#193249', padding: { x: ui(13), y: ui(5) }, fontStyle: 'bold' })
      .setDepth(57).setOrigin(0.5).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.switch());
    this.line = scene.add.text(ui(480), ui(518), '', { fontFamily: UI.font, fontSize: font(12), color: '#c1d8e3' })
      .setDepth(57).setOrigin(0.5);
    const control = (label: string, x: number, y: number, width: number) =>
      scene.add.text(ui(x), ui(y), label, { fontFamily: UI.font, fontSize: font(13), color: UI.text, align: 'center',
        fixedWidth: ui(width), padding: { y: ui(5) }, backgroundColor: '#193249' })
        .setDepth(57).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this.mouseToggle = control('鼠标操作', 496, 490, 78).on('pointerdown', () => this.toggleMouse());
    this.pauseButton = control('暂停', 572, 490, 60).on('pointerdown', () => { if (this.allowed()) pause(); });
    POINTER_INPUTS.forEach(([name, action], i) => {
      const blowback = action === Btn.Awakening && !awakening;
      const label = blowback ? '吹飞' : name;
      const bits = blowback ? Btn.C | Btn.D : action;
      const button = control(label, 508 + i * 46, 521, 43);
      const release = () => { this.clicks.release(); button.setBackgroundColor(this.highlighted === bits ? '#735025' : '#193249'); };
      button.on('pointerdown', () => {
        if (!this.mouse || !this.allowed()) return;
        this.clicks.hold(bits);
        button.setBackgroundColor('#006a69');
      }).on('pointerup', release).on('pointerout', release);
      this.buttons.push(button);
    });
    this.layout();
  }

  toggleMouse(): void {
    if (!this.allowed()) return;
    this.mouse = !this.mouse;
    this.preference.mouse = this.mouse;
    this.open = (this.training || this.mouse) && this.mode === 'simple';
    this.layout();
  }

  highlight(bits: number): void {
    if (bits === this.highlighted) return;
    this.highlighted = bits;
    this.buttons.forEach((button, i) => {
      const next = POINTER_INPUTS[i]![1] === bits;
      button.setBackgroundColor(next ? '#735025' : '#193249').setColor(next ? '#ffe1a1' : UI.text);
    });
    this.bar.highlight(bits);
  }

  switch(): void {
    if (!this.allowed()) return;
    if (this.training) { this.toggleMouse(); return; }
    if (this.mode === 'classic') { this.moveList(); return; }
    this.open = !this.open;
    this.mouse = this.preference.mouse = false;
    this.layout();
  }

  private layout(): void {
    this.clicks.release();
    this.bar.setExpanded(this.open, this.mouse);
    this.toggle.setVisible(!this.training && (!this.mouse || this.mode === 'classic')).setX(ui(this.open ? 523 : 403));
    this.mouseToggle.setVisible(this.training || this.mouse || !this.open).setText(this.mouse ? '收起' : '鼠标操作')
      .setX(ui(this.open ? 528 : 496));
    this.pauseButton.setX(ui(this.open ? 603 : 572));
    for (const button of this.buttons) button.setVisible(this.mouse);
    this.toggle.setText((this.pad ? '视图键   ' : 'Tab    ') + (this.mode === 'classic' ? '出招表' : this.open ? '收起' : '技能盘'));
    this.line.setVisible(!this.training && !this.open && !this.mouse);
  }

  draw(sim: FightSim, keys: KeyBinding): void {
    if (this.pad !== (keys === PAD_HINTS)) {
      this.pad = keys === PAD_HINTS;
      this.nextAdvice = 0;
      this.layout();
    }
    if (this.open || this.training) return;
    const w = sim.state, p1 = w.fighters[0];
    const latest = sim.skillFeedback[0];
    let message = '';
    if (this.mode==='simple' && (p1.iceTime || w.fighters[1].iceTime)) {
      message = fightHint(sim, keys);
    } else if (latest && w.phase === 'fight' && w.frame - latest.frame < 68 && latest.reason !== 'phase') {
      const move = sim.skillMove(p1, latest.slot);
      message = !move ? skillReason('missing') : latest.reason === 'ready' ? moveTitle(move) : moveTitle(move) + '  ·  ' + skillReason(latest.reason, move);
    } else if (this.stage === 2 && (w.phase === 'fight' || w.phase === 'intro')) {
      message = `按住后方向 ${keyLabel(p1.facing === 1 ? keys.Left : keys.Right)} 防御    对手换边后，防御方向也要换`;
    } else if (this.stage <= 1 && w.round === 1 && w.frame < 475 && (w.phase === 'fight' || w.phase === 'intro')) {
      const skills = !this.pad && this.mode==='simple' ? [1,4,7].map(i =>
        [i,i+1,i+2].map(slot=>keyLabel(keys[('Skill'+slot) as keyof KeyBinding])).join(' ')).join('  /  ') : '';
      message = `${keyLabel(keys.Left)} / ${keyLabel(keys.Right)} 移动    ${keyLabel(keys.Up)} 跳    ${keyLabel(p1.facing === 1 ? keys.Left : keys.Right)} 防御    ${keyLabel(keys.Roll)} 翻滚    ${keyLabel(keys.A)} / ${keyLabel(keys.B)} 轻击    ${keyLabel(keys.C)} / ${keyLabel(keys.D)} 重击    ${skills ? '技能   '+skills : (this.pad ? '菜单键' : 'Esc')+' 暂停'}`;
    } else if (this.mode === 'simple' && w.phase === 'fight' && (this.stage <= 1 || this.stage === 3 || this.stage === 5)) {
      // Keep advice readable while the player approaches. A real confirm overrides the cadence.
      if (w.frame >= this.nextAdvice || (p1.hasHit && w.fighters[1].justHit)) {
        this.advice = fightHint(sim, keys);
        this.nextAdvice = w.frame + (p1.hasHit ? 20 : 72);
      }
      message = this.advice;
    }
    if (this.line.text !== message) {
      this.line.setText(message);
      this.line.setScale(Math.min(1, ui(900) / Math.max(1, this.line.width)));
    }
  }
}
