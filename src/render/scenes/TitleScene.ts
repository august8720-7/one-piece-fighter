import Phaser from 'phaser';
import { Btn } from '@core/index';
import { characters } from '@characters/index';
import { sfx } from '../../audio/Sfx';
import { getInputHub } from '@input/InputHub';
import { areAnimeInterfacesReady, loadAnimeInterfaces, spriteFrame } from '../assets';
import { sharedDownloads, warmFightDownloads } from '../assetDownloads';
import { FixedStep } from '../FixedStep';
import { ui } from '../screen';
import { UI, drawPanel } from '../ui/MenuList';
import { keyLabel } from '@input/keymap';
import { PAD_HINTS } from '@input/gamepad';
import { PORT, harbor, heroArt, loadPortArt, compass, portButton, portText } from '../ui/portArt';
import { watchPortRecords, portAvailable, portSelection, portRecords, portTrials, PORT_PICKS } from '../ui/portFlow';
import { formatTime } from '../ui/portRun';
import { progressStorage, SAVE_WARNING } from '../ui/progressStorage';
import { adoptPresentation, readPresentation, type PresentationData } from '../presentation';
import { TITLE_CHARACTER_IDS } from '../ui/titleRoster';
import { CREW_EDITION, CREW_PLAYABLE } from '../../characters/crewEdition';

export class TitleScene extends Phaser.Scene {
  private step = new FixedStep();
  private canSail = false;
  private leaving = false;
  private ready = false;

  constructor() {
    super('Title');
  }

  init(data: PresentationData = {}): void { this.ready = false; adoptPresentation(this.registry, data); }

  preload(): void {
    if (readPresentation(this.registry).art === 'anime') loadPortArt(this);
  }

  create(): void {
    const profile = readPresentation(this.registry);
    if (profile.art === 'anime' && !areAnimeInterfacesReady(this, TITLE_CHARACTER_IDS)) {
      this.scene.start('Preload', { p1: 'luffy', p2: 'akainu', mode: 'cpu', destination: 'Title', ...profile });
      return;
    }
    sfx().resume(); sfx().playMusic('menu');
    this.leaving = false;
    this.step = new FixedStep();
    const anime = profile.art === 'anime';
    const rosterIds = Object.keys(characters);
    this.canSail = anime && profile.scope === 'full' && portAvailable();
    if (anime) this.drawTitle();
    else {
      drawPanel(this, 'ONE PIECE FIGHTER');
      for (const [side, id] of TITLE_CHARACTER_IDS.entries()) {
        const frame = spriteFrame(this, id, 'portrait');
        if (frame) this.add.sprite(ui(side ? 775 : 185), ui(320), frame.key, frame.frame).setFlipX(!!side).setScale(ui(3));
      }
      portButton(this, 345, 321, 270, '开始游戏', 'ENTER', () => this.enterMenu());
    }
    getInputHub().gamepad?.setSolo(true);
    getInputHub().flush();
    if (anime) {
      const downloads = sharedDownloads(this.game);
      sfx().useDownloads(downloads);
      // Warm the remaining portraits. CharacterSelect gates the complete selection roster.
      void loadAnimeInterfaces(this, rosterIds, downloads).catch(() => { /* The selection gate reports and retries. */ });
      // No character ids here: title warms common bytes only. Character payloads
      // are promoted after an explicit lock in CharacterSelect.
      void warmFightDownloads(downloads).catch(() => { /* The match gate reports and retries failed resources. */ });
    }
    // Navigation-relative timing ends only after the title's controls are bound.
    this.ready = true;
    performance.mark('opf:title-ready');
  }

  private drawTitle(): void {
    const backdrop = harbor(this, 0.045);
    compass(backdrop, 59, 47, 14);
    backdrop.lineStyle(ui(1), PORT.gold, 0.55).lineBetween(ui(82), ui(62), ui(251), ui(62));
    const caption = CREW_EDITION ? `GRAND LINE   /   ${CREW_PLAYABLE.length} FIGHTERS` : 'GRAND  LINE    /    1  VS  1';
    portText(this, 81, 46, caption, 12, PORT.amber, 0, UI.mono, true);
    // Full-resolution, user-provided interface art. No additional character downloads on the title.
    heroArt(this, TITLE_CHARACTER_IDS[1], 810, 462, 279, 346, true);
    heroArt(this, TITLE_CHARACTER_IDS[0], 522, 476, 250, 315);
    const logo = (value: string, y: number, size: number, color: string) => {
      portText(this, 51, y + 6, value, size, '#952f22', 0, UI.display).setStroke('#07131e', ui(8)).setAngle(-4);
      portText(this, 48, y, value, size, color, 0, UI.display).setStroke('#07131e', ui(3)).setAngle(-4).setDepth(6);
    };
    logo('ONE PIECE', 135, 73, '#fff7e2');
    logo('FIGHTER', 213, 91, '#ffca59');
    const hub = getInputHub();
    const recordText = portText(this, 53, 280, '', 14, PORT.cream);
    const warning = portText(this, 49, 455, SAVE_WARNING, 12, PORT.amber);
    const refreshScore = () => {
      const selected = portRecords().lastHero(PORT_PICKS);
      const best = portRecords().get(selected);
      const score = best.bestFrames !== null ? '最快通关  ' + formatTime(best.bestFrames)
        : best.wins > 0 ? '最佳连胜  ' + best.wins + ' / 6' : '单局决胜，连赢六场通关';
      const hero = characters[selected]?.name ?? '';
      const stars = portTrials().stars(selected);
      warning.setVisible(this.canSail && progressStorage.warning);
      recordText.setText(this.canSail ? (best.wins ? hero + '    /    ' : '') + score + (stars ? `    ·    ${stars} 星` : '')
        : '本地双人   /   人机对战');
    };
    refreshScore();
    this.events.once('shutdown', watchPortRecords(refreshScore));
    const start = portButton(this, 44, 343, 282, this.canSail ? '港口连战' : '开始游戏', '', () => this.enterMenu(this.canSail));
    const more = this.canSail ? portButton(this, 44, 401, 282, '更多模式', '', () => this.enterMenu(), false) : null;
    let lastPad: boolean | undefined;
    const sound = sfx();
    const soundButton = portText(this, 49, 497, '', 13, PORT.cream, 0, UI.font, true).setInteractive({ useHandCursor: true });
    const refresh = () => {
      const pad = hub.displayKeys?.p1 === PAD_HINTS;
      if (pad !== lastPad) {
        lastPad = pad;
        start.hint.setText(pad ? '手柄 X  ›' : 'ENTER / 手柄 X  ›');
        more?.hint.setText((pad ? '手柄 A' : keyLabel(hub.keyConfig.p1.B)) + '   /   双人 · 训练');
      }
      const state = sound.hudState();
      soundButton.setText(sound.muted || state === 'locked' ? '开启声音' : state === 'ready' ? '关闭声音' : '声音设置');
    };
    soundButton.on('pointerdown', () => {
      if (sound.hudState() === 'ready') sound.toggleMute();
      else if (sound.muted || sound.hudState() === 'locked') void sound.enableSound().catch(() => undefined);
      else this.scene.start('Settings', { back: 'Title', backData: readPresentation(this.registry) });
    });
    refresh();
    this.events.on('update', refresh);
    this.events.once('shutdown', () => this.events.off('update', refresh));
    if (CREW_EDITION) {
      portText(this, 143, 497, '选人后   F2 试听台词    /    F3 练连招', 13, PORT.muted);
    } else {
      portText(this, 135, 497, '经典版 1.0  ↗', 13, PORT.muted).setInteractive({ useHandCursor: true })
        .on('pointerdown', () => window.location.assign(new URL('v1/', window.location.href).href));
    }
    if (typeof window !== 'undefined' && /^\/one-piece\/(index\.html)?$/.test(window.location?.pathname ?? '')) {
      portText(this, 269, 497, '← AUGust 主页', 13, PORT.cream).setInteractive({ useHandCursor: true })
        .on('pointerdown', () => window.location.assign('/#work'));
    }
    portText(this, 910, 497, '海 港    /    黄 昏', 12, PORT.cream, 1);
  }

  private enterMenu(sail = false): void {
    if (this.leaving) return;
    this.leaving = true;
    sfx().unlock();
    sfx().play('menu_confirm');
    const profile = readPresentation(this.registry);
    if (sail) this.scene.start('CharacterSelect', portSelection(portRecords().lastHero(PORT_PICKS), profile));
    else this.scene.start('Menu', profile);
  }

  override update(_t: number, dt: number): void {
    if (!this.ready) return;
    const steps = this.step.advance(dt);
    const hub = getInputHub();
    for (let i = 0; i < steps; i++) {
      const e = hub.edges();
      if ((e.p1 | e.p2) & (Btn.Start | Btn.A | Btn.B | Btn.C | Btn.D)) {
        this.enterMenu(this.canSail && !!((e.p1 | e.p2) & (Btn.Start | Btn.A)));
        return;
      }
    }
  }
}
