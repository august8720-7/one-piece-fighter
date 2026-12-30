import Phaser from 'phaser';
import { Btn, type ControlModes, type InputFrame } from '@core/index';
import { characters } from '@characters/index';
import { CREW_EDITION, CREW_PLAYABLE } from '../../characters/crewEdition';
import { getInputHub } from '@input/InputHub';
import { keyLabel } from '@input/keymap';
import type { Difficulty } from '../../ai/types';
import { sfx } from '../../audio/Sfx';
import { sharedDownloads, warmFightDownloads } from '../assetDownloads';
import { areAnimeInterfacesReady, interfaceFrame, spriteFrame } from '../assets';
import { FixedStep } from '../FixedStep';
import { adoptPresentation, readPresentation, type PresentationData } from '../presentation';
import { SCREEN_W, font, ui } from '../screen';
import { UI, drawPanel } from '../ui/MenuList';
import { characterSelectLayout } from '../ui/characterSelectLayout';
import { controlModeLabel, matchControls } from '../ui/matchControls';
import { moveRosterCursor, rosterDifficultyDirection } from '../ui/rosterNavigation';
import { VoiceSubtitles } from '../ui/VoiceSubtitles';
import { fighterBrief } from '../ui/fighterBrief';
import { comboFor } from '../ui/comboPractice';
import { practicesFor } from '../ui/rolePractice';
import { PortPicker } from '../ui/PortPicker';
import { portAvailable, portFight } from '../ui/portFlow';
import { arenaChoice } from '../stage/arenaChoice';
import { ARENA_NAMES } from '../stage/arenaNames';
import type { FightSceneData, GameMode } from './FightScene';

interface Data extends PresentationData {
  p1?: string;
  p2?: string;
  mode: GameMode;
  difficulty?: Difficulty;
  tutorial?: boolean;
  practice?: boolean;
  portSelect?: boolean;
  controlModes?: ControlModes;
}

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const DIFF_LABEL: Record<Difficulty, string> = { easy: '简单 EASY', normal: '普通 NORMAL', hard: '困难 HARD' };
const PLAYER_COLORS = [0xff5464, 0x49cce8] as const;
const IDS = CREW_EDITION ? [...CREW_PLAYABLE] : Object.keys(characters);

function updateText(target: Phaser.GameObjects.Text, value: string): void {
  if (target.text !== value) target.setText(value);
}

function fitPanelText(target: Phaser.GameObjects.Text, value: string): void {
  updateText(target, value);
  const scale = Math.min(1, ui(201) / Math.max(1, target.width));
  if (target.scaleX !== scale) target.setScale(scale);
}

function representativeSkills(id: string, count = 2): string {
  const def = characters[id]!;
  const names = (def.skillSlots ?? [])
    .slice(0, count)
    .map(moveId => def.moves.find(move => move.id === moveId)?.name)
    .filter((name): name is string => !!name);
  return names.length ? `代表技  ${names.join('  /  ')}` : '代表技尚未配置';
}

/** Two large current picks stay readable while the lightweight roster remains visible below. */
export class CharacterSelectScene extends Phaser.Scene {
  private entryData: Partial<Data> = {};
  private port: PortPicker | null = null;
  private ready = false;
  private step = new FixedStep();
  private mode: GameMode = 'versus';
  private cursor: [number, number] = [0, 1];
  private locked: [boolean, boolean] = [false, false];
  private cursorGfx!: Phaser.GameObjects.Graphics;
  private cursorLabels!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private status!: Phaser.GameObjects.Text;
  private countdown = -1;
  private selectionWait = 0;
  private confirmation = 0;
  private difficulty: Difficulty = 'normal';
  private tutorial = false;
  private controlModes: ControlModes = ['simple', 'simple'];
  private modesText!: Phaser.GameObjects.Text;
  private diffText: Phaser.GameObjects.Text | null = null;
  private comboButton!: Phaser.GameObjects.Text;
  private arenaButton: Phaser.GameObjects.Text | null = null;
  private portraits: [Phaser.GameObjects.Sprite | null, Phaser.GameObjects.Sprite | null] = [null, null];
  private portraitAssets: [string, string] = ['', ''];
  private unavailable!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private names!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private taglines!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private skills!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private weaknesses!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private lockLabels!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private readonly layout = characterSelectLayout(IDS.length, CREW_EDITION);

  constructor() { super('CharacterSelect'); }

  init(data: Data): void {
    this.entryData = { ...data };
    this.port = null;
    this.ready = false;
    adoptPresentation(this.registry, data);
    const modes = data?.controlModes ?? getInputHub().controlModes;
    this.controlModes = [modes[0], modes[1]];
    getInputHub().setControlModes(this.controlModes);
    this.mode = data?.mode ?? 'versus';
    getInputHub().gamepad?.setSolo(this.mode !== 'versus');
    this.difficulty = data?.difficulty ?? 'normal';
    this.tutorial = !!data?.tutorial;
    this.cursor = [
      Math.max(0, IDS.indexOf(data?.p1 ?? '')),
      data?.p2 && IDS.includes(data.p2) ? IDS.indexOf(data.p2) : Math.min(1, IDS.length - 1),
    ];
    this.locked = [false, false];
    this.countdown = -1;
    this.selectionWait = 0;
    this.confirmation = 0;
    this.diffText = null;
    this.arenaButton = null;
    this.portraits = [null, null];
    this.portraitAssets = ['', ''];
  }

  create(): void {
    const profile = readPresentation(this.registry);
    if (profile.art === 'anime' && !areAnimeInterfacesReady(this, IDS)) {
      this.scene.start('Preload', {
        ...this.entryData, ...profile,
        p1: this.entryData.p1 ?? IDS[0]!, p2: this.entryData.p2 ?? IDS[Math.min(1, IDS.length - 1)]!,
        mode: this.mode, difficulty: this.difficulty, tutorial: this.tutorial,
        controlModes: [...this.controlModes], destination: 'CharacterSelect',
      });
      return;
    }
    sfx().resume();
    sfx().playMusic('menu');
    if (this.entryData.portSelect && profile.art === 'anime' && portAvailable()) {
      this.port = new PortPicker(this, IDS[this.cursor[0]]!, run => {
        this.ready = false;
        this.scene.start('Preload', portFight(run, profile, getInputHub().controlModes));
      }, () => {
        this.ready = false;
        this.scene.start('Title', profile);
      }, id => {
        this.cursor[0] = IDS.indexOf(id);
        this.controlModes = [...getInputHub().controlModes];
        this.startRolePractice(true);
      });
      this.step = new FixedStep();
      this.ready = true;
      return;
    }
    new VoiceSubtitles(this, 99);
    const back = () => {
      if (!this.ready) return;
      this.ready = false;
      this.scene.start('Menu', readPresentation(this.registry));
    };
    this.input.keyboard?.on('keydown-ESC', back);
    this.add.text(ui(34), ui(34), '‹ 返回   Esc', {
      fontFamily: UI.font, fontSize: font(15), color: UI.text, backgroundColor: '#14283b', padding: { x: ui(10), y: ui(6) },
    }).setDepth(8).setInteractive({ useHandCursor: true }).on('pointerdown', back);
    this.step = new FixedStep();
    const twoRows = this.layout.rosterRows > 1;
    const threeRows = this.layout.rosterRows > 2;
    const sub = this.entryData.practice ? '选一个角色，按确认进入练习目录。对手会随练习自动安排。' : this.mode === 'versus'
      ? 'P1 / P2 各自选择并锁定 · 可选相同角色 · 手柄 X / Start 确认，A 取消'
      : this.mode === 'cpu'
        ? 'P1 先选自己，再选 CPU · 手柄 X / Start 确认，A 取消'
        : 'P1 先选自己，再选木桩 · 手柄 X / Start 确认，A 取消';
    drawPanel(this, this.mode === 'cpu' ? '人机对战' : this.mode === 'versus' ? '双人对战' : this.entryData.practice ? '角色练习' : this.tutorial ? '新手引导' : '自由训练', sub);

    const glow = this.add.graphics().setDepth(1);
    glow.fillStyle(0x79d7ff, 0.08).fillCircle(SCREEN_W / 2, ui(threeRows ? 152 : 196), ui(threeRows ? 52 : 96));
    glow.lineStyle(ui(2), 0xffd75a, 0.35).strokeCircle(SCREEN_W / 2, ui(threeRows ? 152 : 196), ui(threeRows ? 42 : 66));
    glow.fillStyle(0xffd75a, 0.7).fillPoints([
      new Phaser.Geom.Point(SCREEN_W / 2, ui(threeRows ? 110 : 137)),
      new Phaser.Geom.Point(SCREEN_W / 2 + ui(8), ui(threeRows ? 149 : 188)),
      new Phaser.Geom.Point(SCREEN_W / 2, ui(threeRows ? 198 : 255)),
      new Phaser.Geom.Point(SCREEN_W / 2 - ui(8), ui(threeRows ? 149 : 188)),
    ], true);
    this.add.text(SCREEN_W / 2, ui(threeRows ? 148 : 184), 'VS', {
      fontFamily: UI.font, fontSize: font(threeRows ? 28 : 34), color: UI.title, fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(5).setStroke('#2a1c12', ui(5));

    const unavailable: Phaser.GameObjects.Text[] = [];
    const names: Phaser.GameObjects.Text[] = [];
    const taglines: Phaser.GameObjects.Text[] = [];
    const skills: Phaser.GameObjects.Text[] = [];
    const weaknesses: Phaser.GameObjects.Text[] = [];
    const lockLabels: Phaser.GameObjects.Text[] = [];
    for (const player of [0, 1] as const) {
      const panel = this.layout.playerPanels[player];
      this.add.rectangle(ui(panel.x), ui(panel.y), ui(panel.width), ui(panel.height), 0x09131e, 0.88)
        .setOrigin(0).setDepth(2).setStrokeStyle(ui(2), PLAYER_COLORS[player], 0.9);
      this.add.rectangle(
        ui(player === 0 ? panel.x : panel.x + panel.width - 8), ui(panel.y), ui(8), ui(panel.height),
        PLAYER_COLORS[player], 0.9,
      ).setOrigin(0).setDepth(3);
      const portraitX = player === 0 ? panel.x + 86 : panel.x + panel.width - 86;
      const textX = player === 0 ? panel.x + 155 : panel.x + panel.width - 155;
      const originX = player === 0 ? 0 : 1;
      names.push(this.add.text(ui(textX), ui(panel.y + (threeRows ? 9 : 14)), '', {
        fontFamily: UI.font, fontSize: font(threeRows ? 22 : twoRows ? 24 : 26), color: player === 0 ? UI.p1 : UI.p2, fontStyle: 'bold',
      }).setOrigin(originX, 0).setDepth(5));
      taglines.push(this.add.text(ui(textX), ui(panel.y + (threeRows ? 39 : 46)), '', {
        fontFamily: UI.font, fontSize: font(threeRows ? 12 : 13), color: UI.text, align: player === 0 ? 'left' : 'right',
      }).setOrigin(originX, 0).setDepth(5));
      skills.push(this.add.text(ui(textX), ui(panel.y + (threeRows ? 66 : twoRows ? 79 : 73)), '', {
        fontFamily: UI.font, fontSize: font(threeRows ? 10 : twoRows ? 11 : 13), color: '#e1edf3', align: player === 0 ? 'left' : 'right',
        lineSpacing: ui(5),
      }).setOrigin(originX, 0).setDepth(5));
      weaknesses.push(this.add.text(ui(textX), ui(panel.y + 142), '', {
        fontFamily: UI.font, fontSize: font(12), color: UI.title, align: player === 0 ? 'left' : 'right',
      }).setOrigin(originX, 0).setDepth(5).setVisible(!twoRows));
      unavailable.push(this.add.text(ui(portraitX), ui(panel.y + (threeRows ? 58 : twoRows ? 71 : 94)), '界面图不可用', {
        fontFamily: UI.font, fontSize: font(13), color: UI.dim, align: 'center',
      }).setOrigin(0.5).setDepth(5));
      lockLabels.push(this.add.text(
        ui(textX), ui(panel.y + panel.height - (threeRows ? 17 : twoRows ? 20 : 16)), '',
        { fontFamily: UI.font, fontSize: font(13), color: '#101820', backgroundColor: player === 0 ? UI.p1 : UI.p2, fontStyle: 'bold' },
      ).setOrigin(originX, 0.5).setPadding(ui(8), ui(3)).setDepth(6));
    }
    this.unavailable = unavailable as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.names = names as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.taglines = taglines as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.skills = skills as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.weaknesses = weaknesses as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.lockLabels = lockLabels as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];

    this.layout.rosterTiles.forEach((tile, index) => {
      const id = IDS[index]!;
      const def = characters[id]!;
      const card = this.add.rectangle(ui(tile.x), ui(tile.y), ui(tile.width), ui(tile.height), 0x111f2b, 0.96)
        .setOrigin(0).setDepth(2).setStrokeStyle(ui(1), 0x577080, 0.8);
      const compact = this.layout.compactRoster;
      const avatarX = tile.x + (compact ? tile.width / 2 : 34);
      const avatarY = tile.y + (compact ? threeRows ? 19 : twoRows ? 25 : 31 : tile.height / 2);
      const art = this.selectionFrame(id, 'portrait');
      if (art) {
        const avatar = this.add.sprite(ui(avatarX), ui(avatarY), art.key, art.frame).setDepth(3);
        avatar.setScale(Math.min(ui(58) / Math.max(1, avatar.width), ui(compact ? threeRows ? 30 : twoRows ? 40 : 52 : 68) / Math.max(1, avatar.height)));
      } else {
        this.add.text(ui(avatarX), ui(avatarY), '界面图\n不可用', {
          fontFamily: UI.font, fontSize: font(10), color: UI.dim, align: 'center',
        }).setOrigin(0.5).setDepth(4);
      }
      this.add.text(ui(tile.x + (compact ? tile.width / 2 : 68)), ui(tile.y + (compact ? threeRows ? 36 : twoRows ? 46 : 64 : 20)), def.name, {
        fontFamily: UI.font, fontSize: font(threeRows ? 12 : compact ? 14 : 17), color: UI.text, fontStyle: 'bold',
      }).setOrigin(compact ? 0.5 : 0, 0).setDepth(4);
      if (!compact) {
        this.add.text(ui(tile.x + 68), ui(tile.y + 49), def.tagline ?? '打法待配置', {
          fontFamily: UI.font, fontSize: font(10), color: UI.dim, wordWrap: { width: ui(tile.width - 76) },
        }).setOrigin(0, 0).setDepth(4);
      }
      if (this.mode !== 'versus') {
        card.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.selectSoloByPointer(index));
      }
    });

    this.cursorGfx = this.add.graphics().setDepth(7);
    this.cursorLabels = [0, 1].map(player => this.add.text(0, 0, `P${player + 1}`, {
      fontFamily: UI.mono, fontSize: font(10), color: '#09131e',
      backgroundColor: player === 0 ? UI.p1 : UI.p2, fontStyle: 'bold',
    }).setPadding(ui(3), ui(1)).setDepth(8)) as [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    this.status = this.add.text(SCREEN_W / 2, ui(this.layout.statusY), '', {
      fontFamily: UI.font, fontSize: font(18), color: UI.accent, fontStyle: 'bold', align: 'center',
    }).setOrigin(0.5, 0).setDepth(7);
    if (this.mode === 'cpu') {
      this.diffText = this.add.text(SCREEN_W / 2, ui(this.layout.difficultyY), '', {
        fontFamily: UI.font, fontSize: font(14), color: UI.title,
      }).setOrigin(0.5, 0).setDepth(7).setInteractive({ useHandCursor: true });
      this.diffText.on('pointerdown', () => {
        if (this.countdown < 0) this.changeDifficulty(1);
      });
    }
    this.modesText = this.add.text(SCREEN_W / 2, ui(this.layout.controlsY), '', {
      fontFamily: UI.font, fontSize: font(twoRows ? 11 : 12), color: UI.text, align: 'center', lineSpacing: ui(3),
    }).setOrigin(0.5, 0).setDepth(7);
    const practiceButton = this.add.text(SCREEN_W / 2, ui(threeRows ? 193 : twoRows ? 220 : 245), 'F2   练三招', {
      fontFamily: UI.font, fontSize: font(12), color: UI.title, backgroundColor: '#152938', padding: { x: ui(8), y: ui(4) },
    }).setOrigin(0.5).setDepth(8).setInteractive({ useHandCursor: true });
    practiceButton.on('pointerdown', () => this.startRolePractice());
    this.comboButton = this.add.text(SCREEN_W / 2, ui(threeRows ? 217 : twoRows ? 247 : 276), 'F3   练连招', {
      fontFamily: UI.font, fontSize: font(12), color: '#0c1c25', fontStyle: 'bold', backgroundColor: UI.title, padding: { x: ui(10), y: ui(5) },
    }).setOrigin(0.5).setDepth(8).setInteractive({ useHandCursor: true });
    this.comboButton.on('pointerdown', () => this.startRolePractice(true));
    if (profile.art === 'anime') {
      // Free play only: the harbour ladder returned above and follows its own route of arenas.
      this.arenaButton = this.add.text(ui(922), ui(46), '', {
        fontFamily: UI.font, fontSize: font(12), color: UI.title, backgroundColor: '#152938', padding: { x: ui(8), y: ui(4) },
      }).setOrigin(1, 0.5).setDepth(8).setInteractive({ useHandCursor: true });
      this.arenaButton.on('pointerdown', () => this.changeArena(1));
      this.input.keyboard?.addCapture('F4');
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.removeCapture('F4'));
      this.input.keyboard?.on('keydown-F4', (event: KeyboardEvent) => {
        if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) this.changeArena(event.shiftKey ? -1 : 1);
      });
    }
    this.input.keyboard?.addCapture('F2,F3');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.removeCapture('F2,F3'));
    this.input.keyboard?.on('keydown-F3', (event: KeyboardEvent) => {
      if (!event.repeat && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) this.startRolePractice(true);
    });
    this.input.keyboard?.on('keydown-F2', (event: KeyboardEvent) => {
      if (!event.repeat && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) this.startRolePractice();
    });
    getInputHub().flush();
    this.ready = true;
    this.draw();
  }

  override update(_t: number, dt: number): void {
    if (!this.ready) return;
    const steps = this.step.advance(dt);
    const hub = getInputHub();
    for (let i = 0; i < steps; i++) {
      const edges = hub.edges();
      if (this.port) {
        this.port.update(edges);
        if (!this.ready) return;
        continue;
      }
      if (this.countdown >= 0) {
        if (this.cancelCountdown(edges)) continue;
        if ((edges.p1 | edges.p2) & Btn.Start) { this.selectionWait = 0; this.start(); return; }
        if (--this.countdown === 0) {
          const speaking = ([0, 1] as const).some(player => sfx().voicePlaying(`voice.${IDS[this.cursor[player]]!}.select`, player));
          // Wait only for a select source that truly started; locked/missing/muted audio never stalls.
          if (speaking && this.selectionWait++ < 135) { this.countdown = 1; continue; }
          this.selectionWait = 0;
          this.start();
          return;
        }
        continue;
      }
      if (!this.locked[0] && !this.locked[1] && ((edges.p1 | edges.p2) & Btn.B)) {
        sfx().play('menu_move');
        this.scene.start('Menu', readPresentation(this.registry));
        return;
      }
      if (this.mode === 'versus') this.handleVersus(edges);
      else this.handleSolo(edges);
    }
    if (this.port) return;
    this.draw();
  }

  private handleVersus(edges: InputFrame): void {
    for (const player of [0, 1] as const) {
      const bits = player === 0 ? edges.p1 : edges.p2;
      if (this.locked[player]) {
        if (bits & Btn.B) {
          this.locked[player] = false;
          sfx().play('menu_move');
        }
        continue;
      }
      if (bits & Btn.C) this.toggleControls(player);
      this.moveCursor(player, bits);
      if (bits & (Btn.A | Btn.Start)) this.lockPlayer(player);
    }
    if (this.locked[0] && this.locked[1] && this.countdown < 0) this.countdown = 45;
  }

  private handleSolo(edges: InputFrame): void {
    const bits = edges.p1;
    const player = this.locked[0] ? 1 : 0;
    if (player === 0 && (bits & Btn.C)) this.toggleControls(0);
    if (this.mode === 'cpu') {
      const direction = rosterDifficultyDirection(bits, this.layout.rosterRows);
      if (direction) this.changeDifficulty(direction);
    }
    if ((bits & Btn.B) && this.locked[0]) {
      this.locked[0] = false;
      sfx().play('menu_move');
      return;
    }
    this.moveCursor(player, bits);
    if (bits & (Btn.A | Btn.Start)) {
      if (this.entryData.practice) { this.startRolePractice(); return; }
      this.lockPlayer(player);
      if (player === 1) this.countdown = 45;
    }
  }

  private moveCursor(player: 0 | 1, bits: number): void {
    const next = moveRosterCursor(this.cursor[player], bits, IDS.length, this.layout.rosterColumns);
    if (next !== this.cursor[player]) {
      this.cursor[player] = next;
      sfx().play('menu_move');
    }
  }

  private changeDifficulty(direction: -1 | 1): void {
    const index = DIFFICULTIES.indexOf(this.difficulty);
    this.difficulty = DIFFICULTIES[(index + direction + DIFFICULTIES.length) % DIFFICULTIES.length]!;
    sfx().play('menu_move');
  }

  /** Saved at once, so a rematch or a later visit finds the same arena. */
  private changeArena(direction: 1 | -1): void {
    if (!this.ready || !this.arenaButton || this.countdown >= 0) return;
    arenaChoice().cycle(direction);
    sfx().play('menu_move');
  }

  private cancelCountdown(edges: InputFrame): boolean {
    if (this.mode === 'versus') {
      if (!((edges.p1 | edges.p2) & Btn.B)) return false;
      if (edges.p1 & Btn.B) this.locked[0] = false;
      if (edges.p2 & Btn.B) this.locked[1] = false;
    } else {
      if (!(edges.p1 & Btn.B)) return false;
      this.locked[1] = false;
    }
    this.countdown = -1; this.selectionWait = 0;
    sfx().play('menu_move');
    return true;
  }

  private lockPlayer(player: 0 | 1): void {
    if (this.locked[player]) return;
    this.locked[player] = true;
    const characterId = IDS[this.cursor[player]]!;
    sfx().play('menu_confirm');
    sfx().playPresentation({ phase: 'select', key: `select-${++this.confirmation}`, characterId, player });
    // Locking raises only this fighter's bytes. Cursor movement never preloads the roster.
    if (readPresentation(this.registry).art === 'anime') {
      void warmFightDownloads(sharedDownloads(this.game), [characterId]).catch(() => undefined);
    }
  }

  private selectSoloByPointer(index: number): void {
    if (this.mode === 'versus' || this.countdown >= 0) return;
    const player = this.locked[0] ? 1 : 0;
    this.cursor[player] = index;
    if (this.entryData.practice) { this.startRolePractice(); return; }
    this.lockPlayer(player);
    if (player === 1) this.countdown = 45;
    this.draw();
  }

  private toggleControls(side: 0 | 1): void {
    const modes: [ControlModes[0], ControlModes[1]] = [this.controlModes[0], this.controlModes[1]];
    modes[side] = modes[side] === 'simple' ? 'classic' : 'simple';
    this.controlModes = modes;
    getInputHub().setControlModes(modes);
    sfx().play('menu_move');
  }

  private selectionFrame(id: string, kind: 'body' | 'portrait'): { key: string; frame: string } | null {
    return readPresentation(this.registry).art === 'anime'
      ? interfaceFrame(this, id, kind)
      : spriteFrame(this, id, kind === 'portrait' ? 'portrait' : 'idle');
  }

  private start(): void {
    const data: FightSceneData = {
      p1: IDS[this.cursor[0]]!, p2: IDS[this.cursor[1]]!, mode: this.mode,
      controlModes: matchControls(this.mode, this.controlModes), difficulty: this.difficulty,
      tutorial: this.tutorial, ...readPresentation(this.registry),
    };
    this.scene.start('Preload', data);
  }

  private startRolePractice(combo = false): void {
    if (!this.ready || this.countdown >= 0) return;
    const id = IDS[this.cursor[0]]!, practice = combo ? comboFor(id) : practicesFor(id)[0];
    if (!practice) return;
    this.scene.start('Preload', { p1: id, p2: practice.opponent, mode: 'training', tutorial: false,
      practiceOrigin: { mode: this.mode, p2: IDS[this.cursor[1]]!, difficulty: this.difficulty, tutorial: this.tutorial, controlModes: this.controlModes,
        practice: !!this.entryData.practice, ...(this.entryData.portSelect ? { portSelect: true } : {}) },
      rolePractice: combo ? practice.id : 'directory', controlModes: matchControls('training', this.controlModes), ...readPresentation(this.registry) } satisfies FightSceneData);
  }

  private refreshPlayer(player: 0 | 1): void {
    const id = IDS[this.cursor[player]]!;
    const def = characters[id]!;
    const panel = this.layout.playerPanels[player];
    const portraitX = player === 0 ? panel.x + 86 : panel.x + panel.width - 86;
    const art = this.selectionFrame(id, 'body');
    const twoRows = this.layout.rosterRows > 1;
    const threeRows = this.layout.rosterRows > 2;
    if (art) {
      const identity = `${art.key}:${art.frame}`;
      let portrait = this.portraits[player];
      if (!portrait) {
        portrait = this.add.sprite(ui(portraitX), ui(panel.y + (threeRows ? 58 : twoRows ? 71 : 98)), art.key, art.frame).setDepth(4);
        this.portraits[player] = portrait;
      } else if (this.portraitAssets[player] !== identity) portrait.setTexture(art.key, art.frame);
      portrait.setVisible(true).setFlipX(player === 1);
      portrait.setScale(Math.min(ui(130) / Math.max(1, portrait.width), ui(threeRows ? 100 : twoRows ? 126 : 174) / Math.max(1, portrait.height)));
      this.portraitAssets[player] = identity;
      this.unavailable[player].setVisible(false);
    } else {
      this.portraits[player]?.setVisible(false);
      this.portraitAssets[player] = '';
      this.unavailable[player].setVisible(true);
    }
    updateText(this.names[player], def.name);
    const keys = getInputHub().keyConfig;
    const mode = player === 0 ? this.controlModes[0] : this.mode === 'versus' ? this.controlModes[1] : 'classic';
    const brief = fighterBrief(def, keys[player === 0 ? 'p1' : 'p2'], mode, player === 0 ? 1 : -1,
      player === 0 || this.mode === 'versus' ? 'player' : this.mode === 'cpu' ? 'cpu' : 'dummy');
    fitPanelText(this.taglines[player], brief.title);
    fitPanelText(this.skills[player], brief.lines.length && !twoRows ? brief.lines.join('\n') : representativeSkills(id, threeRows ? 1 : 2));
    fitPanelText(this.weaknesses[player], brief.footer);
    const owner = player === 0 ? 'P1' : this.mode === 'versus' ? 'P2' : this.mode === 'cpu' ? 'CPU' : '木桩';
    updateText(this.lockLabels[player], this.entryData.practice && player === 1 ? '练习对手' : `${owner} ${this.locked[player] ? '✓ 已锁定' : '选择中'}`);
  }

  private draw(): void {
    if (this.entryData.practice) {
      const opponent = practicesFor(IDS[this.cursor[0]]!)[0]?.opponent;
      if (opponent && IDS.includes(opponent)) this.cursor[1] = IDS.indexOf(opponent);
    }
    this.refreshPlayer(0);
    this.refreshPlayer(1);
    this.comboButton.setVisible(this.countdown < 0 && !!comboFor(IDS[this.cursor[0]]!));
    if (this.arenaButton) updateText(this.arenaButton, `F4   场地 · ${ARENA_NAMES[arenaChoice().get()]}`);
    const graphics = this.cursorGfx;
    graphics.clear();
    for (const player of [0, 1] as const) {
      const tile = this.layout.rosterTiles[this.cursor[player]]!;
      const inset = player === 0 ? 3 : 7;
      graphics.lineStyle(ui(this.locked[player] ? 4 : 3), PLAYER_COLORS[player], this.locked[player] ? 1 : 0.82);
      graphics.strokeRoundedRect(ui(tile.x - inset), ui(tile.y - inset), ui(tile.width + inset * 2), ui(tile.height + inset * 2), ui(7));
      this.cursorLabels[player].setPosition(
        ui(player === 0 ? tile.x + 3 : tile.x + tile.width - 23), ui(tile.y + 3),
      );
    }
    const p1Name = characters[IDS[this.cursor[0]]!]!.name;
    const p2Name = characters[IDS[this.cursor[1]]!]!.name;
    updateText(this.status, this.countdown >= 0
      ? `${p1Name}  VS  ${p2Name}   ·   FIGHT!`
      : this.mode === 'versus'
        ? `P1 ${this.locked[0] ? '✓' : '…'} ${p1Name}     P2 ${this.locked[1] ? '✓' : '…'} ${p2Name}`
        : this.locked[0]
          ? `玩家：${p1Name} ✓     现在选择${this.mode === 'cpu' ? 'CPU' : '木桩'}：${p2Name}`
          : `选择玩家角色：${p1Name}`);
    const keys = getInputHub().keyConfig;
    if (this.diffText) {
      const difficultyHint = this.layout.rosterRows > 1 ? keyLabel(keys.p1.D) : `↑↓ / ${keyLabel(keys.p1.D)}`;
      updateText(this.diffText, `CPU 难度：${DIFF_LABEL[this.difficulty]}   ·   ${difficultyHint} / 手柄 B / 点击切换`);
    }
    const p2Mode = this.mode === 'versus' ? `P2 ${controlModeLabel(this.controlModes[1])} · ` : '';
    const controlsHint = this.mode === 'versus'
      ? `${keyLabel(keys.p1.C)} / ${keyLabel(keys.p2.C)} 各自切换操作`
      : `${keyLabel(keys.p1.C)} 切换P1操作`;
    const selectionHint = (player: 'p1' | 'p2') => {
      const bind = keys[player];
      const directions = (this.layout.rosterRows > 1 ? ['Up', 'Down', 'Left', 'Right'] as const : ['Left', 'Right'] as const)
        .map(direction => keyLabel(bind[direction])).join('/');
      return `${player.toUpperCase()} ${directions} 选人 · ${keyLabel(bind.A)} 确认 / ${keyLabel(bind.B)} 取消`;
    };
    updateText(this.modesText,
      `P1 ${controlModeLabel(this.controlModes[0])} · ${p2Mode}${controlsHint}（手柄 Y）\n`
      + (this.mode === 'versus' ? `${selectionHint('p1')}     ${selectionHint('p2')}` : `${selectionHint('p1')} · Enter 确认 · 取消锁定后可返回`),
    );
  }
}
