import Phaser from 'phaser';
import { characters } from '@characters/index';
import { loadAnimeCharacters, loadAnimeCharacterForms, loadAnimeInterfaces, loadCharacterAtlases, loadPresentationAssets, releaseUnusedFightAssets, type AnimeLoadResult } from '../assets';
import { sfx } from '../../audio/Sfx';
import { SCREEN_H, SCREEN_W, font, ui } from '../screen';
import { UI } from '../ui/MenuList';
import { evaluateAnimeEntry } from '../anime/entryGate';
import { audioQuickControls } from '../ui/audioQuickControls';
import { adoptPresentation, legacyPresentation, presentationLabel, readPresentation, PRESENTATION_LOAD, type PresentationData } from '../presentation';
import type { FightSceneData } from './FightScene';
import { sharedDownloads, type DownloadProgress } from '../assetDownloads';
import { goalAt, TRIAL_BOUTS } from '../ui/portTrial';
import { ARENA_NAMES } from '../stage/arenaNames';
import { arenaAt } from '../stage/arenaJourney';
import { TITLE_CHARACTER_IDS } from '../ui/titleRoster';
import { preloadOptionalAudio1020 } from '../../audio/nonvoicePolicy1020';
import { getInputHub } from '@input/InputHub';
import { beginArena } from '../stage/arenaArt';

export type PreloadData = FightSceneData & PresentationData & {
  destination?: 'Title' | 'CharacterSelect';
  /** A defensive Fight gate routes here without triggering an automatic retry loop. */
  failure?: string[];
  retryAudio?: boolean;
};

/** A requested anime battle cannot exist until all declared resources have decoded and passed validation. */
export class PreloadScene extends Phaser.Scene {
  private data_!: PreloadData;
  private generation = 0;
  private paintProgress: (() => void) | null = null;

  constructor() { super('Preload'); }

  init(data: PreloadData): void {
    this.paintProgress = null;
    this.data_ = { ...data, ...adoptPresentation(this.registry, data) };
  }

  override update(): void {
    // Hundreds of small network chunks may arrive during a single render frame.
    this.paintProgress?.();
    this.paintProgress = null;
  }

  create(): void {
    const generation = ++this.generation;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.generation++; });
    this.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x071929).setOrigin(0);
    if (this.data_.failure?.length) { this.showFailure(this.data_.failure); return; }
    const active = (): boolean => generation === this.generation && this.scene.isActive();
    const data = this.data_;
    const profile = readPresentation(this.registry);
    const menu = profile.art === 'anime' && data.destination !== undefined;
    const title = menu ? 'ONE PIECE   /   FIGHTER'
      : `${characters[data.p1]?.name ?? data.p1}      VS      ${characters[data.p2]?.name ?? data.p2}`;
    const stage = menu ? '正在准备菜单' : data.rolePractice ? '正在准备角色练习' : data.mode === 'training' ? '正在准备训练' : '正在准备比赛';
    const bout = data.portRun?.wins;
    const ladder = !data.destination && bout !== undefined && Number.isInteger(bout) && bout >= 0 && bout < TRIAL_BOUTS;
    const heading = this.add.text(SCREEN_W / 2, ui(202), title, {
      fontFamily: UI.display, fontSize: font(34), fontStyle: 'bold', color: UI.title,
    }).setOrigin(0.5);
    const context = this.add.text(SCREEN_W / 2, ui(151), ladder
      ? `${data.portSpar ? '本战复练' : '港口连战'}    /    第 ${bout + 1} 战    ·    ${ARENA_NAMES[arenaAt(bout)]}`
      : menu ? 'GRAND  LINE    /    1  VS  1' : stage, { fontFamily: UI.font, fontSize: font(15), color: UI.dim }).setOrigin(0.5);
    const track = this.add.rectangle(ui(253), ui(258), ui(454), ui(5), 0x294458).setOrigin(0, 0.5);
    const fill = this.add.rectangle(ui(253), ui(258), ui(454), ui(5), 0xffcf75).setOrigin(0, 0.5);
    fill.displayWidth = 0;
    const label = this.add.text(SCREEN_W / 2, ui(301), stage, { fontFamily: UI.font, fontSize: font(16), color: UI.text, align: 'center', lineSpacing: ui(4) }).setOrigin(0.5);
    const hint = this.add.text(SCREEN_W / 2, ui(378), ladder ? '本战目标    ' + goalAt(bout).title
      : menu ? '选择角色后按回车开战' : '对战中按 Esc 暂停，按 F11 查看招式', {
      fontFamily: UI.font, fontSize: font(14), color: UI.dim,
    }).setOrigin(0.5);
    const downloads = sharedDownloads(this.game ?? this.registry);
    const audio = sfx();
    audio.useDownloads(downloads);
    // Give required fighter assets the link. Fight.create starts the unchanged
    // battle track with the actual opening, instead of playing its intro while waiting.
    if (!data.destination) audio.stopMusic();
    const paint = (progress: DownloadProgress) => {
      if (!active()) return;
      const bytes = progress.totalBytes === undefined ? `已读取 ${progress.completed} 个文件`
        : `已读取 ${((progress.receivedBytes ?? 0) / 1_000_000).toFixed(1)} MB`;
      const ratio = progress.totalBytes ? (progress.receivedBytes ?? 0) / progress.totalBytes : 0;
      fill.displayWidth = ui(454) * Math.max(0, Math.min(1, ratio));
      const status = progress.retry ? '连接较慢，正在自动重试…' : ratio >= 1 ? '正在校验并准备资源…' : bytes;
      label.setText(progress.retry || ratio >= 1 ? status : stage + '    ·    ' + status);
    };
    const unsubscribe = downloads.observe(progress => {
      this.paintProgress = () => paint(progress);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    const finish = (): void => {
      unsubscribe();
      this.paintProgress = null;
      for (const node of [label, hint, heading, context, track, fill]) node.destroy();
    };
    const ids = data.destination === 'Title' && profile.art === 'anime' ? [...TITLE_CHARACTER_IDS]
      : data.destination ? Object.keys(characters) : [data.p1, data.p2];
    if (!menu) releaseUnusedFightAssets(this, ids);
    // The arena painting loads beside the fighters. A slow or broken one never fails this gate.
    const painting = data.destination ? null : beginArena(this, data);
    const loadAudio = () => menu ? audio.preloadMenu() : audio.preload(ids);
    const loadCharacters = async () => {
      if (menu) return loadAnimeInterfaces(this, ids, downloads);
      if (profile.art !== 'anime') return loadCharacterAtlases(this, ids);
      const base = await loadAnimeCharacters(this, ids, downloads, profile.scope === 'full');
      // A scene that was replaced while base art was loading must not start a new form request.
      if (!active() || !base.ok || profile.scope !== 'full' || !ids.includes('luffy')) return base;
      const form = await loadAnimeCharacterForms(this, ids, downloads);
      return { ...base, ok: base.ok && form.ok, assets: { ...base.assets, ...form.assets },
        errors: { ...base.errors, ...form.errors }, failures: [...base.failures, ...form.failures] };
    };
    void Promise.all([
      loadCharacters(),
      loadPresentationAssets(this, downloads, menu ? 'menu' : 'fight', menu ? [] : ids),
      preloadOptionalAudio1020(() => data.retryAudio ? audio.retryFailed().then(loadAudio) : loadAudio()),
    ]).then(async ([characterResult, presentationAssets, audioResult]) => {
      if (generation !== this.generation || !this.scene.isActive()) return;
      const loaded = profile.art === 'anime' ? characterResult as AnimeLoadResult : undefined;
      const invalidIds = [data.p1, data.p2].filter(id => !characters[id]);
      const issues = invalidIds.length ? [`未知角色：${invalidIds.join('、')}`] : [];
      if (profile.art === 'anime' && profile.scope === 'full' && !presentationAssets?.ok) {
        issues.push(...(presentationAssets?.failures.map(failure => failure.message) ?? ['舞台与技能贴图加载未完成']));
      }
      if (profile.art === 'anime') {
        if (!loaded?.ok) issues.push(...(loaded?.failures.map(f => `${characters[f.characterId]?.name ?? f.characterId}：${f.message}`) ?? ['人物加载未完成']));
        if (!issues.length && !menu && !data.destination) {
          const result = evaluateAnimeEntry(profile, [characters[data.p1]!, characters[data.p2]!], loaded!.assets, loaded!.errors, data.mode);
          this.registry.set(PRESENTATION_LOAD, result);
          issues.push(...result.issues);
        }
      }
      this.registry.set('audioLoadDegradation1020', { stage: menu ? 'menu' : 'fight',
        optional: true, failed: audioResult.failed, ...(audioResult.error ? { error: audioResult.error } : {}) });
      if (issues.length) { finish(); this.showFailure(issues); return; }
      if (painting) {
        unsubscribe();
        this.paintProgress = null;
        fill.displayWidth = ui(454);
        label.setText('正在准备场地…');
        await painting();
        if (!active()) return;
      }
      finish();
      this.registry.set(PRESENTATION_LOAD, { ok: true, scope: profile.scope, art: profile.art, stage: menu ? 'menu' : 'fight' });
      if (data.destination === 'Title') this.scene.start('Title', profile);
      else if (data.destination === 'CharacterSelect') {
        const selection = { ...data, ...profile };
        delete selection.destination; delete selection.failure; delete selection.retryAudio;
        this.scene.start('CharacterSelect', selection);
      }
      else this.scene.start('Fight', { ...data, ...profile });
    }).catch(error => {
      if (generation !== this.generation || !this.scene.isActive()) return;
      finish();
      this.showFailure([error instanceof Error ? error.message : '资源加载失败']);
    });
  }

  private showFailure(issues: string[]): void {
    this.registry.set(PRESENTATION_LOAD, { ok: false, issues, ...readPresentation(this.registry) });
    const profile = readPresentation(this.registry);
    this.add.text(SCREEN_W / 2, ui(94), profile.art === 'anime' ? '新版暂时无法开始' : '游戏暂时无法开始', { fontFamily: UI.font, fontSize: font(30), color: UI.title }).setOrigin(0.5);
    const incomplete = issues.some(issue => /缺少动作|缺少招式|完整动作覆盖/.test(issue));
    const timedOut = issues.some(issue => /超时|下载超过/.test(issue));
    const checksum = issues.some(issue => /长度不足|长度超过|内容校验失败|哈希不匹配/.test(issue));
    const summary = incomplete
      ? '新版人物动作尚未制作齐全，完整比赛尚未开放。'
      : checksum ? '有一份素材不完整。按回车重新载入，已核对的素材可以继续使用。'
        : timedOut ? '下载多次超时，请检查连接后重试。已经下载的素材会先检查能否复用。'
          : '部分素材没能载入。请先重试，也可以打开加载诊断查看原因。';
    this.add.text(SCREEN_W / 2, ui(174), summary, {
      fontFamily: UI.font, fontSize: font(18), color: UI.text, align: 'center', wordWrap: { width: ui(720), useAdvancedWrap: true },
    }).setOrigin(0.5, 0);
    this.add.text(SCREEN_W / 2, ui(294), '回车重试    /    Esc 返回选人    /    旧版需手动选择', { fontFamily: UI.font, fontSize: font(14), color: UI.dim }).setOrigin(0.5);
    let leaving = false;
    let diagnosticOpen = false;
    const actions: Array<() => void> = [];
    const button = (x: number, label: string, action: () => void): void => {
      const text = this.add.text(ui(x), ui(350), label, { fontFamily: UI.font, fontSize: font(18), color: UI.title, backgroundColor: '#20314d', padding: { x: ui(16), y: ui(12) } }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      const choose = () => {
        if (diagnosticOpen || leaving) return;
        leaving = true;
        action();
      };
      actions.push(choose);
      text.on('pointerdown', choose);
    };
    button(220, '重新载入', () => {
      const retry = { ...this.data_ };
      delete retry.failure;
      this.scene.restart({ ...retry, retryAudio: true });
    });
    button(480, '返回选人', () => {
      const selection = { ...this.data_, ...profile, destination: 'CharacterSelect' as const };
      delete selection.failure; delete selection.retryAudio; delete selection.rolePractice;
      // Load only menu dependencies: never retry the failed fight/form implicitly.
      this.scene.restart(selection);
    });
    button(740, '主动进入旧版', () => {
      const data = { ...this.data_ };
      delete data.failure;
      const legacy = adoptPresentation(this.registry, legacyPresentation(profile));
      const port = data.portRun || ('portSelect' in data && data.portSelect);
      if (port) {
        getInputHub().useMatchControls(null);
        this.scene.restart({ ...legacy, p1: data.p1 ?? 'luffy', p2: data.p2 ?? 'akainu', mode: 'cpu', destination: 'CharacterSelect' });
        return;
      }
      this.scene.restart({ ...data, ...legacy });
    });
    audioQuickControls(this, ui(458));
    const backdrop = this.add.rectangle(ui(36), ui(36), SCREEN_W - ui(72), SCREEN_H - ui(72), 0x101828, 0.98).setOrigin(0).setDepth(20).setVisible(false);
    const details = this.add.text(ui(64), ui(64), '', { fontFamily: UI.mono, fontSize: font(12), color: UI.text, lineSpacing: ui(3), wordWrap: { width: ui(832), useAdvancedWrap: true } }).setDepth(21).setVisible(false);
    const close = this.add.text(SCREEN_W - ui(70), SCREEN_H - ui(66), '关闭诊断', { fontFamily: UI.font, fontSize: font(16), color: UI.accent }).setOrigin(1, 1).setDepth(22).setInteractive({ useHandCursor: true }).setVisible(false);
    const pageLabel = this.add.text(SCREEN_W / 2, ui(433), '', { fontFamily: UI.font, fontSize: font(14), color: UI.dim }).setOrigin(0.5).setDepth(22).setVisible(false);
    const previous = this.add.text(ui(240), ui(433), '上一页', { fontFamily: UI.font, fontSize: font(16), color: UI.accent }).setOrigin(0.5).setDepth(22).setInteractive({ useHandCursor: true }).setVisible(false);
    const next = this.add.text(ui(720), ui(433), '下一页', { fontFamily: UI.font, fontSize: font(16), color: UI.accent }).setOrigin(0.5).setDepth(22).setInteractive({ useHandCursor: true }).setVisible(false);
    let page = 0;
    let pages: string[] = [];
    const renderPage = (): void => {
      details.setText(pages[page] ?? '');
      pageLabel.setText(`${page + 1} / ${pages.length}`);
    };
    previous.on('pointerdown', () => { page = Math.max(0, page - 1); renderPage(); });
    next.on('pointerdown', () => { page = Math.min(pages.length - 1, page + 1); renderPage(); });
    const modal = [backdrop, details, close, pageLabel, previous, next];
    const closeDetails = () => {
      diagnosticOpen = false;
      modal.forEach(item => item.setVisible(false));
    };
    close.on('pointerdown', closeDetails);
    backdrop.setInteractive();
    this.input?.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (diagnosticOpen) {
        if (event.code === 'Escape') closeDetails();
        else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          page = Math.max(0, Math.min(pages.length - 1, page + (event.code === 'ArrowLeft' ? -1 : 1)));
          renderPage();
        }
      } else if (event.code === 'Enter' || event.code === 'NumpadEnter') actions[0]!();
      else if (event.code === 'Escape') actions[1]!();
    });
    this.add.text(SCREEN_W / 2, ui(397), '查看加载诊断', { fontFamily: UI.font, fontSize: font(14), color: UI.accent }).setOrigin(0.5).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      const canvas = this.game.canvas;
      const rect = canvas.getBoundingClientRect();
      const content = `${presentationLabel(profile)}  ${profile.quality}\n画布 ${canvas.width}×${canvas.height} / 显示 ${Math.round(rect.width)}×${Math.round(rect.height)} / DPR ${window.devicePixelRatio}\n${issues.join('\n')}`;
      const lines = content.split('\n').flatMap(line => {
        const chars = Array.from(line);
        return Array.from({ length: Math.max(1, Math.ceil(chars.length / 60)) }, (_, index) => chars.slice(index * 60, (index + 1) * 60).join(''));
      });
      pages = Array.from({ length: Math.ceil(lines.length / 22) }, (_, index) => lines.slice(index * 22, (index + 1) * 22).join('\n'));
      diagnosticOpen = true;
      page = 0; renderPage(); modal.forEach(item => item.setVisible(true));
    });
  }
}

export { SPRITE_KEYS, type SpriteKeys } from '../assets';
