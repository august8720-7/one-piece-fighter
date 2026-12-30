import Phaser from 'phaser';
import { LOGIC_FPS, MAX_METER, METER_STOCK, type HitEvent, type WorldState, type ControlModes } from '@core/index';
import { LAYOUT_H as SCREEN_H, LAYOUT_W as SCREEN_W } from '../screen';
import { layoutGroup } from '../ui/layoutGroup';
import { UI } from '../ui/MenuList';
import { interfaceFrame } from '../assets';
import { reducedMotion } from '../motionPrefs';
import { comboBeat, comboTier, POP_FRAMES } from './comboBeat';
import { knockoutSlowMotion } from '../fx/impactFeel';

const BAR_W = 336;
const BAR_H = 26;
const BAR_Y = 16;
const MARGIN = 16;
const METER_W = 264;
const METER_H = 16;
const METER_Y = SCREEN_H - 56;
const PLATE_H = 72;
const PORTRAIT_SIZE = 52;
const PORTRAIT_GAP = 12;
const ANIME = {
  text: '#f1eee5', mutedText: '#a7b8c3', ink: '#101b24', cyanText: '#8dcbd7',
  plate: 0x061827, border: 0x49677b, hpEmpty: 0x253949,
  hpFull: 0x52deb3, hpMid: 0xffc661, hpLow: 0xff6369, hpLag: 0xb74952,
  meterEmpty: 0x203441, meterFull: 0xffcd55, meterPartial: 0x67d6e7, marker: 0xffcd55,
};

/** HUD：顶栏血条 + 底部气槽。血条必须一眼能认出来，不能做成细白线。 */
export class Hud {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly timerText: Phaser.GameObjects.Text;
  private readonly roundText: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private readonly callout: Phaser.GameObjects.Graphics | null;
  private calloutTitle = '';
  private readonly hint: Phaser.GameObjects.Text;
  private readonly combo: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly meterText: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly hpText: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly nameText: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly names: [string, string];
  private lag: [number, number] = [1, 1];
  private lastFrame = 0;
  /** beat counts logic frames since the count last rose, which drives the counter's pulse. */
  private readonly comboShow = [
    { hits: 0, dmg: 0, ttl: 0, beat: 0, rapid: false },
    { hits: 0, dmg: 0, ttl: 0, beat: 0, rapid: false },
  ];

  private readonly quotes: [readonly string[], readonly string[]];
  private quoteText: Phaser.GameObjects.Text;
  private quoteFor: string | null = null;
  private readonly flagText: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly sourceText: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, names: [string, string], quotes: [readonly string[], readonly string[]] = [[], []], private readonly theme: 'classic' | 'anime' = 'classic', characterIds?: [string, string], private readonly controlModes: ControlModes = ['classic', 'classic'], onContinue?: () => void) {
    const existing = new Set(scene.children.list);
    const anime = theme === 'anime';
    this.quotes = quotes;
    this.names = names;
    this.gfx = scene.add.graphics().setDepth(50).setScrollFactor(0);
    if (anime) for (const side of [0, 1] as const) {
      const x = side === 0 ? MARGIN : SCREEN_W - MARGIN - PORTRAIT_SIZE;
      scene.add.rectangle(x, 10, PORTRAIT_SIZE, PORTRAIT_SIZE, side ? 0x143c50 : 0x48232c).setOrigin(0)
        .setStrokeStyle(1, side ? 0x54c9e8 : 0xfb6a72).setDepth(51).setScrollFactor(0);
      const art = characterIds ? interfaceFrame(scene, characterIds[side], 'portrait') : null;
      if (art) {
        const portrait = scene.add.image(x + PORTRAIT_SIZE / 2, 10 + PORTRAIT_SIZE / 2, art.key, art.frame)
          .setOrigin(0.5).setFlipX(side === 1).setDepth(52).setScrollFactor(0);
        portrait.setScale(PORTRAIT_SIZE / Math.max(portrait.width, portrait.height));
      } else {
        scene.add.text(x + PORTRAIT_SIZE / 2, 36, '头像缺失', { fontFamily: UI.font, fontSize: '10px', color: ANIME.mutedText })
          .setOrigin(0.5).setDepth(52).setScrollFactor(0);
      }
    }
    this.quoteText = scene.add
      .text(SCREEN_W / 2, 300, '', { fontFamily: UI.font, fontSize: '18px', color: anime ? ANIME.text : '#fff6d0' })
      .setOrigin(0.5)
      .setDepth(60)
      .setScrollFactor(0)
      .setVisible(false);
    const nameStyle = { fontFamily: UI.font, fontSize: '16px', color: anime ? ANIME.text : '#fff6d0', fontStyle: 'bold' };
    this.nameText = [
      scene.add.text(MARGIN, BAR_Y + BAR_H + 6, names[0], nameStyle).setDepth(51).setScrollFactor(0),
      scene.add
        .text(SCREEN_W - MARGIN, BAR_Y + BAR_H + 6, names[1], nameStyle)
        .setOrigin(1, 0)
        .setDepth(51)
        .setScrollFactor(0),
    ];

    this.timerText = scene.add
      .text(SCREEN_W / 2, 5, '99', { fontFamily: UI.display, fontSize: '36px', color: anime ? UI.title : '#fff6d0', fontStyle: 'bold' })
      .setOrigin(0.5, 0)
      .setDepth(51)
      .setScrollFactor(0)
      .setStroke(anime ? ANIME.ink : '#2a1c12', 5);
    this.roundText = scene.add
      .text(SCREEN_W / 2, 46, '', { fontFamily: UI.font, fontSize: '14px', color: anime ? ANIME.mutedText : '#c9b27a' })
      .setOrigin(0.5, 0)
      .setDepth(51)
      .setScrollFactor(0);

    this.callout = anime ? scene.add.graphics().setDepth(59).setScrollFactor(0).setVisible(false) : null;
    this.banner = scene.add
      .text(SCREEN_W / 2, anime ? 205 : 199, '', { fontFamily: UI.display, fontSize: anime ? '49px' : '61px', color: anime ? '#ffda87' : '#ffd60a', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(60)
      .setScrollFactor(0)
      .setVisible(false)
      .setStroke(anime ? ANIME.ink : '#2a1c12', anime ? 2 : 8);
    this.hint = scene.add
      .text(SCREEN_W / 2, 268, '', { fontFamily: UI.font, fontSize: '16px', color: anime ? ANIME.text : '#e0fbfc' })
      .setOrigin(0.5)
      .setDepth(60)
      .setScrollFactor(0)
      .setVisible(false);

    if (onContinue) {
      this.hint.setBackgroundColor('#0d1c2c').setPadding(12, 6).setInteractive({ useHandCursor: true }).on('pointerdown', onContinue);
    }
    const comboStyle = { fontFamily: UI.font, fontSize: '20px', color: UI.title, fontStyle: 'bold', stroke: '#0a1726', strokeThickness: 4 };
    this.combo = [
      scene.add.text(MARGIN, 119, '', comboStyle).setDepth(55).setScrollFactor(0).setVisible(false),
      scene.add.text(SCREEN_W - MARGIN, 119, '', { ...comboStyle, align: 'right' }).setOrigin(1, 0).setDepth(55).setScrollFactor(0).setVisible(false),
    ];
    const meterStyle = { fontFamily: UI.font, fontSize: '16px', color: anime ? ANIME.cyanText : '#ffd60a', fontStyle: 'bold' };
    this.meterText = [
      scene.add.text(MARGIN + METER_W + 10, METER_Y - 2, '', meterStyle).setDepth(51).setScrollFactor(0),
      scene.add
        .text(SCREEN_W - MARGIN - METER_W - 10, METER_Y - 2, '', meterStyle)
        .setOrigin(1, 0)
        .setDepth(51)
        .setScrollFactor(0),
    ];
    const hpStyle = { fontFamily: UI.font, fontSize: '14px', color: anime ? ANIME.text : '#fff6d0' };
    this.hpText = [
      scene.add.text(MARGIN + 8, BAR_Y + 3, '', hpStyle).setDepth(52).setScrollFactor(0).setStroke(anime ? ANIME.ink : '#2a1c12', 3),
      scene.add
        .text(SCREEN_W - MARGIN - 8, BAR_Y + 3, '', hpStyle)
        .setOrigin(1, 0)
        .setDepth(52)
        .setScrollFactor(0)
        .setStroke(anime ? ANIME.ink : '#2a1c12', 3),
    ];
    const flagStyle = { fontFamily: UI.font, fontSize: '13px', color: anime ? '#d8b99b' : '#ff9f1c' };
    this.flagText = [
      scene.add.text(MARGIN, BAR_Y + BAR_H + 24, '', flagStyle).setDepth(52).setScrollFactor(0),
      scene.add
        .text(SCREEN_W - MARGIN, BAR_Y + BAR_H + 24, '', flagStyle)
        .setOrigin(1, 0)
        .setDepth(52)
        .setScrollFactor(0),
    ];
    this.sourceText = scene.add
      .text(8, anime ? 142 : SCREEN_H - 8, '', { fontFamily: UI.mono, fontSize: '10px', color: anime ? '#93a6b5' : '#5c6b7a' })
      .setOrigin(0, anime ? 0 : 1)
      .setDepth(52)
      .setScrollFactor(0);
    this.sourceText.setVisible(false);
    const foreground = [this.banner, this.hint, ...this.combo, ...(this.callout ? [this.callout] : [])];
    const top = new Set<Phaser.GameObjects.GameObject>(foreground);
    layoutGroup(scene, scene.children.list.filter(node => !existing.has(node) && !top.has(node)), 50);
    layoutGroup(scene, foreground, 72);
  }

  onEvents(events: readonly HitEvent[], steps: number): void {
    for (const s of this.comboShow) s.beat += steps;
    for (const e of events) {
      if (e.kind !== 'hit') continue;
      const s = this.comboShow[e.attacker]!;
      if (e.comboHits !== s.hits || s.ttl <= 0) {
        s.rapid = s.ttl > 0 && s.hits >= 2 && e.comboHits > s.hits
          && s.beat < POP_FRAMES && comboTier(e.comboHits) === comboTier(s.hits);
        s.beat = 0;
      }
      s.hits = e.comboHits;
      s.dmg = e.comboDamage;
      s.ttl = 90;
    }
    for (const s of this.comboShow) if (s.ttl > 0) s.ttl -= steps;
  }

  // Phaser preserves Graphics commands. Rebuild only when a gauge, win mark or layout changes.
  private painted = false;
  private compact = false;
  private portStage = false;
  private readonly hp = [0, 0];
  private readonly meters = [0, 0];
  private readonly wins = [0, 0];

  private updateGauges(w: WorldState, compact: boolean, portStage: boolean): void {
    const elapsed = Math.max(0, w.frame - this.lastFrame);
    this.lastFrame = w.frame;
    let dirty = !this.painted || this.compact !== compact || this.portStage !== portStage;
    for (const i of [0, 1] as const) {
      const f = w.fighters[i];
      const ratio = Math.max(0, f.hp / f.def.maxHp);
      const lag = this.lag[i];
      this.lag[i] = lag > ratio ? Math.max(ratio, lag - 0.006 * elapsed) : ratio;
      const meter = compact || this.controlModes[i] === 'classic' ? f.meter : -1;
      if (lag !== this.lag[i] || this.hp[i] !== f.hp || this.meters[i] !== meter || this.wins[i] !== w.wins[i]) {
        this.hp[i] = f.hp;
        this.meters[i] = meter;
        this.wins[i] = w.wins[i];
        dirty = true;
      }
    }
    if (!dirty) return;
    this.painted = true;
    this.compact = compact;
    this.portStage = portStage;
    const g = this.gfx;
    const anime = this.theme === 'anime';
    g.clear();

    if (anime) {
      g.fillStyle(ANIME.plate, 0.89).fillRect(0, 0, SCREEN_W, PLATE_H);
      g.fillStyle(0x0e2437).fillRect(0, 0, SCREEN_W, 9);
      g.fillStyle(ANIME.border, 0.68).fillRect(0, PLATE_H - 1, SCREEN_W, 1);
      // A narrow pennant brackets the clock. Team colours stop at its bevels.
      g.fillStyle(0x061827).fillRect(436, 0, 88, PLATE_H);
      for (const side of [0, 1] as const) {
        const x = (v: number) => side ? SCREEN_W - v : v;
        const accent = side ? 0x55d1ec : 0xff6970;
        g.fillStyle(accent).fillRect(side ? SCREEN_W - 425 : MARGIN, 3, 425 - MARGIN, 3);
        g.fillTriangle(x(425), 3, x(430), 3, x(425), 6);
        g.fillStyle(0x061827).fillTriangle(x(419), 72, x(436), 72, x(436), 0);
        g.lineStyle(1, 0xffce70, 0.75).lineBetween(x(437), 5, x(422), 66);
        g.lineStyle(1, 0x7093a6, 0.45).lineBetween(x(442), 5, x(427), 66);
        for (let tick = 0; tick < 3; tick++) {
          const sx = 407 - tick * 7;
          g.lineStyle(2, accent, 0.7 - tick * 0.18).lineBetween(x(sx), 49, x(sx - 4), 62);
        }
      }
      g.fillStyle(ANIME.plate, 0.88).fillRect(0, METER_Y - 16, SCREEN_W, SCREEN_H - (METER_Y - 16));
      g.fillStyle(ANIME.border, 0.55).fillRect(0, METER_Y - 16, SCREEN_W, 1);
    } else {
      g.fillStyle(0x07080c, 0.72).fillRect(0, 0, SCREEN_W, PLATE_H);
      g.fillStyle(0xc9a227, 1).fillRect(0, 0, SCREEN_W, 3);
      g.fillStyle(0xe63946, 1).fillRect(0, 3, SCREEN_W, 3);
      g.fillStyle(0x07080c, 0.7).fillRect(0, METER_Y - 16, SCREEN_W, SCREEN_H - (METER_Y - 16));
      g.fillStyle(0xc9a227, 0.85).fillRect(0, SCREEN_H - 4, SCREEN_W, 4);
    }

    for (let i = 0; i < 2; i++) {
      const f = w.fighters[i]!;
      const ratio = Math.max(0, f.hp / f.def.maxHp);

      const barMargin = MARGIN + (anime ? PORTRAIT_SIZE + PORTRAIT_GAP : 0);
      const x0 = i === 0 ? barMargin : SCREEN_W - barMargin - BAR_W;
      g.fillStyle(anime ? 0x0c151d : 0x000000, 1).fillRect(x0 - 3, BAR_Y - 3, BAR_W + 6, BAR_H + 6);
      g.fillStyle(anime ? ANIME.hpEmpty : 0x3d2a2a, 1).fillRect(x0, BAR_Y, BAR_W, BAR_H);

      const drawBar = (r: number, color: number) => {
        const wpx = Math.max(0, Math.round(BAR_W * r));
        if (wpx <= 0) return;
        const x = i === 0 ? x0 + BAR_W - wpx : x0;
        g.fillStyle(color, 1).fillRect(x, BAR_Y, wpx, BAR_H);
      };
      drawBar(this.lag[i]!, anime ? ANIME.hpLag : 0x9b2226);
      const fill = anime ? ratio <= 0.25 ? ANIME.hpLow : ratio <= 0.5 ? ANIME.hpMid : ANIME.hpFull
        : ratio <= 0.25 ? 0xe63946 : ratio <= 0.5 ? 0xf4a261 : 0xffd60a;
      drawBar(ratio, fill);
      if (anime) {
        g.fillStyle(0xffffff, 0.28).fillRect(x0, BAR_Y, BAR_W, 2);
        g.fillStyle(0x04293b, 0.17).fillRect(x0, BAR_Y + BAR_H - 7, BAR_W, 7);
        for (let n = 1; n < 8; n++) {
          const tick = x0 + BAR_W * n / 8;
          const size = n % 2 ? 3 : 6;
          g.fillStyle(0x0b1925, 0.53).fillTriangle(tick - 2, BAR_Y + BAR_H, tick + 2, BAR_Y + BAR_H, tick, BAR_Y + BAR_H - size);
        }
      }
      g.lineStyle(2, anime ? ANIME.border : 0xfff6d0, anime ? 0.95 : 0.9).strokeRect(x0 - 2, BAR_Y - 2, BAR_W + 4, BAR_H + 4);

      const hp = Math.max(0, Math.ceil(f.hp));
      this.nameText[i]!.setText(this.names[i]!).setPosition(i === 0 ? x0 : x0 + BAR_W, BAR_Y + BAR_H + 6).setOrigin(i === 0 ? 0 : 1, 0);
      this.hpText[i]!.setText(`${hp}`).setPosition(i === 0 ? x0 + 8 : x0 + BAR_W - 8, BAR_Y + 3).setOrigin(i === 0 ? 0 : 1, 0);

      for (let r = 0; r < (portStage ? 0 : 2); r++) {
        const won = w.wins[i]! > r;
        const mx = anime ? i === 0 ? x0 + BAR_W - 40 - r * 16 : x0 + 40 + r * 16 : i === 0 ? x0 + BAR_W + 11 + r * 16 : x0 - 17 - r * 16;
        const my = anime ? BAR_Y + BAR_H + 15 : BAR_Y + BAR_H / 2;
        g.fillStyle(0x000000, 0.65).fillCircle(mx, my, 6);
        g.fillStyle(anime ? won ? ANIME.marker : 0x354753 : won ? 0xffd60a : 0x3a3a5a, 1).fillCircle(mx, my, 4);
      }

      if (compact || this.controlModes[i] === 'classic') {
        const mx0 = i === 0 ? MARGIN : SCREEN_W - MARGIN - METER_W;
        g.fillStyle(anime ? 0x0c151d : 0x000000, 1).fillRect(mx0 - 3, METER_Y - 3, METER_W + 6, METER_H + 6);
        g.fillStyle(anime ? ANIME.meterEmpty : 0x2a1f12, 1).fillRect(mx0, METER_Y, METER_W, METER_H);
        const stocks = Math.floor(f.meter / METER_STOCK);
        const segW = METER_W / (MAX_METER / METER_STOCK);
        for (let s = 0; s < MAX_METER / METER_STOCK; s++) {
          if (anime && s > 0) g.fillStyle(0x071522).fillRect(mx0 + s * segW - 2, METER_Y, 4, METER_H);
          const fillAmt = Math.max(0, Math.min(1, (f.meter - s * METER_STOCK) / METER_STOCK));
          const sx = i === 0 ? mx0 + s * segW : mx0 + METER_W - (s + 1) * segW;
          const wpx = Math.round((segW - 4) * fillAmt);
          const fx = i === 0 ? sx + 2 : sx + (segW - 2) - wpx;
          g.fillStyle(anime ? fillAmt >= 1 ? ANIME.meterFull : ANIME.meterPartial : fillAmt >= 1 ? 0xffd60a : 0xf77f00, 1).fillRect(fx, METER_Y + 2, wpx, METER_H - 4);
        }
        g.lineStyle(2, anime ? ANIME.border : 0xc9b27a, 0.75).strokeRect(mx0 - 2, METER_Y - 2, METER_W + 4, METER_H + 4);
        this.meterText[i]!.setText(anime ? `${stocks} 气` : `${stocks}`).setVisible(true);
      } else this.meterText[i]!.setVisible(false);
    }
  }

  draw(w: WorldState, extras?: { armor?: [boolean, boolean]; source?: string; opening?: boolean; practice?: boolean;
    portStage?: number; compact?: boolean; spar?: boolean }): void {
    const anime = this.theme === 'anime';
    this.updateGauges(w, !!extras?.compact, !!extras?.portStage);
    const barMargin = MARGIN + (anime ? PORTRAIT_SIZE + PORTRAIT_GAP : 0);
    for (let i = 0; i < 2; i++) {
      const f = w.fighters[i]!;
      const x0 = i === 0 ? barMargin : SCREEN_W - barMargin - BAR_W;
      const flags: string[] = [];
      if (f.install) flags.push(`${f.install === 'gear2' ? '二档' : f.install === 'labubu_mischief_drive' ? '顽皮冲劲' : '强化'} ${Math.ceil(f.installFrames / 60)}s`);
      if (f.fatigueFrames > 0) flags.push('疲劳');
      if (f.burnFrames > 0) flags.push(`灼烧 ${Math.ceil(f.burnFrames / 60)}s`);
      if (f.state === 'block_stand' || f.state === 'block_crouch') flags.push('防御');
      if (f.armorBroken && f.state === 'attack') flags.push('霸体已用');
      else if (extras?.armor?.[i]) flags.push('霸体');
      const nameWidth = this.nameText[i]!.width + 14;
      this.flagText[i]!.setText(flags.join('  ')).setPosition(i === 0 ? x0 + nameWidth : x0 + BAR_W - nameWidth, BAR_Y + BAR_H + 8).setOrigin(i === 0 ? 0 : 1, 0);

      const cs = this.comboShow[i]!;
      const t = this.combo[i]!;
      if (cs.ttl > 0 && cs.hits >= 2) {
        const beat = comboBeat(cs.hits, cs.beat, reducedMotion(), cs.rapid);
        t.setText(`${cs.hits} 连击${beat.mark}\n${cs.dmg} 伤害`).setVisible(true).setAlpha(Math.min(1, cs.ttl / 20)).setScale(beat.scale);
        // Phaser setColor redraws the text texture even when the colour is unchanged.
        if (t.style.color !== beat.color) t.setColor(beat.color);
      } else {
        t.setVisible(false);
      }
    }

    const seconds = Math.ceil(w.timer / LOGIC_FPS);
    this.timerText.setText(w.timer < 0 ? '∞' : String(seconds));
    if (anime) {
      const color = w.timer >= 0 && seconds <= 10 ? '#ff807a' : UI.title;
      if (this.timerText.style.color !== color) this.timerText.setColor(color);
    }
    this.roundText.setText(extras?.spar ? '练习战' : extras?.portStage ? `第 ${extras.portStage} / 6 战` : `ROUND ${w.round}`);
    this.sourceText.setText(extras?.source ? `素材 ${extras.source}` : '');

    switch (w.phase) {
      case 'intro':
        if (extras?.portStage) {
          this.showBanner(w.round > 1 ? '平局再战' : extras.spar ? '练习战' : `第 ${extras.portStage} 战`,
            extras.spar ? '本战不计入连胜' : '');
          break;
        }
        this.showBanner(extras?.opening ? '对战准备' : w.phaseFrame < 40 ? `ROUND ${w.round}` : 'READY', extras?.opening ? '点击或按 Enter 跳过开场' : '');
        break;
      case 'fight':
        if (w.phaseFrame < (anime ? 28 : 40) && !extras?.practice) {
          this.showBanner('FIGHT!', '');
          if (anime && !reducedMotion()) {
            const alpha = Math.min(1, (28 - w.phaseFrame) / 10);
            this.banner.setAlpha(alpha);
            this.callout?.setAlpha(alpha);
          }
        }
        else this.hideBanner();
        break;
      case 'round_end': {
        const byTime = w.timer === 0;
        // Leave the first contact unobstructed. The winner appears after the slow-motion beat.
        if (anime && knockoutSlowMotion(w)) {
          if (w.phaseFrame < 4) this.hideBanner();
          else this.showBanner('K.O.', '', -60);
          break;
        }
        const sub = w.roundWinner === null ? '平局 · 本战重赛' : `${w.fighters[w.roundWinner]!.def.name} 获胜`;
        if (anime) {
          this.showBanner(byTime ? '时间到' : sub, byTime ? sub : '', -60);
        } else {
          this.showBanner(byTime ? '时间到' : knockoutSlowMotion(w) ? 'K.O.' : `ROUND ${w.round}`, sub);
        }
        this.showQuote(w, w.phaseFrame > 40);
        break;
      }
      case 'match_end': {
        if (extras?.portStage) { this.hideBanner(); break; }
        const winner = w.wins[0]! > w.wins[1]! ? 0 : 1;
        this.showBanner(`${w.fighters[winner]!.def.name} 获胜`, '点击或按 Enter 查看战报');
        this.showQuote(w, true);
        break;
      }
    }
    if (w.phase !== 'round_end' && w.phase !== 'match_end') {
      this.quoteText.setVisible(false);
      this.quoteFor = null;
    }
  }

  private showQuote(w: WorldState, visible: boolean): void {
    if (w.roundWinner === null) return;
    const key = `${w.round}:${w.roundWinner}`;
    if (this.quoteFor !== key) {
      const pool = this.quotes[w.roundWinner] ?? [];
      const q = pool.length ? pool[(w.frame + w.round) % pool.length]! : '';
      this.quoteText.setText(q ? `“${q}”` : '');
      this.quoteFor = key;
    }
    this.quoteText.setVisible(visible && this.quoteText.text.length > 0);
  }

  private showBanner(title: string, sub: string, offset = 0): void {
    this.banner.setText(title).setVisible(true).setAlpha(1);
    if (this.callout) {
      const g = this.callout.setVisible(true).setAlpha(1);
      g.setY(offset);
      this.banner.setY(205 + offset);
      this.hint.setY(268 + offset);
      if (this.calloutTitle !== title) {
        this.calloutTitle = title;
        const half = Math.min(390, Math.max(122, this.banner.width / 2 + 39));
        const x = SCREEN_W / 2;
        g.clear();
        g.fillStyle(0x051829, 0.92).fillRect(x - half + 12, 171, half * 2 - 24, 68);
        g.fillTriangle(x - half - 10, 239, x - half + 12, 171, x - half + 12, 239);
        g.fillTriangle(x + half - 12, 239, x + half + 10, 171, x + half - 12, 171);
        for (const sign of [-1, 1]) {
          const edge = x + sign * half;
          g.lineStyle(3, 0xffcf75).lineBetween(edge + 11 + sign * 6, 171, edge - 11 + sign * 6, 239);
          g.lineStyle(2, 0xffcf75, 0.63).lineBetween(edge + 8 + sign * 14, 180, edge - 8 + sign * 14, 230);
        }
      }
    }
    this.hint.setText(sub).setVisible(sub.length > 0);
  }

  private hideBanner(): void {
    this.callout?.setVisible(false);
    this.banner.setVisible(false);
    this.hint.setVisible(false);
  }

  reset(): void {
    this.painted = false;
    this.lastFrame = 0;
    this.lag = [1, 1];
    for (const combo of this.comboShow) { combo.hits = 0; combo.dmg = 0; combo.ttl = 0; combo.beat = 0; combo.rapid = false; }
    for (const text of this.combo) text.setVisible(false);
    this.quoteFor = null;
    this.quoteText.setVisible(false);
    this.hideBanner();
  }
}
