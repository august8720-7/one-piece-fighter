import Phaser from 'phaser';
import { matchControls } from '../ui/matchControls';
import { sfx } from '../../audio/Sfx';
import { characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { spriteFrame } from '../assets';
import { FixedStep } from '../FixedStep';
import { SCREEN_H, SCREEN_W, font, ui } from '../screen';
import { MenuList, UI, drawPanel } from '../ui/MenuList';
import type { FightSceneData } from './FightScene';
import { adoptPresentation, readPresentation } from '../presentation';
import type { MatchReport } from '../ui/matchReport';
import { comboFor } from '../ui/comboPractice';
import { PortSummary } from '../ui/PortSummary';
import { loadPortArt } from '../ui/portArt';
import { portStart, portSelection, portFight, type PortResult, type PortTrial } from '../ui/portFlow';

export interface ResultData extends FightSceneData {
  winner: 0 | 1;
  wins: readonly [number, number];
  report?: MatchReport;
  portResult?: PortResult;
  portTrial?: PortTrial;
}

export class ResultScene extends Phaser.Scene {
  private step = new FixedStep();
  private menu!: MenuList;
  private data_!: ResultData;
  private port: PortSummary | null = null;

  constructor() {
    super('Result');
  }

  init(data: ResultData): void {
    this.port = null;
    this.data_ = { ...data, ...adoptPresentation(this.registry, data) };
  }

  preload(): void {
    if (this.data_.portResult) loadPortArt(this);
  }

  create(): void {
    this.step = new FixedStep();
    const d = this.data_;
    sfx().resume(); sfx().playMusic(d.mode === 'cpu' && d.winner === 1 ? 'defeat' : 'victory');
    const result = d.portResult;
    if (result) {
      const profile = readPresentation(this.registry);
      this.port = new PortSummary(this, result, d.report, action => {
        if (action === 'home') this.scene.start('Title', profile);
        else if (action === 'pick') this.scene.start('CharacterSelect', portSelection(result.run.hero, profile));
        else if (action === 'spar') {
          this.scene.start('Preload', { ...portFight(result.run, profile, getInputHub().controlModes), portSpar: true });
        }
        else {
          const run = result.state === 'next' ? result.run : portStart(result.run.hero);
          this.scene.start('Preload', portFight(run, profile, getInputHub().controlModes));
        }
      }, d.portTrial);
      return;
    }
    const winnerId = d.winner === 0 ? d.p1 : d.p2;
    const name = characters[winnerId]?.name ?? winnerId;
    const who = d.mode === 'cpu' && d.winner === 1 ? 'CPU' : `P${d.winner + 1}`;
    const difficulty = { easy: '简单', normal: '普通', hard: '困难' }[d.difficulty ?? 'normal'];
    const match = d.mode === 'cpu' ? `人机对战   /   ${difficulty}` : '本地双人';
    drawPanel(this, '对战结果', match);
    const accent = characters[winnerId]?.color ?? (d.winner === 0 ? 0xe63946 : 0xf4a261);
    const flare = this.add.graphics().setDepth(1);
    flare.fillStyle(accent, 0.12).fillCircle(SCREEN_W - ui(205), ui(258), ui(184));
    flare.lineStyle(ui(3), accent, 0.42).strokeCircle(SCREEN_W - ui(205), ui(258), ui(148));
    flare.lineStyle(ui(1), 0xffd75a, 0.32).strokeCircle(SCREEN_W - ui(205), ui(258), ui(168));
    const art = spriteFrame(this, winnerId, 'win');
    if (art) {
      const pose = this.add.sprite(SCREEN_W - ui(200), SCREEN_H - ui(16), art.key, art.frame).setOrigin(0.5, 1).setFlipX(d.winner === 1);
      pose.setScale(Math.min(ui(360) / pose.height, ui(358) / pose.width)).setDepth(2);
    } else if (readPresentation(this.registry).art === 'anime') {
      this.add.text(SCREEN_W - ui(200), SCREEN_H / 2, '胜利动作资源不可用', { fontFamily: UI.font, fontSize: font(16), color: UI.dim }).setOrigin(0.5);
    }
    const label = (x: number, y: number, value: string, size: number, color: string, bold = false) =>
      this.add.text(ui(x), ui(y), value, { fontFamily: UI.font, fontSize: font(size), color,
        fontStyle: bold ? 'bold' : 'normal' }).setOrigin(0, 0.5).setDepth(3);
    label(74, 125, `${who}   ${name}  获胜`, 29, d.winner ? UI.p2 : UI.p1, true);
    label(74, 171, `${characters[d.p1]?.name ?? d.p1}     ${d.wins[0]}  —  ${d.wins[1]}     ${characters[d.p2]?.name ?? d.p2}`, 20, UI.text, true);
    if (d.report) {
      const rows = [
        ['命中次数', 'hits'], ['最长连击', 'longest'], ['单次连段最高伤害', 'bestDamage'],
        ['防住攻击', 'blocks'], ['破招命中', 'counters'],
      ] as const;
      this.add.rectangle(ui(273), ui(276), ui(432), ui(154), UI.panel, 0.83).setDepth(1);
      label(76, 216, '本场统计', 13, UI.dim);
      label(335, 216, 'P1', 13, UI.p1, true);
      label(420, 216, d.mode === 'cpu' ? 'CPU' : 'P2', 13, UI.p2, true);
      rows.forEach(([title, field], i) => {
        const y = 242 + i * 24;
        label(76, y, title, 14, '#d6e5ef');
        label(335, y, String(d.report![0][field]), 15, UI.text, true);
        label(420, y, String(d.report![1][field]), 15, UI.text, true);
      });
    }
    const options = [{ label: '再来一局' }, { label: '重新选人' }, { label: '回到首页' }];
    const combo = comboFor(d.p1);
    if (combo && d.mode === 'cpu' && d.art === 'anime' && d.scope === 'full') {
      options.push({ label: `练习${characters[d.p1]!.name}的连招    /    ${combo.title}` });
    }
    this.menu = new MenuList(this, ui(95), ui(370), options, 34, '18px');
    getInputHub().flush();
  }

  override update(_t: number, dt: number): void {
    const steps = this.step.advance(dt);
    const hub = getInputHub();
    for (let i = 0; i < steps; i++) {
      if (this.port) { this.port.update(hub.edges()); continue; }
      const action = this.menu.update(hub.edges());
      if (action === 'select') {
        const d = this.data_;
        const diff = d.difficulty ? { difficulty: d.difficulty } : {};
        const tutorial = d.tutorial ? { tutorial: true } : {};
        // A match freezes its controls, but a rematch intentionally adopts any
        // preference changed since then (the established settings behavior).
        const controlModes = matchControls(d.mode, getInputHub().controlModes);
        const profile = readPresentation(this.registry);
        if (this.menu.index === 0) this.scene.start('Preload', { p1: d.p1, p2: d.p2, mode: d.mode, controlModes, ...diff, ...tutorial, ...profile } satisfies FightSceneData);
        else if (this.menu.index === 1) this.scene.start('CharacterSelect', { mode: d.mode, p1: d.p1, p2: d.p2, controlModes: getInputHub().controlModes, ...diff, ...tutorial, ...profile });
        else if (this.menu.index === 3) {
          const combo = comboFor(d.p1);
          if (!combo) return;
          this.scene.start('Preload', {
            ...profile, mode: 'training', p1: d.p1, p2: combo.opponent, rolePractice: combo.id,
            controlModes: matchControls('training', getInputHub().controlModes),
            practiceOrigin: { mode: d.mode, p2: d.p2, controlModes: getInputHub().controlModes,
              difficulty: d.difficulty ?? 'normal', tutorial: false },
          } satisfies FightSceneData);
        }
        else this.scene.start('Title', profile);
        return;
      }
      if (action === 'back') {
        const d = this.data_;
        const diff = d.difficulty ? { difficulty: d.difficulty } : {};
        const tutorial = d.tutorial ? { tutorial: true } : {};
        this.scene.start('CharacterSelect', {
          mode: d.mode, p1: d.p1, p2: d.p2,
          controlModes: getInputHub().controlModes,
          ...diff, ...tutorial, ...readPresentation(this.registry),
        });
        return;
      }
    }
  }
}
