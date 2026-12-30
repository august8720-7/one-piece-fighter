import type Phaser from 'phaser';
import { Btn, type InputFrame } from '@core/index';
import { characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { PAD_HINTS } from '@input/gamepad';
import { sfx } from '../../audio/Sfx';
import { ui } from '../screen';
import { interfaceFrame } from '../assets';
import { UI } from './MenuList';
import { LEVEL_NAME, arenaLabel, portTrials, type PortResult, type PortTrial } from './portFlow';
import { difficultyAt, formatTime } from './portRun';
import { MAX_STARS, verdictNote } from './portTrial';
import { PORT, compass, harbor, heroArt, portButton, portText, routeStrip, star } from './portArt';
import type { MatchReport } from './matchReport';
import { ROLE_PLAYSTYLES } from './rolePlaystyles';
import { portInsight } from './portInsight';
import { progressStorage, SAVE_WARNING } from './progressStorage';

export type PortAction = 'continue' | 'pick' | 'home' | 'spar';

/** A single confirm always moves forward, or starts a clean new run after a defeat. */
export class PortSummary {
  private leaving = false;
  private detail = false;
  private readonly stats: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image)[] = [];
  private readonly showHero: ((visible: boolean) => void) | undefined;
  private readonly toggle: Phaser.GameObjects.Text;
  private readonly cursor: Phaser.GameObjects.Text;
  private readonly buttons: ReturnType<typeof portButton>[];
  private readonly home: Phaser.GameObjects.Text;
  private pad = false;
  private choice = 0;
  private inputAge = 0;
  private readonly locations = [351, 400, 444];
  private readonly actions: Exclude<PortAction, 'home'>[] = ['continue', 'pick'];
  constructor(scene: Phaser.Scene, result: PortResult, report: MatchReport | undefined, private readonly act: (action: PortAction) => void,
    trial?: PortTrial) {
    const { run, state, best, lastFoe } = result;
    if (progressStorage.warning) portText(scene, 46, 516, SAVE_WARNING, 12, PORT.amber);
    const cleared = state === 'clear', won = state === 'next', next = run.foes[run.wins];
    const g = harbor(scene, 0.16);
    g.fillStyle(0x06192b, 0.9).fillRect(0, 0, ui(443), ui(540));
    compass(g, 48, 41, 13);
    portText(scene, 72, 40, '港口连战    /    ' + characters[run.hero]!.name, 16, PORT.amber, 0, UI.font, true);
    const spar = result.state === 'spar';
    const title = spar ? (result.sparWon ? '练习获胜' : '练习结束') : cleared ? '六战全胜' : won ? `第 ${run.wins} 战告捷` : '挑战结束';
    portText(scene, 41, 92, title, 40, PORT.cream, 0, UI.display, true);
    const improved = result.timeRecord || result.streakRecord;
    const resultText = spar ? `对手  ${characters[lastFoe]!.name}     练习不计入纪录` : cleared ? '通关用时   ' + formatTime(run.frames) :
      won ? `击败 ${characters[lastFoe]!.name}    /    本战 ${formatTime(result.boutFrames)}` :
        `止步第 ${run.wins + 1} 战    /    败给 ${characters[lastFoe]!.name}`;
    portText(scene, 45, 131, resultText, 14, PORT.muted);
    if (trial) {
      // Three stars of this bout: win, arena goal, pace. A fresh star is brighter than a kept one.
      const stars = scene.add.graphics().setDepth(5);
      let left = 46;
      for (const line of trial.lines) {
        star(stars, left + 8, 162, 8, line.earned, line.fresh ? 0xfff2c4 : PORT.gold);
        const label = portText(scene, left + 22, 162, line.label, 13,
          line.fresh ? PORT.amber : line.earned || line.met ? PORT.cream : PORT.muted, 0, UI.font, line.earned);
        left += 22 + label.width / ui(1) + 16;
      }
      portText(scene, 46, 184, verdictNote(trial), 12, trial.fresh > 0 ? PORT.amber : PORT.muted);
      portText(scene, 401, 184, `历史集星  ${trial.heroStars} / ${MAX_STARS}`, 12, PORT.amber, 1, UI.font, true);
      if (trial.grade) {
        const badge = scene.add.graphics().setDepth(5);
        badge.fillStyle(0x061728, 0.88).fillCircle(ui(906), ui(58), ui(31));
        badge.lineStyle(ui(2), PORT.gold, 0.9).strokeCircle(ui(906), ui(58), ui(31));
        portText(scene, 906, 57, trial.grade.grade, 40, PORT.amber, 0.5, UI.display, true);
        portText(scene, 866, 48, `本趟评级  ·  ${trial.grade.stars} 星`, 13, PORT.cream, 1, UI.font, true);
        portText(scene, 866, 69, (trial.grade.record ? '新纪录   ' : '') + '最佳评级  ' + trial.grade.best, 12,
          trial.grade.record ? PORT.amber : PORT.muted, 1);
      }
    }
    const personal = cleared && best.bestFrames !== null ? '最快 ' + formatTime(best.bestFrames) : '最佳 ' + best.wins + ' 连胜';
    portText(scene, 45, 208, (spar ? '上次  ' : '本次  ') + run.wins + ' 连胜' + (trial ? `  ·  ${trial.runStars} 星` : ''), 17, PORT.cream, 0, UI.font, true);
    portText(scene, 401, 208, (improved ? '新纪录   ' : '') + personal, 13, improved ? PORT.amber : PORT.muted, 1, UI.font, true);
    g.lineStyle(ui(1), 0xb1d6dd, 0.27).lineBetween(ui(45), ui(225), ui(403), ui(225));
    if (trial) portText(scene, 222, 225, '  各战历史集星  ', 10, PORT.muted, 0.5).setBackgroundColor('#0a1c2e');
    routeStrip(scene, run.foes, run.wins, 68, 254, 62, !won && !cleared, trial ? portTrials().marks(run.hero) : undefined);
    const caption = won && next ? `下一战   ${arenaLabel(run.wins)}  ·  ${characters[next]!.name}  ·  ${LEVEL_NAME[difficultyAt(run.wins)]}` :
      cleared ? trial?.grade?.hint ?? '换一名选手，或挑战更短的通关用时' : '重来会从第一战开始，个人纪录保留';
    portText(scene, 46, 315, caption, 14, PORT.muted);
    if (state === 'failed' || spar) this.actions.splice(1, 0, 'spar');
    const labels = { continue: won ? '挑战下一位' : cleared ? '再闯一次' : '重新挑战', spar: '再练本战', pick: '更换选手' };
    this.buttons = this.actions.map((action, i) =>
      portButton(scene, 57, this.locations[i]!, 339, labels[action], '', () => this.commit(action), i === 0));
    this.cursor = portText(scene, 28, this.locations[0]!, '›', 30, PORT.amber, 0, UI.display);
    // Never put an action that ends a run under the last mouse skill or direction.
    this.home = portText(scene, 400, 40, '回首页    Esc', 13, PORT.muted, 1).setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.detail ? this.showStats() : this.commit('home'));
    portText(scene, 46, 488, '↑ ↓   切换选项', 13, PORT.muted);
    this.showHero = heroArt(scene, won && next ? next : run.hero, 694, 460, 357, 371, won);
    const focus = won && next ? next : run.hero;
    const tip = report ? portInsight(report[0], report[1], spar ? result.sparWon : won || cleared) : ROLE_PLAYSTYLES[focus]?.win;
    portText(scene, 691, 479, tip ?? characters[focus]!.name, 14, PORT.cream, 0.5, UI.font, true)
      .setBackgroundColor('#0d2335').setPadding(ui(14), ui(6));
    this.toggle = portText(scene, 399, 488, '本战数据   Tab', 13, PORT.amber, 1).setInteractive({ useHandCursor: true });
    this.toggle.on('pointerdown', () => { if (this.inputAge >= 12) this.showStats(); });
    if (report) {
      const plate = scene.add.rectangle(ui(691), ui(273), ui(388), ui(324), 0x061728, 0.95).setDepth(9).setStrokeStyle(ui(1), 0xe4b868, 0.72);
      this.stats.push(plate);
      const label = (x: number, y: number, str: string, color: string, align = 0) =>
        this.stats.push(portText(scene, x, y, str, 15, color, align, UI.font, true).setDepth(10));
      label(522, 154, '本战数据', PORT.cream);
      this.stats.push(portText(scene, 522, 187, '第 ' + (won || cleared ? run.wins : run.wins + 1) + ' 战', 12, PORT.muted).setDepth(10));
      for (const [side, id] of [run.hero, lastFoe].entries()) {
        const x = side ? 823 : 717, artwork = interfaceFrame(scene, id, 'portrait');
        if (artwork) {
          const face = scene.add.image(ui(x), ui(153), artwork.key, artwork.frame).setDepth(10).setFlipX(!!side);
          face.setScale(ui(52) / Math.max(face.width, face.height));
          this.stats.push(face);
        }
        label(x, 194, characters[id]!.name, side ? '#9dd9ee' : PORT.amber, 0.5);
      }
      const rows = [['命中次数', 'hits'], ['最长连击', 'longest'], ['单招或连招最高伤害', 'bestDamage'], ['成功防御', 'blocks'], ['破招命中', 'counters']] as const;
      rows.forEach(([title, field], i) => {
        const y = 235 + i * 41;
        this.stats.push(scene.add.rectangle(ui(691), ui(y - 20), ui(338), ui(1), 0x98c1dc, 0.17).setDepth(10));
        label(522, y, title, PORT.muted);
        label(717, y, String(report[0][field]), PORT.cream, 0.5);
        label(823, y, String(report[1][field]), PORT.cream, 0.5);
      });
      for (const obj of this.stats) obj.setVisible(false);
    } else this.toggle.setVisible(false);
    scene.input.keyboard?.addCapture('TAB');
    scene.events.once('shutdown', () => scene.input.keyboard?.removeCapture('TAB'));
    scene.input.keyboard?.on('keydown-TAB', (event: KeyboardEvent) => {
      if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) this.showStats();
    });
    scene.input.keyboard?.on('keydown-ESC', (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (this.detail) this.showStats();
      else this.commit('home');
    });
    getInputHub().flush();
    this.showChoice();
  }

  private showChoice(): void {
    this.pad = getInputHub().displayKeys?.p1 === PAD_HINTS;
    this.cursor.setY(ui(this.locations[this.choice]!));
    const confirm = this.pad ? '手柄 X  ›' : 'ENTER  ›';
    this.buttons.forEach((button, i) => {
      const active = this.choice === i;
      button.select(active);
      const note = this.actions[i] === 'spar' ? '不计纪录' : this.actions[i] === 'pick' ? '重新出发' : '';
      button.hint.setText(active ? (note && note + '   ') + confirm : note);
    });
    this.home.setText((this.detail ? '返回' : '回首页') + (this.pad ? '    手柄 A' : '    Esc'));
    this.toggle.setVisible(this.stats.length > 0)
      .setText((this.detail ? '收起数据' : '本战数据') + (this.pad ? '   手柄 Y' : '   Tab'));
  }

  private showStats(): void {
    if (this.leaving || !this.stats.length) return;
    this.detail = !this.detail;
    this.showHero?.(!this.detail);
    for (const obj of this.stats) obj.setVisible(this.detail);
    this.showChoice();
  }
  private commit(action: PortAction): void {
    if (this.leaving) return;
    this.leaving = true;
    sfx().play('menu_confirm');
    this.act(action);
  }
  update(frame: InputFrame): void {
    // Filter the tail of a mash across the KO cut. Dedicated menu keys work immediately.
    const bits = (frame.p1 | frame.p2) & (this.inputAge++ < 12 ? Btn.Start | Btn.Up | Btn.Down : -1);
    if (bits & Btn.B) return this.detail ? this.showStats() : this.commit('home');
    if (bits & Btn.C) return this.showStats();
    if (bits & (Btn.Up | Btn.Down)) {
      this.choice = (this.choice + (bits & Btn.Up ? -1 : 1) + this.actions.length) % this.actions.length;
      this.showChoice();
      sfx().play('menu_move');
    }
    if (this.pad !== (getInputHub().displayKeys?.p1 === PAD_HINTS)) this.showChoice();
    if (bits & (Btn.Start | Btn.A)) this.commit(this.actions[this.choice]!);
  }
}
