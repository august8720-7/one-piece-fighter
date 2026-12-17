import type Phaser from 'phaser';
import { MAX_METER, METER_STOCK, SKILL_BUTTONS, type FightSim, type ControlModes, type PlayerIndex, type InputFrame } from '@core/index';
import { keyLabel, type Action, type KeyConfig } from '@input/keymap';
import { SCREEN_H, SCREEN_W, font, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { fightHint } from './fightHint';

export const SKILL_REASON: Record<string, string> = {
  ready: '可用', meter: '气不足', air: '空地条件不符', recovery: '硬直中',
  cancel: '尚不可取消', phase: '等待开战', missing: '技能未配置',
  form: '当前形态不可用', fatigue: '五档疲劳中',
};

function setTextIfChanged(target: Phaser.GameObjects.Text | null, value: string): void {
  if (target && target.text !== value) target.setText(value);
}

interface SkillCell {
  key: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  price: Phaser.GameObjects.Text;
  background: Phaser.GameObjects.Rectangle;
  hovering: boolean;
}

/** Each pointer press produces a single ordinary input for the next tick, even at low frame rates. */
export class SkillClicks {
  private readonly pending: [number, number] = [0, 0];
  press(side: PlayerIndex, slot: number): void { this.pending[side] = SKILL_BUTTONS[slot] ?? 0; }
  clear(): void { this.pending[0] = this.pending[1] = 0; }
  take(raw: InputFrame): InputFrame {
    const [a, b] = this.pending;
    if (!a && !b) return raw;
    this.clear();
    return {
      p1: raw.p1 | a, p2: raw.p2 | b,
      repressed: [(raw.repressed?.[0] ?? 0) | a, (raw.repressed?.[1] ?? 0) | b],
    };
  }
}

function paint(text: Phaser.GameObjects.Text, color: string): void {
  if (text.style.color !== color) text.setColor(color);
}

/** Two compact 3×3 strips live below the feet. Meter, key, cost and refusal use the live sim. */
export class SkillBar {
  private readonly cells: [SkillCell[], SkillCell[]] = [[], []];
  private readonly meters: (Phaser.GameObjects.Graphics | undefined)[] = [];
  private readonly headers: (Phaser.GameObjects.Text | undefined)[] = [];
  private readonly feedback: (Phaser.GameObjects.Text | undefined)[] = [];
  private readonly basic?: Phaser.GameObjects.Text;
  private readonly advice?: Phaser.GameObjects.Text;
  private readonly panel: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics)[] = [];
  private visible = true;

  constructor(scene: Phaser.Scene, private readonly modes: ControlModes,
    onSkill: (side: PlayerIndex, slot: number) => void, solo: boolean, openList: () => void) {
    const text = (x: number, y: number, size: number, color: string, bold = false) => scene.add.text(x, y, '', {
      fontFamily: UI.font, fontSize: font(size), color, fontStyle: bold ? 'bold' : 'normal',
    }).setOrigin(0, 0.5).setDepth(54);
    const top = SCREEN_H - ui(79);
    for (const player of [0, 1] as const) {
      if (modes[player] !== 'simple') continue;
      const left = player * SCREEN_W / 2 + ui(8);
      this.panel.push(scene.add.rectangle(left, top, ui(464), ui(79), 0x081522, 0.98).setOrigin(0).setDepth(51));
      this.meters[player] = scene.add.graphics().setDepth(52);
      this.headers[player] = text(left + ui(5), top + ui(8), 11, player ? UI.p2 : UI.p1, true);
      this.feedback[player] = text(left + ui(459), top + ui(8), 11, UI.title).setOrigin(1, 0.5)
        .setInteractive({ useHandCursor: true }).on('pointerdown', openList);
      this.panel.push(this.meters[player]!, this.headers[player]!, this.feedback[player]!);
      for (let slot = 0; slot < SKILL_BUTTONS.length; slot++) {
        const x = left + ui(slot % 3 * 155 + 1);
        const y = top + ui(26 + Math.floor(slot / 3) * 21);
        const background = scene.add.rectangle(x, y, ui(152), ui(19), 0x192f40).setOrigin(0, 0.5)
          .setDepth(53).setInteractive({ useHandCursor: true });
        const cell: SkillCell = {
          key: text(x + ui(5), y, 12, UI.title, true), name: text(x + ui(28), y, 12, UI.text),
          price: text(x + ui(148), y, 10, UI.dim).setOrigin(1, 0.5), background, hovering: false,
        };
        background.on('pointerover', () => { cell.hovering = true; });
        background.on('pointerout', () => { cell.hovering = false; });
        background.on('pointerdown', () => onSkill(player, slot));
        this.cells[player].push(cell);
        this.panel.push(background, cell.key, cell.name, cell.price);
      }
    }
    if (solo && modes[0] === 'simple') {
      this.advice = text(SCREEN_W * 0.75, SCREEN_H - ui(68), 12, '#ffda71', true).setOrigin(0.5);
      this.basic = text(SCREEN_W * 0.75, SCREEN_H - ui(22), 12, '#cee2ed').setOrigin(0.5);
      this.panel.push(this.basic, this.advice);
    }
  }

  setExpanded(value: boolean): void {
    if (this.visible === value) return;
    this.visible = value;
    for (const node of this.panel) node.setVisible(value);
    if (!value) for (const row of this.cells) for (const cell of row) cell.hovering = false;
  }

  draw(sim: FightSim, keys: KeyConfig, coached = false): void {
    if (!this.visible) return;
    const world = sim.state;
    if (this.basic) {
      const bind = keys.p1;
      const back = world.fighters[0].facing === 1 ? bind.Left : bind.Right;
      const movement = [bind.Left, bind.Right].map(keyLabel).join('/');
      const tip = `${movement} 移动    ${keyLabel(bind.Up)} 跳    按住 ${keyLabel(back)} 防守    ${keyLabel(bind.Roll)} 翻滚    Esc 暂停`;
      setTextIfChanged(this.basic, tip);
      this.basic.setScale(Math.min(1, ui(452) / this.basic.width));
      const strikes = `${keyLabel(bind.A)} / ${keyLabel(bind.B)} 轻击    ${keyLabel(bind.C)} / ${keyLabel(bind.D)} 重击`;
      if (this.advice) {
        setTextIfChanged(this.advice, coached ? strikes : fightHint(sim, bind));
        this.advice.setScale(Math.min(1, ui(452) / Math.max(1, this.advice.width)));
      }
    }
    for (const player of [0, 1] as const) {
      if (this.modes[player] !== 'simple') continue;
      const fighter = world.fighters[player], moves = sim.effectiveMoves(fighter);
      const latest = sim.skillFeedback[player];
      const age = latest ? world.frame - latest.frame : Infinity;
      let hint = '点击或按键出招    F11 招式表';
      this.cells[player].forEach((cell, slot) => {
        const state = sim.skillAvailability(player, slot);
        const move = moves.find(item => item.id === state.moveId);
        const code = keys[player === 0 ? 'p1' : 'p2'][`Skill${slot + 1}` as Action];
        const cost = (move?.meterCost ?? 0) / METER_STOCK;
        const name = move?.name ?? '未配置';
        const active = !!move && fighter.moveId === move.id && (fighter.state === 'attack' || fighter.state === 'throw');
        const pressed = latest?.slot === slot && age < 15;
        const color = active ? 0x006a69 : pressed ? 0x754234 : cell.hovering ? 0x34566c : state.available ? 0x20394b : 0x122433;
        if (cell.background.fillColor !== color) cell.background.setFillStyle(color);
        setTextIfChanged(cell.key, code ? keyLabel(code) : '—');
        setTextIfChanged(cell.price, cost ? `${cost}气` : '');
        setTextIfChanged(cell.name, name);
        const inset = Math.max(ui(25), cell.key.width + ui(11));
        cell.name.setX(cell.background.x + inset);
        cell.name.setScale(Math.min(1, (ui(143) - inset - cell.price.width) / Math.max(1, cell.name.width)));
        paint(cell.key, state.available || active ? '#ffda71' : '#a2b7c4');
        paint(cell.name, active || state.available ? '#f3f6fa' : '#97acba');
        if (latest?.slot === slot && age < 75) hint = `${name}    ${latest.reason === 'ready' ? '已出招' : SKILL_REASON[latest.reason]}`;
        if (cell.hovering && age >= 75) hint = `${name}    ${SKILL_REASON[state.reason]}`;
      });
      const meter = fighter.meter;
      const left = player * SCREEN_W / 2 + ui(100);
      const bar = this.meters[player]!.clear();
      for (let n = 0; n < MAX_METER / METER_STOCK; n++) {
        const x = left + ui(n * 44), y = SCREEN_H - ui(74);
        const fill = Math.min(1, Math.max(0, meter / METER_STOCK - n));
        bar.fillStyle(0x284152).fillRect(x, y, ui(41), ui(6));
        if (fill) bar.fillStyle(fill === 1 ? 0xffcd55 : 0x67d6e7).fillRect(x, y, ui(41) * fill, ui(6));
      }
      setTextIfChanged(this.headers[player]!, `P${player + 1}  气 ${(meter / METER_STOCK).toFixed(2)}`);
      setTextIfChanged(this.feedback[player]!, hint);
    }
  }
}
