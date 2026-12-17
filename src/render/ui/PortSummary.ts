import type Phaser from 'phaser';
import { Btn, type InputFrame } from '@core/index';
import { characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { sfx } from '../../audio/Sfx';
import { ui } from '../screen';
import { UI } from './MenuList';
import { LEVEL_NAME, type PortResult } from './portFlow';
import { difficultyAt, formatTime } from './portRun';
import { PORT, compass, harbor, heroArt, portButton, portText, routeStrip } from './portArt';
import type { MatchReport } from './matchReport';
import { ROLE_PLAYSTYLES } from './rolePlaystyles';
import { portInsight } from './portInsight';

export type PortAction = 'continue' | 'pick' | 'home' | 'spar';

/** A single confirm always moves forward, or starts a clean new run after a defeat. */
export class PortSummary {
  private leaving = false;
  private detail = false;
  private readonly stats: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle)[] = [];
  private readonly toggle: Phaser.GameObjects.Text;
  private readonly cursor: Phaser.GameObjects.Text;
  private choice = 0;
  private readonly locations = [351, 400, 444];
  private readonly actions: PortAction[] = ['continue', 'pick'];
  constructor(scene: Phaser.Scene, result: PortResult, report: MatchReport | undefined, private readonly act: (action: PortAction) => void) {
    const { run, state, best, lastFoe } = result;
    const cleared = state === 'clear', won = state === 'next', next = run.foes[run.wins];
    const g = harbor(scene, 0.16);
    g.fillStyle(0x06192b, 0.9).fillRect(0, 0, ui(443), ui(540));
    compass(g, 48, 41, 13);
    portText(scene, 72, 40, '港口连战    /    ' + characters[run.hero]!.name, 16, PORT.amber, 0, UI.font, true);
    const spar = result.state === 'spar';
    const title = spar ? (result.sparWon ? '练习获胜' : '练习结束') : cleared ? '六战全胜' : won ? `第 ${run.wins} 战告捷` : '挑战结束';
    portText(scene, 41, 98, title, 41, PORT.cream, 0, UI.display, true);
    const improved = result.timeRecord || result.streakRecord;
    const resultText = spar ? `对手  ${characters[lastFoe]!.name}     练习不计入纪录` : cleared ? '通关用时   ' + formatTime(run.frames) :
      won ? `击败 ${characters[lastFoe]!.name}    /    本战 ${formatTime(result.boutFrames)}` :
        `止步第 ${run.wins + 1} 战    /    败给 ${characters[lastFoe]!.name}`;
    portText(scene, 45, 144, resultText, 15, PORT.muted);
    const personal = cleared && best.bestFrames !== null ? '最快 ' + formatTime(best.bestFrames) : '最佳 ' + best.wins + ' 连胜';
    portText(scene, 45, 187, (spar ? '上次  ' : '本次  ') + run.wins + ' 连胜', 20, PORT.cream, 0, UI.font, true);
    portText(scene, 401, 187, (improved ? '新纪录   ' : '') + personal, 15, improved ? PORT.amber : PORT.muted, 1, UI.font, true);
    g.lineStyle(ui(1), 0xb1d6dd, 0.27).lineBetween(ui(45), ui(211), ui(403), ui(211));
    routeStrip(scene, run.foes, run.wins, 68, 247, 62, !won && !cleared);
    const caption = won && next ? `下一战   ${characters[next]!.name}    ·    ${LEVEL_NAME[difficultyAt(run.wins)]}` :
      cleared ? '换一名选手，或挑战更短的通关用时' : '重来会从第一战开始，个人纪录保留';
    portText(scene, 46, 311, caption, 14, PORT.muted);
    portButton(scene, 57, this.locations[0]!, 339, won ? '挑战下一位' : cleared ? '再闯一次' : '重新挑战', 'ENTER   ›', () => this.commit('continue'));
    if (state === 'failed' || spar) {
      this.actions.splice(1, 0, 'spar');
      portButton(scene, 57, this.locations[1]!, 339, '再练本战', '不计纪录', () => this.commit('spar'), false);
    }
    portButton(scene, 57, this.locations[this.actions.length - 1]!, 339, '更换选手', '重新出发', () => this.commit('pick'), false);
    this.cursor = portText(scene, 28, this.locations[0]!, '›', 30, PORT.amber, 0, UI.display);
    portText(scene, 46, 488, '回首页    Esc', 13, PORT.muted).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.commit('home'));
    heroArt(scene, won && next ? next : run.hero, 694, 448, 357, 371, won);
    const focus = won && next ? next : run.hero;
    const tip = report ? portInsight(report[0], report[1], spar ? result.sparWon : won || cleared) : ROLE_PLAYSTYLES[focus]?.win;
    portText(scene, 691, 479, tip ?? characters[focus]!.name, 14, PORT.cream, 0.5, UI.font, true)
      .setBackgroundColor('#0d2335').setPadding(ui(14), ui(6));
    this.toggle = portText(scene, 399, 488, '本战数据   Tab', 13, PORT.amber, 1).setInteractive({ useHandCursor: true });
    this.toggle.on('pointerdown', () => this.showStats());
    if (report) {
      const plate = scene.add.rectangle(ui(691), ui(255), ui(382), ui(275), 0x061728, 0.97).setDepth(9).setStrokeStyle(ui(1), 0xe4b868, 0.7);
      this.stats.push(plate);
      const label = (x: number, y: number, str: string, color: string, align = 0) =>
        this.stats.push(portText(scene, x, y, str, 15, color, align, UI.font, true).setDepth(10));
      label(527, 153, '本战数据', PORT.cream);
      label(727, 153, characters[run.hero]!.name, PORT.amber, 0.5);
      label(823, 153, characters[lastFoe]!.name, '#9dd9ee', 0.5);
      const rows = [['命中次数', 'hits'], ['最长连击', 'longest'], ['连段最高伤害', 'bestDamage'], ['成功防御', 'blocks'], ['破招命中', 'counters']] as const;
      rows.forEach(([title, field], i) => {
        const y = 200 + i * 37;
        label(527, y, title, PORT.muted);
        label(727, y, String(report[0][field]), PORT.cream, 0.5);
        label(823, y, String(report[1][field]), PORT.cream, 0.5);
      });
      for (const obj of this.stats) obj.setVisible(false);
    } else this.toggle.setVisible(false);
    scene.input.keyboard?.addCapture('TAB');
    scene.events.once('shutdown', () => scene.input.keyboard?.removeCapture('TAB'));
    scene.input.keyboard?.on('keydown-TAB', (event: KeyboardEvent) => { if (!event.repeat) this.showStats(); });
    scene.input.keyboard?.on('keydown-ESC', () => this.detail ? this.showStats() : this.commit('home'));
    getInputHub().flush();
  }

  private showStats(): void {
    if (this.leaving || !this.stats.length) return;
    this.detail = !this.detail;
    for (const obj of this.stats) obj.setVisible(this.detail);
    this.toggle.setText(this.detail ? '收起数据   Tab' : '本战数据   Tab');
  }
  private commit(action: PortAction): void {
    if (this.leaving) return;
    this.leaving = true;
    sfx().play('menu_confirm');
    this.act(action);
  }
  update(frame: InputFrame): void {
    const bits = frame.p1 | frame.p2;
    if (bits & Btn.B) return this.detail ? this.showStats() : this.commit('home');
    if (bits & (Btn.Up | Btn.Down)) {
      this.choice = (this.choice + (bits & Btn.Up ? -1 : 1) + this.actions.length) % this.actions.length;
      this.cursor.setY(ui(this.locations[this.choice]!));
      sfx().play('menu_move');
    }
    if (bits & (Btn.Start | Btn.A)) this.commit(this.actions[this.choice]!);
  }
}
