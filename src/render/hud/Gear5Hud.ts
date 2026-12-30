import type Phaser from 'phaser';
import type { FightSim } from '@core/index';
import { keyLabel, type KeyConfig } from '@input/keymap';
import { PAD_HINTS } from '@input/gamepad';
import type { AwakeningBindings } from '@input/awakening';
import { font, SCREEN_W, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { gear5Status } from './gear5Status';

/** Both classic and one-button controls share the same awakening feedback. */
export class Gear5Hud {
  private readonly labels: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  constructor(scene: Phaser.Scene) {
    this.labels = [0, 1].map(side => scene.add.text(side ? SCREEN_W - ui(14) : ui(14), ui(95), '', {
      fontFamily: UI.font, fontSize: font(11), color: '#b8cbd4', backgroundColor: '#101b24',
      padding: { x: ui(4), y: ui(2) }, wordWrap: { width: ui(310) }, align: side ? 'right' : 'left',
    }).setOrigin(side ? 1 : 0, 0).setDepth(58)) as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  }
  draw(sim: FightSim, bindings: AwakeningBindings, hideForDrill = false, humanOpponent = true, minimal = false, display?: KeyConfig): void {
    for (const side of [0, 1] as const) {
      const fighter = sim.state.fighters[side];
      const inactiveOpponent = side === 1 && !humanOpponent && !fighter.form && fighter.awakeningStarted === null &&
        !(fighter.fatigueSource === 'gear5' && fighter.fatigueFrames > 0);
      const quiet = minimal && !fighter.form && fighter.awakeningStarted === null && fighter.fatigueSource !== 'gear5'
        && sim.awakeningAvailability(side) !== 'ready' && sim.state.frame - (sim.awakeningFeedback[side]?.frame ?? -1000) > 90;
      if (hideForDrill || inactiveOpponent || quiet) { this.labels[side].setVisible(false); continue; }
      const player = side ? 'p2' : 'p1';
      const code = display?.[player] === PAD_HINTS ? 'LT' : bindings[player];
      const status = gear5Status(sim, side, code ? keyLabel(code) : '未绑定/手柄LT');
      const label = this.labels[side];
      label.setVisible(!!status);
      if (!status) continue;
      if (label.text !== status.text) label.setText(status.text);
      if (label.style.color !== status.color) label.setColor(status.color);
    }
  }
}
