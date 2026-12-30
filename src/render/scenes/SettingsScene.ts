import Phaser from 'phaser';
import { Btn, type ControlModes } from '@core/index';
import { controlModeLabel } from '../ui/matchControls';
import { sfx, sfxHudText, type AudioGroup } from '../../audio/Sfx';
import { getInputHub } from '@input/InputHub';
import { awakeningConflicts, type AwakeningBindings } from '@input/awakening';
import { isReservedKey, actionsFor, ACTION_LABEL, P2_NO_NUMPAD, P2_SIMPLE_NO_NUMPAD, defaultKeyConfig, keyConflicts, keyLabel, type Action, type KeyConfig } from '@input/keymap';
import { FixedStep } from '../FixedStep';
import { CREW_EDITION } from '../../characters/crewEdition';
import { matchesRightHand, RightHandGuide } from '../ui/RightHandGuide';
import { SCREEN_H, SCREEN_W, ui, font } from '../screen';
import { MenuList, UI, drawPanel } from '../ui/MenuList';
import { DiagnosticsPanel } from '../ui/DiagnosticsPanel';
import { cycleMotionPreference, motionPreference, reducedMotion, setMotionPreference, type MotionPreference } from '../motionPrefs';
import { allowShake, nextStudyView, STUDY_LABELS, toggleShake, type TrainingDisplay } from '../studyView';

interface Data { back?: string; backData?: object; resumeScene?: string; trainingDisplay?: TrainingDisplay }
type Tab = 'audio' | 'p1' | 'p2' | 'display';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'audio', label: '声音' }, { id: 'p1', label: 'P1 键位' }, { id: 'p2', label: 'P2 键位' }, { id: 'display', label: '画面' },
];
const MOTION_LABEL: Record<MotionPreference, string> = { system: '跟随系统', full: '开启', reduced: '关闭' };
const MOTION_NOTE = [
  '开启后能看见风线、落叶、雨雪和火星。',
  '关闭后场地静止，受击表现也会减弱。',
  '人物动作、出招和判定保持不变。',
  '',
  '选择「跟随系统」后，画面会响应',
  '设备的「减少动态效果」设置。',
].join('\n');
const AUDIO_ROWS: readonly { label: string; group: AudioGroup | null }[] = [
  { label: '总音量', group: null }, { label: '打击 / 技能音效', group: 'sfx' },
  { label: '人物台词', group: 'voice' }, { label: '战场环境声', group: 'ambient' },
  { label: '背景音乐', group: 'music' },
];
const AUDIO_ACTIONS = ['mute', 'chatter', 'enable', 'sfx', 'voice', 'music', 'stop', 'retry', 'defaults', 'diagnostics', 'back'] as const;
type BindAction = Action | 'Awakening';
const bindLabel = (action: BindAction): string => action === 'Awakening' ? '觉醒（路飞五档）' : ACTION_LABEL[action];

/** Compact settings keep sound recovery and both players' keys reachable by mouse or keyboard. */
export class SettingsScene extends Phaser.Scene {
  private step = new FixedStep();
  private menu!: MenuList;
  private cfg!: KeyConfig;
  private awakening!: AwakeningBindings;
  private modes: ControlModes = ['simple', 'simple'];
  private keyPage = 0;
  private waiting: { side: 'p1' | 'p2'; action: BindAction } | null = null;
  private hint!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private rightHand: RightHandGuide | null = null;
  private tabs: Phaser.GameObjects.Text[] = [];
  private tab: Tab = 'audio';
  private volumeButtons: Phaser.GameObjects.Text[] = [];
  private back = 'Menu';
  private backData: object | undefined;
  private resumeScene: string | undefined;
  private trainingDisplay: TrainingDisplay | undefined;
  private diagnostics!: DiagnosticsPanel;
  private notice = '';
  private discardOnLeave = false;
  private audioSession = 0;
  private audioUiClosed = true;

  constructor() { super('Settings'); }
  init(data: Data): void {
    this.back = data?.back ?? 'Menu'; this.backData = data?.backData; this.resumeScene = data?.resumeScene;
    this.trainingDisplay = data?.trainingDisplay;
    this.tab = 'audio'; this.waiting = null; this.notice = ''; this.step = new FixedStep();
  }
  create(): void {
    this.discardOnLeave = false;
    this.audioUiClosed = false;
    this.audioSession++;
    this.input.keyboard?.addCapture('TAB');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.removeCapture('TAB');
      this.volumeButtons = [];
      this.closeAudioUi();
    });
    const binding = getInputHub().keyConfig.p1;
    drawPanel(this, '设置', `Enter / ${keyLabel(binding.A)} 确认    ${keyLabel(binding.B)} / Esc 返回    Tab / 手柄 Y 切换分类`);
    this.add.rectangle(ui(480), ui(319), ui(864), ui(354), 0x061827, 0.95);
    this.add.rectangle(ui(512), ui(319), ui(1), ui(322), 0x375068);
    this.add.text(ui(36), ui(30), '‹ 保存返回   Esc', {
      fontFamily: UI.font, fontSize: font(14), color: UI.text, backgroundColor: '#14283b', padding: { x: ui(10), y: ui(6) },
    }).setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (!this.diagnostics.visible) this.leave(); });
    this.modes = getInputHub().controlModes;
    this.cfg = structuredClone(getInputHub().keyConfigFor(this.modes));
    this.awakening = getInputHub().awakeningPreferences;
    this.diagnostics = new DiagnosticsPanel(this);
    this.tabs = TABS.map((tab, index) => {
      const button = this.add.text(ui(150 + index * 220), ui(119), tab.label, {
        fontFamily: UI.font, fontSize: font(16), color: UI.text, fontStyle: 'bold', fixedWidth: ui(204), align: 'center', padding: { y: ui(5) },
      }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => this.selectTab(tab.id));
      return button;
    });
    this.hint = this.add.text(SCREEN_W / 2, SCREEN_H - ui(26), '', {
      fontFamily: UI.font, fontSize: font(13), color: UI.accent, align: 'center', wordWrap: { width: SCREEN_W - ui(60) },
    }).setOrigin(0.5);
    this.status = this.add.text(ui(544), ui(166), '', {
      fontFamily: UI.font, fontSize: font(15), color: '#c2d6e5', lineSpacing: ui(7), wordWrap: { width: ui(345), useAdvancedWrap: true },
    });
    this.rightHand=CREW_EDITION ? new RightHandGuide(this) : null;
    this.selectTab('audio');
    this.input.keyboard?.on('keydown-TAB', (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || this.waiting || this.diagnostics.visible) return;
      event.preventDefault();
      this.selectTab(TABS[(TABS.findIndex(tab => tab.id === this.tab) + (event.shiftKey ? -1 : 1) + TABS.length) % TABS.length]!.id);
    });
    this.input.keyboard?.on('keydown-ESC', (event: KeyboardEvent) => { if (!event.repeat && !this.waiting && !this.diagnostics.visible) this.leave(); });
    getInputHub().flush(); getInputHub().keyboard.takeLastCode();
  }
  private selectTab(tab: Tab): void {
    if (this.waiting) return;
    this.tab = tab; this.keyPage = 0; this.menu?.destroy();
    this.menu = new MenuList(this, ui(90), ui(153), this.items(), this.tab === 'audio' ? 21 : 25, '15px', 5, 392, 275);
    for (const button of this.volumeButtons) button.destroy();
    this.volumeButtons = [];
    if (tab === 'audio') AUDIO_ROWS.forEach((_row, index) => {
      for (const step of [-1, 1] as const) {
        const button = this.add.text(ui(428 + step * 21), ui(162 + index * 21), step < 0 ? '  −  ' : '  +  ', {
          fontFamily: UI.font, fontSize: font(15), color: UI.title, backgroundColor: '#20354b',
        }).setOrigin(0.5).setDepth(6).setInteractive({ useHandCursor: true });
        button.on('pointerdown', () => {
          if (!this.diagnostics.visible && this.tab === 'audio') this.adjustVolume(index, step);
        });
        this.volumeButtons.push(button);
      }
    });
    this.tabs.forEach((button, i) => {
      const active = TABS[i]?.id === tab;
      button.setColor(active ? '#081c2d' : UI.text).setBackgroundColor(active ? '#ffcf75' : '#153149');
    });
    this.notice = ''; this.hint.setText(''); getInputHub().flush();
  }
  private bindingActions(): readonly BindAction[] {
    return [...actionsFor(this.modes[this.tab === 'p1' ? 0 : 1]), 'Awakening'];
  }
  private pageActions(): readonly BindAction[] {
    if (this.tab === 'audio' || this.tab === 'display') return [];
    return this.bindingActions().slice(this.keyPage * 8, this.keyPage * 8 + 8);
  }
  private items(): { label: string; value?: string; disabled?: boolean }[] {
    if (this.tab === 'display') {
      return [
        { label: this.motionLabel() },
        { label: '镜头震动', value: allowShake() ? '开启' : '关闭' },
        ...(this.trainingDisplay ? [{ label: '训练观察', value: STUDY_LABELS[this.trainingDisplay.view] }] : []),
        { label: '保存并返回' },
      ];
    }
    if (this.tab !== 'audio') return [
      { label: `操作：${controlModeLabel(this.modes[this.tab === 'p1' ? 0 : 1])}（确认切换）` },
      { label: `键位第 ${this.keyPage + 1} / ${Math.ceil(this.bindingActions().length / 8)} 页（确认翻页）` },
      ...Array.from({ length: 8 }, (_, index) => {
        const action = this.pageActions()[index], side = this.tab as 'p1' | 'p2';
        const key = action === 'Awakening' ? this.awakening[side] : action ? this.cfg[side][action] : null;
        return action ? { label: bindLabel(action), value: keyLabel(key ?? '') } : { label: '', disabled: true };
      }),
      { label: '恢复默认键位' }, { label: 'P2 使用无小键盘布局' }, { label: '保存并返回' },
    ];
    const rows = AUDIO_ROWS.map(row => {
      const value = row.group ? sfx().groupVolume(row.group) : sfx().volume;
      return { label: row.label, value: `${Math.round(value * 100)}%` };
    });
    return [...rows, { label: '静音', value: sfx().muted ? '已开启' : '已关闭' },
      { label: '角色闲聊（移动/待机）', value: sfx().characterChatter ? '已开启' : '已关闭' },
      { label: '恢复声音', disabled: !sfx().muted && sfx().hudState() === 'ready' }, { label: '试听打击音' }, { label: '试听人物声音' },
      { label: '试听音乐（8秒）' }, { label: '停止试听' }, { label: '重试失败音频' },
      { label: '恢复默认声音设置' }, { label: '查看游戏诊断' }, { label: '保存并返回' }];
  }
  private adjustVolume(index: number, step: -1 | 1): void {
    const audio = sfx(), row = AUDIO_ROWS[index]!;
    const current = row.group ? audio.groupVolume(row.group) : audio.volume;
    const next = Math.round(current * 100 + step * 10) / 100;
    if (row.group) audio.setGroupVolume(row.group, next); else audio.setVolume(next);
    this.menu.setItems(this.items());
  }

  private applyPreset(side: 'p1' | 'p2', layout: KeyConfig['p1']): void {
    const draft = { ...this.cfg, [side]: { ...layout } };
    const conflict = [...keyConflicts(draft), ...awakeningConflicts(this.awakening, draft)][0];
    this.notice = conflict ? `布局未更改，按键冲突 · ${conflict}` : '已应用布局';
    this.hint.setText(this.notice);
    if (conflict) return;
    this.cfg = draft;
    this.menu.setItems(this.items());
  }

  private async audioAction(index: number): Promise<void> {
    if (this.audioUiClosed) return;
    const session = this.audioSession;
    const current = (): boolean => !this.audioUiClosed && session === this.audioSession;
    const audio = sfx();
    const action = AUDIO_ACTIONS[index - AUDIO_ROWS.length];
    if (action === 'mute') audio.toggleMute();
    if (action === 'chatter') { audio.setCharacterChatter(!audio.characterChatter); this.notice = audio.characterChatter ? '已开启可选闲聊；重要语音仍优先。' : '已关闭日常台词；动作音和重要回应保留。'; }
    if (action === 'enable') {
      await audio.enableSound();
      if (!current()) return;
      this.notice = sfxHudText(audio.hudState()) + '，原有音量不变。';
    }
    if (action === 'sfx' || action === 'voice' || action === 'music') {
      const played = action === 'music' ? await audio.previewMusic() : await audio.preview(action === 'voice' ? 'voice.luffy.attack' : 'hit_heavy');
      if (!current()) return;
      this.notice = played ? '已请求试听，请以右侧分组状态与实际听感为准。' : `试听未输出：${sfxHudText(audio.hudState(action))}`;
    }
    if (action === 'stop') { audio.cancelPreview(); this.notice = '试听已停止。'; }
    if (action === 'retry') {
      this.notice = '正在重试失败音频…';
      const result = await audio.retryFailed();
      if (!current()) return;
      this.notice = result.failed.length ? `仍有 ${result.failed.length} 项失败，诊断可查看原因。` : '失败音频重试结束。';
    }
    if (action === 'defaults') { audio.restoreDefaults(); this.notice = '已按本次操作恢复游戏声音默认设置。'; }
    if (action === 'diagnostics') this.diagnostics.open();
    if (action === 'back') this.leave();
    if (current() && this.scene.isActive()) this.menu.setItems(this.items());
  }
  private motionLabel(): string {
    const choice = motionPreference();
    const current = choice === 'system' ? `（当前${reducedMotion() ? '关闭' : '开启'}）` : '';
    return `环境动效    ${MOTION_LABEL[choice]}${current}`;
  }
  override update(_t: number, dt: number): void {
    if (this.diagnostics.visible) {
      const hub = getInputHub();
      const edge = hub.edges();
      if ((edge.p1 | edge.p2) & (Btn.Start | Btn.B)) {
        this.diagnostics.close();
        hub.flush();
      }
      return;
    }
    if (this.tab === 'display' && motionPreference() === 'system') this.menu.setLabel(0, this.motionLabel());
    const audio = sfx();
    const showKeys = this.tab==='p1' && !!this.rightHand && this.modes[0]==='simple'
      && matchesRightHand(this.cfg.p1,this.awakening.p1) && !this.conflicts().length;
    this.rightHand?.show(showKeys, showKeys ? this.waiting?.action ?? this.pageActions()[this.menu.index-2] : undefined);
    this.status.setVisible(!showKeys);
    if (!showKeys) this.status.setText(this.tab === 'audio'
      ? `${AUDIO_ROWS.filter(row => row.group).map(row => `${row.label}：${sfxHudText(audio.hudState(row.group!))}`).join('\n')}\n\n日常台词默认关闭，动作音仍保留。人物发声时音乐自动降低。\n\n${this.notice}`
      : this.tab === 'display' ? MOTION_NOTE + (this.trainingDisplay
        ? '\n\n训练观察仅限本场。按 Esc 暂停后可再次进入设置。F9 慢放，F10 逐帧。仅看动作和轮廓会隐藏飞行道具。'
        : '\n\n从自由训练暂停进入这里，还能查看纯动作、人物轮廓与场地。')
      : `选中动作后按确认，再按新键。Esc 取消。\n按 Backspace 可解除觉醒键。\n操作模式从下一场开始生效。\n\n路飞五档需要满三格气，站稳后按觉醒键或手柄 LT。强化和疲劳期间无法觉醒。\n\nP1 用回车暂停，P2 用小键盘回车。\n${this.conflicts()[0] ?? '当前无键位冲突'}\n${this.notice}`);
    const hub = getInputHub();
    for (let i = 0, steps = this.step.advance(dt); i < steps; i++) {
      if (this.waiting) {
        const code = hub.keyboard.takeLastCode();
        const input = hub.edges();
        if (code === 'Escape' || (!code && ((input.p1 | input.p2) & (Btn.B | Btn.Start)))) {
          this.waiting = null;
          this.hint.setText('');
          hub.flush();
        }
        else if (code && isReservedKey(code)) { this.hint.setText('该键为菜单 / 调试保留键，请换一个键。'); }
        else if (code) {
          const { side, action } = this.waiting;
          const draftKeys = structuredClone(this.cfg), draftAwakening = { ...this.awakening };
          if (action === 'Awakening') draftAwakening[side] = code === 'Backspace' ? null : code;
          else draftKeys[side][action] = code;
          const conflict = [...keyConflicts(draftKeys), ...awakeningConflicts(draftAwakening, draftKeys)][0];
          if (conflict) { this.hint.setText(`未保存：${conflict}；请换键，Esc取消。`); continue; }
          this.cfg = draftKeys; this.awakening = draftAwakening; this.waiting = null;
          this.menu.setItems(this.items()); this.hint.setText('');
        }
        continue;
      }
      const edges = hub.edges();
      if ((edges.p1 | edges.p2) & Btn.C) {
        this.selectTab(TABS[(TABS.findIndex(item => item.id === this.tab) + 1) % TABS.length]!.id);
        return;
      }
      const action = this.menu.update(edges), index = this.menu.index;
      if (action === 'back') { this.leave(); return; }
      if (this.tab === 'audio') {
        if (index < AUDIO_ROWS.length && (action === 'left' || action === 'right' || action === 'select')) {
          this.adjustVolume(index, action === 'left' ? -1 : 1);
        } else if (action === 'select') void this.audioAction(index);
        this.hint.setText('← → 调整音量    选中「静音」按回车切换    试听受总音量和分组音量影响');
      } else if (this.tab === 'display') {
        if (action === 'left' || action === 'right' || action === 'select') {
          const direction = action === 'left' ? -1 : 1;
          if (index === 0) setMotionPreference(cycleMotionPreference(motionPreference(), direction));
          else if (index === 1) toggleShake();
          else if (index === 2 && this.trainingDisplay) this.trainingDisplay.view = nextStudyView(this.trainingDisplay.view, direction);
          else if (action === 'select') { this.leave(); return; }
          this.menu.setItems(this.items());
        }
        this.hint.setText('← → 或确认键切换选项，Esc 保存返回。');
      } else if (action === 'select') {
        const actions = this.pageActions();
        if (index === 0) {
          if (!this.saveKeys()) continue;
          const next: [ControlModes[0], ControlModes[1]] = [...this.modes];
          const side = this.tab === 'p1' ? 0 : 1;
          next[side] = next[side] === 'simple' ? 'classic' : 'simple';
          const nextKeys = hub.keyConfigFor(next);
          const conflict = [...keyConflicts(nextKeys), ...awakeningConflicts(this.awakening, nextKeys)][0];
          if (conflict) { this.notice = `未切换：${conflict}；请先更改或解除觉醒键。`; continue; }
          this.modes = next;
          hub.setControlModes(next);
          this.cfg = structuredClone(hub.keyConfigFor(next));
          this.keyPage = 0; this.menu.setItems(this.items());
        } else if (index === 1) {
          this.keyPage = (this.keyPage + 1) % Math.ceil(this.bindingActions().length / 8);
          this.menu.setItems(this.items());
        } else if (index - 2 < actions.length) {
          const selected = actions[index - 2]!; this.waiting = { side: this.tab, action: selected };
          hub.keyboard.takeLastCode(); this.hint.setText(`按新键绑定 ${this.tab.toUpperCase()} ${bindLabel(selected)} · Esc / 手柄 A 取消${selected === 'Awakening' ? ' · Backspace 解除' : ''}`);
        } else if (index === 10) {
          this.applyPreset(this.tab, defaultKeyConfig(this.modes)[this.tab]);
        } else if (index === 11) {
          this.applyPreset('p2', this.modes[1] === 'simple' ? P2_SIMPLE_NO_NUMPAD : P2_NO_NUMPAD);
        } else if (index === 12) { this.leave(); return; }
      }
    }
  }
  private leave(): void {
    if (this.waiting || this.audioUiClosed) return;
    // Even a previously corrupted layout must not trap the user in settings.
    if (!this.saveKeys()) {
      if (this.notice !== this.hint.text) this.hint.setText(this.notice);
      if (!this.discardOnLeave) {
        this.discardOnLeave = true;
        this.hint.setText(`${this.notice} · 再次返回放弃未保存的键位`);
        return;
      }
    }
    this.closeAudioUi();
    this.diagnostics.close(); getInputHub().flush();
    if (this.resumeScene) { this.scene.stop(); this.game.events.emit('opf-settings-closed'); }
    else this.scene.start(this.back, this.backData);
  }

  private conflicts(): string[] { return [...keyConflicts(this.cfg), ...awakeningConflicts(this.awakening, this.cfg)]; }
  private saveKeys(): boolean {
    const conflict = this.conflicts()[0];
    if (conflict) { this.notice = `未保存：${conflict}`; this.hint.setText(this.notice); return false; }
    const hub = getInputHub();
    hub.setKeyConfig(this.cfg, this.modes);
    const result = hub.setAwakeningBindings(this.awakening, this.modes);
    if (result.conflicts.length) { this.notice = `未保存：${result.conflicts[0]}`; return false; }
    if (!result.saved) this.notice = '存储不可用：键位仅在本次会话生效。';
    return true;
  }

  private closeAudioUi(): void {
    if (this.audioUiClosed) return;
    this.audioUiClosed = true;
    this.audioSession++;
    sfx().cancelPreview();
  }
}
