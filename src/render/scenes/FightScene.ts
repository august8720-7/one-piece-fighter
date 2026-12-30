import { VoiceSubtitles } from '../ui/VoiceSubtitles';
import { CREW_EDITION, hasLocalDialogue } from '../../characters/crewEdition';
import { PAD_HINTS } from '@input/gamepad';
import { keyLabel } from '@input/keymap';
import { armContact, extendedPunch, kickContact } from '../fx/strikeContact';
import { sanjiFootFirePresentation } from '../fx/sanjiFootFireFx1019';
import { PunchReach } from '../anime/punchReach';
import type { ControlModes } from '@core/index';
import { matchControls } from '../ui/matchControls';
import { SkillBar, SkillClicks } from '../hud/SkillBar';
import { Gear5Hud } from '../hud/Gear5Hud';
import { FightOpeningSpeech } from '../ui/fightOpeningSpeech1017';
import { Gear5PracticeCoach } from '../ui/gear5PracticeCoach';
import { victoryVoiceFrame } from '../../audio/voiceTiming';
import { moveListDefinition } from '../ui/moveListData';
import Phaser from 'phaser';
import { DailyAudio } from '../../audio/DailyAudio';
import { loadedPresentationReferences } from '../fx/fxRuntime';
import { rosterFxPreviewEnabled } from '../fx/rosterFxCandidates1003';
import {
  FightSim,
  GROUND_Y,
  SKILL_BUTTONS,
  SUBPIXEL,
  totalFrames,
  type FighterDef,
  type FighterState,
  type HitEvent,
  type InputFrame,
  type ProjectileState,
  type WorldState,
} from '@core/index';
import { RENDER_SCALE, SCREEN_H, SCREEN_W, UI_SCALE, ui, font } from '../screen';
import { characterAnims, characters } from '@characters/index';
import { getInputHub } from '@input/InputHub';
import { captureTrainingInput } from '@input/trainingBuffer';
import { Btn } from '@core/index';
import { Cpu } from '../../ai/cpu';
import { Dummy, guardLessonInput, type DummyMode } from '../../ai/dummy';
import type { Difficulty } from '../../ai/types';
import { characterAi } from '@characters/index';
import { FixedStep, RenderPace } from '../FixedStep';
import { MotionPresentation } from '../motionPresentation';
import { DebugOverlay } from '../DebugOverlay';
import { FighterView } from '../FighterView';
import { Hud } from '../hud/Hud';
import { openArena, type ArenaId, type FightStage } from '../stage/ArenaStage';
import { Afterimages } from '../fx/Afterimages';
import { Particles } from '../fx/Particles';
import { IMPACT_COLORS, ImpactFeel, fighterAccent, finishingContact, knockoutSlowMotion } from '../fx/impactFeel';
import { ImpactLayer } from '../fx/ImpactLayer';
import { MotionFlow, poseGhostLife } from '../fx/motionFlow';
import { punchFraming } from '../fightFraming';
import { DuelCamera, groundCameraX } from '../duelCamera';
import { DuelEffects } from '../fx/DuelEffects';
import { reducedMotion } from '../motionPrefs';
import { allowShake, type StudyView, type TrainingDisplay } from '../studyView';
import { SkillEffects } from '../fx/SkillEffects';
import { activeSegment, endedProjectileVisual, projectileMaterial, projectileMoveMaterial } from '../fx/movePresentation';
import { animDrawScale, currentAnimation, frameName, validateAnimeRuntimeManifest, type AnimTable, type CharacterPresentation } from '../animations';
import { sfx, sfxHudText } from '../../audio/Sfx';
import { MenuList, UI } from '../ui/MenuList';
import { p1MoveHint, sampleControlHint } from '../ui/controlHint';
import { MoveListPanel } from '../ui/MoveListPanel';
import { TutorialCoach, tutorialDismissed } from '../ui/TutorialCoach';
import { cpuChallengeData, pauseEntries, returnToSelection, type PauseAction } from '../ui/fightNavigation';
import { ANIME_CHARACTERS, ANIME_ERRORS, SPRITE_KEYS, SPRITE_SOURCES, hasPresentationFrame, gear5AssetIssues, animeCharacterPresentation, type AnimeCharacterAsset, type AnimeCharacterAssets, type SpriteKeys } from '../assets';
import { AnimeSampleController, SAMPLE_DUMMY_LABELS, createSampleFighter, resetSampleRound, sampleCapabilities, sampleHoldPose, sampleMoveIssues, sampleResetReason, validateSampleCoverage } from '../anime/sampleMode';
import type { ResultData } from './ResultScene';
import { adoptPresentation, presentationLabel, readPresentation, type PresentationData } from '../presentation';
import { CombatDock } from '../hud/CombatDock';
import { evaluateAnimeEntry } from '../anime/entryGate';
import { DiagnosticsPanel } from '../ui/DiagnosticsPanel';
import { fitFightFraming, unionFightBounds, type FightBounds, type FightFraming } from '../fightFraming';
import { RolePracticeCoach, type RolePracticeAction } from '../ui/RolePracticeCoach';
import { type RolePracticeSession, practiceById } from '../ui/rolePractice';
import { ComboPractice, createPractice, drillById, trainingChoices } from '../ui/comboPractice';
import { newMatchReport, recordContacts } from '../ui/matchReport';
import { attachTrialBanner } from '../ui/TrialBanner';
import type { Run } from '../ui/portRun';
import { judgeBout, portSelection, settlePort, settleSpar } from '../ui/portFlow';
import { ROLE_PLAYSTYLES } from '../ui/rolePlaystyles';

export type GameMode = 'versus' | 'cpu' | 'training';

export interface FightSceneData extends PresentationData {
  p1: string;
  p2: string;
  mode: GameMode;
  /** Explicit free-play arena. Absent means the remembered choice; the harbour ladder ignores it. */
  arena?: ArenaId;
  /** 人机模式难度 */
  difficulty?: Difficulty;
  /** 强制显示新手引导 */
  tutorial?: boolean;
  /** A stable tactical exercise id, or directory. Separate from the basic tutorial. */
  rolePractice?: string;
  portRun?: Run;
  portSpar?: boolean;
  practiceOrigin?: { mode: GameMode; p2: string; difficulty: Difficulty; tutorial: boolean; controlModes: ControlModes; practice?: boolean; portSelect?: boolean };
  controlModes?: ControlModes;
}

function setOpponentInput(input: InputFrame, p2: number): InputFrame {
  const tap = input.repressed?.[0];
  return tap ? { p1: input.p1, p2, repressed: [tap, 0] } : { p1: input.p1, p2 };
}

/** 地面在屏幕中的 y（像素）。 */
const GROUND_SCREEN_Y = SCREEN_H - ui(80);
const DUMMY_NAMES: Record<DummyMode, string> = {
  stand: '站立', crouch: '蹲下', jump: '跳跃', block: '防御', tech: '受身', attack: '进攻', random: '随机', human: '双人',
};

interface SampleSelection {
  fighters: [FighterDef, FighterDef] | null;
  art: [AnimeCharacterAsset | null, AnimeCharacterAsset | null];
  issues: string[];
  abilityIssues: string[];
}

interface AuthoringHitRecord extends Pick<HitEvent, 'frame' | 'moveId' | 'attacker' | 'defender' | 'damage' | 'kind' | 'projectile' | 'comboHits' | 'comboDamage'> {
  /** Actual HP after this sim.step, before the sample's neutral reset. */
  hpAfterStep: [number, number];
}

/** Invalid requested artwork is a blocking result; old artwork requires an explicit separate action. */
export function resolveAnimeSample(
  originals: readonly [FighterDef, FighterDef], assets: AnimeCharacterAssets,
  hasFrame: (key: string, name: string) => boolean,
  loadErrors: Readonly<Record<string, string>> = {},
): SampleSelection {
  const art: [AnimeCharacterAsset | null, AnimeCharacterAsset | null] = [assets[originals[0].id] ?? null, assets[originals[1].id] ?? null];
  const issues: string[] = [];
  for (const side of [0, 1] as const) {
    if (!art[side]) issues.push(`${originals[side].name}：${loadErrors[originals[side].id] ?? '尚无可加载的候选人物'}`);
    else if (art[side]!.runtime.characterId !== originals[side].id) issues.push(`${originals[side].name}：人物清单身份不匹配`);
    else {
      const asset = art[side]!;
      issues.push(...validateAnimeRuntimeManifest(asset.runtime, originals[side].moves).map(error => `${originals[side].name}：${error}`));
      for (const frame of Object.keys(asset.runtime.attachments)) if (!hasFrame(asset.frameTextures?.[frame] ?? asset.key, frame)) issues.push(`${originals[side].name}：图集中缺少 ${frame}`);
    }
  }
  if (issues.length) return { fighters: null, art: [null, null], issues, abilityIssues: [] };
  const inspect = (fighters: [FighterDef, FighterDef]): string[] => {
    const faults: string[] = [];
    for (const side of [0, 1] as const) {
      const def = fighters[side], asset = art[side]!;
      const coverage = validateSampleCoverage(def, asset.runtime, fighters[side === 0 ? 1 : 0], { infiniteHp: true });
      const absent = [...coverage.missingStates, ...coverage.missingMoves];
      if (absent.length) faults.push(`${def.name}：缺少 ${absent.join(' / ')}`);
      faults.push(...coverage.errors.map(error => `${def.name}：${error}`));
      for (const name of [...coverage.requiredStates, ...def.moves.map(move => move.id)]) {
        const anim = asset.runtime.anims[name];
        if (!anim) continue;
        for (let frame = 0; frame < anim.frames; frame++) {
          const frameId = frameName(def.id, name, frame);
          if (!hasFrame(asset.frameTextures?.[frameId] ?? asset.key, frameId)) {
            faults.push(`${def.name}：图集中缺少 ${name}/${frame}`);
            break;
          }
        }
      }
    }
    return faults;
  };
  const fighters: [FighterDef, FighterDef] = [
    createSampleFighter(originals[0], art[0]!.runtime, { opponentRuntime: art[1]!.runtime, hasFxFrame: hasFrame }),
    createSampleFighter(originals[1], art[1]!.runtime, { opponentRuntime: art[0]!.runtime, hasFxFrame: hasFrame }),
  ];
  issues.push(...inspect(fighters));
  if (issues.length) return { fighters: null, art: [null, null], issues, abilityIssues: [] };
  const abilityIssues = originals.flatMap((def, side) => def.moves.flatMap(move => {
    const runtime = art[side]!.runtime;
    if (!runtime.anims[move.id]) return [];
    const missing = sampleMoveIssues(move, runtime, art[side === 0 ? 1 : 0]!.runtime, hasFrame);
    return missing.length ? [`${def.name}·${move.name}：${missing.join('；')}`] : [];
  }));
  return { fighters, art, issues: [], abilityIssues };
}

export class FightScene extends Phaser.Scene {
  private collectAuthoringHits = false;
  private executionTrace = { updateCount: 0, totalSimSteps: 0, deltaMs: 0 as number | null, sceneTimeMs: 0, fixedSteps: 0, simSteps: 0, gate: 'not-started' };
  private authoringHits: AuthoringHitRecord[] = [];
  private ready = false;
  private diagnostics!: DiagnosticsPanel;
  private sim!: FightSim;
  private readonly audio = sfx();
  private readonly dailyAudio = new DailyAudio(id => this.audio.readyForChatter(id));
  private skillFx!: SkillEffects;
  private duelEffects: DuelEffects | null = null;
  private step = new FixedStep();
  private gfx!: Phaser.GameObjects.Graphics;
  private worldLayer!: Phaser.GameObjects.Container;
  private worldFraming: FightFraming | undefined;
  private readonly duelCam = new DuelCamera();
  private wideStage = false;
  private framingFrame = 0;
  private readonly motion = new MotionPresentation();
  private effectsCameraX = 0;
  private stage!: FightStage;
  private debug!: DebugOverlay;
  private hud!: Hud;
  private skillBar!: SkillBar;
  private readonly skillClicks = new SkillClicks();
  private readonly reach = [new PunchReach(), new PunchReach()] as const;
  private readonly pace = new RenderPace();
  private gear5Hud!: Gear5Hud;
  private openingSpeech: FightOpeningSpeech | null = null;
  private openingSkip = false;
  private gear5Coach: Gear5PracticeCoach | null = null;
  private subtitles!: VoiceSubtitles;
  private views: [FighterView | null, FighterView | null] = [null, null];
  private viewAnims: [AnimTable, AnimTable] = [{}, {}];
  private presentations: [CharacterPresentation | null, CharacterPresentation | null] = [null, null];
  private sample: AnimeSampleController | null = null;
  private sampleResetWorld: WorldState | null = null;
  private useSprites = true;
  private mode: GameMode = 'versus';
  private data_!: FightSceneData;
  private report = newMatchReport();
  private dock: CombatDock | null = null;
  private readonly dockPreference = { mouse: false };
  private versionLabel: Phaser.GameObjects.Text | null = null;
  private portFrames = 0;
  private resultRequested = false;
  private dummy = new Dummy();
  private cpu: Cpu | null = null;
  private trainingText!: Phaser.GameObjects.Text;
  private controlText!: Phaser.GameObjects.Text;
  private lastInput = { p1: 0, p2: 0 };
  private wasRoundOver = false;
  private popups: { text: Phaser.GameObjects.Text; ttl: number }[] = [];
  private paused = false;
  private settingsOverlay = false;
  private pauseUi: { bg: Phaser.GameObjects.Rectangle; panel: Phaser.GameObjects.Rectangle; title: Phaser.GameObjects.Text;
    hint: Phaser.GameObjects.Text; menu: MenuList } | null = null;
  private pauseActions: (PauseAction | 'practice' | 'gear5')[] = [];
  private moveList: MoveListPanel | null = null;
  private trainingDisplay: TrainingDisplay = { view: 'normal' };
  private appliedDisplay: StudyView = 'normal';
  private tutorial: TutorialCoach | null = null;
  private roleCoach: RolePracticeCoach | null = null;
  private roleSession: RolePracticeSession | null = null;
  private practiceMarker: Phaser.GameObjects.Graphics | null = null;
  private trainScale = 1;
  private trainFreeze = false;
  private trainStep = false;
  private trainTick = 0;
  private pendingTraining = { p1: 0, p2: 0 };
  private previousTraining = { p1: 0, p2: 0 };
  private padSlots = 0;
  private tutorialDroveDummy = false;
  private tutorialBlockWait = 0;
  private tutorialCompletePending = false;
  private fx!: Particles;
  /** One simulation-clock source for camera motion, contact marks and background light. */
  private readonly feel = new ImpactFeel();
  private readonly flow = new MotionFlow();
  private impact!: ImpactLayer;
  private after!: Afterimages;
  private flash!: Phaser.GameObjects.Rectangle;
  private muteText!: Phaser.GameObjects.Text;
  /** One combat step per three display steps during a knockout. */
  private slowAcc = 0;
  private prevPhase: string = 'intro';
  private prevStates: [string, string] = ['idle', 'idle'];
  private prevAirborne: [boolean, boolean] = [false, false];
  private winVoiceRound = -1;
  private prevInstances: [number, number] = [-1, -1];
  private prevSegments: [string | null, string | null] = [null, null];
  private prevMoveIds: [string | null, string | null] = [null, null];
  private prevProj = new Map<number, ProjectileState>();
  /** 训练预览：URL `hold=st_c/1` 让 P1 定格在该招式帧（命中帧通常是 /1） */
  private holdPose: string | undefined;

  constructor() {
    super('Fight');
  }

  /** Detached read-only evidence snapshot; never advances or edits the simulation. */
  public authoringSnapshot() {
    if (!this.collectAuthoringHits || !this.sim) return null;
    const fighters = this.sim.state.fighters.map(fighter => ({
      characterId: fighter.def.id, state: fighter.state, moveId: fighter.moveId,
      stateFrame: fighter.stateFrame, facing: fighter.facing,
      position: { x: fighter.x / SUBPIXEL, y: fighter.y / SUBPIXEL },
      hp: fighter.hp, meter: fighter.meter, availableMoves: this.sim.effectiveMoves(fighter).map(move => move.id),
      form: fighter.form, formFrames: fighter.formFrames, formExitPending: fighter.formExitPending,
      awakeningStarted: fighter.awakeningStarted, fatigueSource: fighter.fatigueSource, fatigueFrames: fighter.fatigueFrames,
      awakeningAvailability: this.sim.awakeningAvailability(fighter.player),
    }));
    const selectedKeys = new Set(['fx-common', ...fighters.map(fighter => `fx-${fighter.characterId}`)]);
    const issues: unknown = this.registry.get('sampleAbilityIssues');
    return {
      frame: this.sim.state.frame,
      execution: {
        ...this.executionTrace, ready: this.ready, paused: this.paused, diagnosticsVisible: !!this.diagnostics?.visible,
        settingsOverlay: this.settingsOverlay, moveListVisible: !!this.moveList?.visible, openingSpeechActive: !!this.openingSpeech?.active,
        roleMenuBlocks: !!this.roleCoach?.blocksSimulation, trainFreeze: this.trainFreeze, trainScale: this.trainScale,
        fixedStepAlpha: this.step.alpha, fixedStepAlphaFinite: Number.isFinite(this.step.alpha),
        loop: this.game?.loop ? { actualFps: this.game.loop.actualFps, targetFps: this.game.loop.targetFps, time: this.game.loop.time,
          now: this.game.loop.now, delta: this.game.loop.delta, rawDelta: this.game.loop.rawDelta, frame: this.game.loop.frame,
          inFocus: this.game.loop.inFocus, running: this.game.loop.running } : null,
        document: typeof document === 'undefined' ? null : { visibilityState: document.visibilityState, hasFocus: document.hasFocus() },
      },
      mode: this.mode, phase: this.sim.state.phase, phaseFrame: this.sim.state.phaseFrame,
      round: this.sim.state.round, wins: [...this.sim.state.wins],
      roundOver: this.sim.state.roundOver, roundWinner: this.sim.state.roundWinner,
      fighters,
      dummy: this.sample ? { mode: this.sample.mode, selectedAbilityId: this.sample.selectedAbilityId, abilities: this.sample.availableAbilities(this.sim) } : null,
      projectileCount: this.sim.state.projectiles.length,
      projectiles: this.sim.state.projectiles.map(projectile => ({
        id: projectile.id, owner: projectile.owner, kind: projectile.kind, moveId: projectile.moveId,
        facing: projectile.facing, reflected: projectile.reflected, ttl: projectile.ttl,
        position: { x: projectile.x / SUBPIXEL, y: projectile.y / SUBPIXEL },
      })),
      audio: this.audio.diagnostics(),
      loadedFxFrames: Object.fromEntries([...selectedKeys]
        .map(key => [key, loadedPresentationReferences(this, key)] as const)
        .filter(([, references]) => references.length > 0)),
      sampleAbilityIssues: Array.isArray(issues) ? issues.filter((issue): issue is string => typeof issue === 'string') : [],
      hits: this.authoringHits.map(hit => ({ ...hit, hpAfterStep: [...hit.hpAfterStep] })),
      hpMeaning: 'hpAfterStep is captured after the real sim.step and before the sample neutral reset; same-step hits share that post-step HP.',
    };
  }

  public startAuthoringAbility(id: string): boolean {
    if (!this.collectAuthoringHits || !this.ready || !this.sample || !this.sample.selectAbility(this.sim, id)) return false;
    this.audio.setDiagnosticsEnabled(true);
    this.sample.mode = 'ability';
    return true;
  }

  public stopAuthoringAbility(): void {
    if (!this.collectAuthoringHits || !this.sample) return;
    this.sample.mode = 'stand';
    this.sample.reset();
    this.audio.setDiagnosticsEnabled(false);
  }

  create(data: FightSceneData): void {
    this.ready = false;
    this.trainingDisplay = { view: 'normal' };
    this.appliedDisplay = 'normal';
    this.pace.reset();
    let p1 = characters[data.p1];
    let p2 = characters[data.p2];
    if (!p1 || !p2) throw new Error(`Unknown character: ${data.p1} / ${data.p2}`);
    const profile = adoptPresentation(this.registry, data);
    const animeRequested = profile.art === 'anime';
    const sampleRequested = animeRequested && profile.scope === 'sample';
    this.data_ = { ...data, ...profile, ...(sampleRequested ? { tutorial: false } : {}) };
    this.mode = this.data_.mode ?? 'versus';
    this.collectAuthoringHits = import.meta.env.DEV && rosterFxPreviewEnabled()
      && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('rosterPreview') === '0929';
    this.authoringHits = [];
    this.executionTrace = { updateCount: 0, totalSimSteps: 0, deltaMs: 0, sceneTimeMs: 0, fixedSteps: 0, simSteps: 0, gate: 'created' };
    this.sample = sampleRequested ? new AnimeSampleController() : null;
    this.sampleResetWorld = null;
    this.registry.set('sampleAbilityIssues', []);
    this.registry.set('sampleCapabilities', []);
    this.presentations = [null, null];
    this.viewAnims = [characterAnims[data.p1] ?? {}, characterAnims[data.p2] ?? {}];
    let candidateArt: SampleSelection['art'] = [null, null];
    if (animeRequested) {
      const assets = (this.registry.get(ANIME_CHARACTERS) as AnimeCharacterAssets | undefined) ?? {};
      const errors = (this.registry.get(ANIME_ERRORS) as Record<string, string> | undefined) ?? {};
      const gate = evaluateAnimeEntry(profile, [p1, p2], assets, errors, this.mode);
      const missingFrames: string[] = [];
      for (const def of [p1, p2]) {
        const asset = assets[def.id];
        if (!asset) continue;
        for (const name of Object.keys(asset.runtime.attachments)) {
          const key = asset.frameTextures?.[name] ?? asset.key;
          if (!this.textures.exists(key) || !this.textures.get(key).has(name)) missingFrames.push(`人物纹理已失效：${name}`);
        }
      }
      if (!gate.ok || missingFrames.length) {
        this.audio.stopAll();
        this.scene.start('Preload', { ...this.data_, failure: [...gate.issues, ...missingFrames] });
        return;
      }
      if (sampleRequested) {
      const selected = resolveAnimeSample([p1, p2], (this.registry.get(ANIME_CHARACTERS) as AnimeCharacterAssets | undefined) ?? {},
        (key, name) => hasPresentationFrame(this, key, name),
        (this.registry.get(ANIME_ERRORS) as Record<string, string> | undefined) ?? {});
      if (!selected.fighters) {
        this.audio.stopAll(); this.scene.start('Preload', { ...this.data_, failure: selected.issues }); return;
      }
      [p1, p2] = selected.fighters;
      candidateArt = selected.art;
      this.sample = new AnimeSampleController(1, [sampleCapabilities(selected.art[0]!.runtime), sampleCapabilities(selected.art[1]!.runtime)]);
      this.registry.set('sampleAbilityIssues', selected.abilityIssues);
      this.registry.set('sampleCapabilities', this.sample.capabilities);
      } else candidateArt = [assets[p1.id]!, assets[p2.id]!];
      for (const side of [0, 1] as const) {
        const art = candidateArt[side];
        if (art) { this.viewAnims[side] = art.runtime.anims; this.presentations[side] = animeCharacterPresentation(art); }
      }
    }
    const gear5Enabled: [boolean, boolean] = [false, false];
    if (animeRequested && !sampleRequested) {
      for (const side of [0, 1] as const) {
        if ([p1, p2][side]!.id !== 'luffy') continue;
        const formIssues = gear5AssetIssues(this, candidateArt[side] ?? undefined);
        if (formIssues.length) {
          this.audio.stopAll();
          this.scene.start('Preload', { ...this.data_, failure: formIssues });
          return;
        }
        gear5Enabled[side] = true;
      }
    }
    // A training photography URL may remain in the address bar after menus or a CPU challenge.
    // Never carry that static drawing override into a normal match or its rematch.
    const hold = this.mode === 'training' ? new URLSearchParams(window.location.search).get('hold') : null;
    if (sampleRequested) {
      const selected = sampleHoldPose(hold, candidateArt[0]!.runtime);
      if (selected.issue) { this.audio.stopAll(); this.scene.start('Preload', { ...this.data_, failure: [selected.issue] }); return; }
      this.holdPose = selected.pose ?? undefined;
    } else this.holdPose = data.rolePractice ? undefined : hold ?? undefined;
    this.paused = false;
    this.settingsOverlay = false;
    this.pauseUi = null;
    this.pauseActions = [];
    this.trainScale = 1;
    this.trainFreeze = false;
    this.trainStep = false;
    this.trainTick = 0;
    this.pendingTraining = { p1: 0, p2: 0 };
    this.previousTraining = { p1: 0, p2: 0 };
    this.lastInput = { p1: 0, p2: 0 };
    this.step = new FixedStep();
    this.useSprites = true;
    this.tutorial = null;
    this.roleCoach = null;
    this.gear5Coach = null;
    this.openingSpeech?.dispose(); this.openingSpeech = null; this.openingSkip = false;
    this.roleSession = null;
    this.practiceMarker = null;
    this.tutorialDroveDummy = false;
    this.tutorialBlockWait = 0;
    this.tutorialCompletePending = false;
    this.padSlots = 0;
    this.popups = [];
    this.wasRoundOver = false;
    this.dummy = new Dummy();
    const cpuProfile = characterAi[data.p2];
    if (this.mode === 'cpu' && !cpuProfile) {
      this.scene.start('Preload', { ...this.data_, failure: [`角色 ${data.p2} 缺少CPU策略配置`] });
      return;
    }
    this.cpu =
      this.mode === 'cpu'
        ? new Cpu(1, cpuProfile!, data.difficulty ?? 'normal', (Date.now() & 0xffff) | 1)
        : null;

    const controls = matchControls(this.mode, this.data_.controlModes ?? getInputHub().controlModes, sampleRequested);
    this.data_.controlModes = controls;
    this.portFrames = 0;
    const port = data.portRun;
    if (port && (this.mode !== 'cpu' || !animeRequested || sampleRequested ||
      port.hero !== p1.id || port.foes[port.wins] !== p2.id)) {
      this.scene.start('Title', profile);
      return;
    }
    getInputHub().useMatchControls(controls);
    getInputHub().gamepad?.setSolo(this.mode !== 'versus');
    this.padSlots = getInputHub().gamepad?.connectedSlots ?? 0;
    this.wideStage = CREW_EDITION && animeRequested && !sampleRequested;
    this.sim = new FightSim({
      p1, p2, seed: 1, controlModes: controls, gear5Enabled, wideStage: this.wideStage, iceTime:this.wideStage,
      ...(this.mode === 'training' ? { introFrames: 0, roundTime: -1 }
        : port ? { roundsToWin: 1, introFrames: 80, roundTime: 99 } : {}),
    });
    if (this.mode === 'training') this.sim.training = { infiniteHp: true, infiniteMeter: true };
    getInputHub().flush();
    this.stage = openArena(this, GROUND_SCREEN_Y, this.data_, this.wideStage);
    // A single transform keeps sprites, sockets, hitboxes and all combat effects together.
    // The complete scenic backdrop and HUD stay full viewport; the foot line is invariant.
    this.worldLayer = this.add.container(0, 0).setDepth(0);
    this.practiceMarker = this.add.graphics().setDepth(8);
    this.worldLayer.add(this.practiceMarker);
    this.worldFraming = undefined;
    this.duelCam.reset();
    this.framingFrame = this.sim.state.frame;
    this.motion.reset();
    this.reach.forEach(reach => reach.clear());
    this.effectsCameraX = this.sim.state.cameraX;
    this.gfx = this.add.graphics();
    this.worldLayer.add(this.gfx);
    this.fx = new Particles(this, 512, this.worldLayer);
    this.impact = new ImpactLayer(this, this.worldLayer);
    this.feel.reset(); this.flow.reset();
    this.duelEffects = this.wideStage ? new DuelEffects(this,this.worldLayer) : null;
    this.skillFx = new SkillEffects(this, this.worldLayer, !!this.duelEffects);
    this.audio.clearFightSounds();
    this.dailyAudio.reset();
    this.audio.resume();
    this.audio.playMusic('battle', this.mode === 'training' ? 0.7 : 1);
    this.audio.playCue('marineford_ambient');
    this.after = new Afterimages(this, this.worldLayer);
    const grade = this.add.graphics().setDepth(-5).setScrollFactor(0);
    if (!animeRequested) {
      grade.fillStyle(0xe85d04, 0.06).fillRect(0, 0, SCREEN_W, SCREEN_H);
      grade.fillStyle(0x07080c, 0.2).fillRect(0, 0, SCREEN_W, ui(36));
      grade.fillStyle(0x07080c, 0.24).fillRect(0, SCREEN_H - ui(48), SCREEN_W, ui(48));
    }
    // A dark, tinted veil between the backdrop and the fighters; it never brightens the screen.
    this.flash = this.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x0a1026, 1).setOrigin(0).setDepth(-1).setAlpha(0);
    this.muteText = this.add
      .text(SCREEN_W - ui(16), ui(76), '', { fontFamily: UI.mono, fontSize: font(12), color: '#e8c36a' })
      .setOrigin(1, 0)
      .setDepth(52);
    this.slowAcc = 0;
    this.prevPhase = this.sim.state.phase;
    this.prevProj.clear();
    this.prevStates = ['idle', 'idle'];
    this.prevAirborne = [false, false];
    this.winVoiceRound = -1;
    this.prevInstances = [-1, -1];
    this.prevSegments = [null, null];
    this.prevMoveIds = [null, null];
    this.resultRequested = false;
    this.hud = new Hud(this, [p1.name, p2.name], [[], []], animeRequested ? 'anime' : 'classic', [p1.id, p2.id], controls, () => {
      if (this.paused || this.settingsOverlay || this.moveList?.visible) return;
      if (this.openingSpeech?.active) this.openingSkip = true;
      else if (this.sim.state.phase === 'match_end') this.resultRequested = true;
    });
    this.subtitles = new VoiceSubtitles(this, 90);

    this.skillClicks.clear();
    this.report = newMatchReport();
    if (port) attachTrialBanner(this, port.wins, !!data.portSpar, { sim: this.sim, report: this.report, frames: () => this.portFrames,
      hidden: () => this.paused || this.settingsOverlay || !!this.moveList?.visible || !!this.diagnostics?.visible });
    this.skillBar = new SkillBar(this, controls, (side, slot) => {
      if (this.ready && !this.paused && !this.settingsOverlay && !this.roleCoach?.blocksSimulation &&
        !this.moveList?.visible && !this.openingSpeech?.active && this.sim.state.phase === 'fight') {
        this.skillClicks.press(side, slot);
      }
    }, this.mode !== 'versus', () => {
      if (!this.paused && !this.settingsOverlay && !this.moveList?.visible && !this.roleCoach?.blocksSimulation) this.toggleMoveList();
    });
    const trainingDock = this.mode === 'training' && controls[0] === 'simple';
    this.dock = (this.mode === 'cpu' || trainingDock) && animeRequested && !sampleRequested ? new CombatDock(this, this.skillBar, controls[0],
      port ? port.wins + 1 : 0,
      () => this.ready && !this.paused && !this.settingsOverlay && !this.moveList?.visible && !this.openingSpeech?.active
        && !this.roleCoach?.blocksSimulation && this.studyMode() === 'normal',
      () => this.toggleMoveList(), this.skillClicks, () => this.togglePause(), this.dockPreference, trainingDock, gear5Enabled[0]) : null;
    this.gear5Hud = new Gear5Hud(this);
    this.debug = new DebugOverlay(this, false, this.worldLayer);

    // 精灵视图：Preload 决定了每个角色可用的图集 key
    const keys = (this.registry.get(SPRITE_KEYS) as SpriteKeys | undefined) ?? {};
    const mk = (id: string, side: 0 | 1) => {
      const key = candidateArt[side]?.key ?? keys[id];
      return key ? new FighterView(this, key, id, this.viewAnims[side], this.presentations[side] ?? undefined, this.worldLayer, GROUND_SCREEN_Y) : null;
    };
    this.views = [mk(data.p1, 0), mk(data.p2, 1)];

    this.diagnostics = new DiagnosticsPanel(this);
    const version = this.add.text(ui(12), ui(77), presentationLabel(profile), {
      fontFamily: UI.mono, fontSize: font(10), color: '#afc4cd',
    }).setDepth(52).setInteractive({ useHandCursor: true });
    version.on('pointerdown', () => { if (!this.paused) this.togglePause(); this.diagnostics.open(); });
    this.versionLabel = version;
    if (!sampleRequested) {
      version.setVisible(false).setDepth(204);
      this.muteText.setVisible(false).setDepth(204);
    }

    this.controlText = this.add
      .text(
        SCREEN_W / 2,
        SCREEN_H - ui(22),
        sampleRequested ? this.sampleHint() : this.mode === 'training'
          ? `${p1MoveHint()}  |  Esc 暂停看出招表  F9慢放 F10逐帧 F11出招表 F12跳过引导`
          : `${p1MoveHint()}   Esc 暂停 / 出招表`,
        { fontFamily: UI.mono, fontSize: font(11), color: sampleRequested ? '#c7d9de' : '#6c7a89', align: 'center', wordWrap: { width: SCREEN_W - ui(32) } },
      )
      .setOrigin(0.5, 0)
      .setDepth(52);
    if (controls.includes('simple') || this.dock) this.controlText.setVisible(false);
    this.trainingText = this.add
      .text(SCREEN_W / 2, ui(101), '', { fontFamily: UI.font, fontSize: font(11), color: sampleRequested ? '#c7d9de' : '#ffda71',
        backgroundColor: '#0b1e30', padding: { x: ui(9), y: ui(4) } })
      .setOrigin(0.5, 0)
      .setDepth(52)
      .setVisible(this.mode === 'training');

    this.moveList = new MoveListPanel(this, [p1, p2], controls, () => this.sim.state.fighters.map(fighter => moveListDefinition(fighter, this.sim.effectiveMoves(fighter))) as [FighterDef, FighterDef], () => this.closeMoveList());
    if (!sampleRequested && this.mode === 'training' && !data.rolePractice && (data.tutorial || !tutorialDismissed(controls[0]))) {
      this.tutorial = new TutorialCoach(this, data.p1, () => { this.tutorialCompletePending = true; }, controls[0]);
    }
    if (!sampleRequested && this.mode === 'training' && ROLE_PLAYSTYLES[p1.id]) {
      this.roleCoach = new RolePracticeCoach(this, p1, controls[0], action => this.handleRolePractice(action));
      const requested = practiceById(data.rolePractice) ?? drillById(data.rolePractice ?? '');
      if (requested?.character === p1.id && requested.opponent === p2.id) {
        this.roleSession = createPractice(requested);
        this.roleSession.reset(this.sim);
        this.roleCoach.showSession(this.roleSession);
      } else if (data.rolePractice) this.roleCoach.showDirectory();
      this.syncAudioPause();
    }
    if (this.mode === 'training' && gear5Enabled[0]) {
      this.gear5Coach = new Gear5PracticeCoach(this, () => this.toggleGear5Practice());
    }
    this.game.events.on('opf-settings-closed', this.onSettingsClosed, this);
    this.game.events.on(Phaser.Core.Events.BLUR, this.pauseOnFocusLoss, this);
    this.game.events.on(Phaser.Core.Events.HIDDEN, this.pauseOnFocusLoss, this);
    // The bottom-right key belongs to P2 during combat. Restore the credits link on every menu.
    const credits = typeof document === 'undefined' ? null : document.getElementById('music-credits');
    if (credits) credits.hidden = true;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (credits) credits.hidden = false;
      this.game.events.off('opf-settings-closed', this.onSettingsClosed, this);
      this.game.events.off(Phaser.Core.Events.BLUR, this.pauseOnFocusLoss, this);
      this.game.events.off(Phaser.Core.Events.HIDDEN, this.pauseOnFocusLoss, this);
      getInputHub().useMatchControls(null);
      this.moveList?.hide();
      this.roleCoach?.destroy();
      this.gear5Coach?.destroy();
      this.openingSpeech?.dispose(); this.openingSpeech = null;
      this.audio.clearFightSounds();
      this.skillFx.clear();
      this.duelEffects?.clear();
    });

    const kb = this.input.keyboard;
    const shortcuts = this.mode === 'training'
      ? 'F1,F2,F3,F4,F5,F6,F7,F8,F9,F10,F11,F12' + (this.dock ? ',TAB' : '') : this.dock ? 'F1,F3,F4,F11,TAB' : 'F1,F3,F4,F11';
    if (this.dock) kb?.on('keydown-TAB', (event: KeyboardEvent) => {
      if (!event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        if (this.moveList?.visible && !this.settingsOverlay) this.closeMoveList();
        else this.dock?.switch();
      }
    });
    kb?.addCapture(shortcuts);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => kb?.removeCapture(shortcuts));
    const skipSpeech = (event: KeyboardEvent) => {
      if (this.openingSpeech?.active && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) this.openingSkip = true;
    };
    kb?.on('keydown-ENTER', skipSpeech);
    kb?.on('keydown-NUMPAD_ENTER', skipSpeech);
    if (import.meta.env.DEV) kb?.on('keydown-F4', (event: KeyboardEvent) => {
      if (event.shiftKey && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) this.useSprites = !this.useSprites;
    });
    kb?.on('keydown-ESC', (event: KeyboardEvent) => {
      if (event.repeat || this.settingsOverlay) return;
      if (this.moveList?.visible) {
        this.closeMoveList();
        return;
      }
      this.togglePause();
    });
    kb?.on('keydown-F11', (event: KeyboardEvent) => {
      if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) this.toggleMoveList();
    });
    kb?.on('keydown-F2', (event: KeyboardEvent) => {
      if (event.repeat || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      if (!this.paused && !this.settingsOverlay && !this.moveList?.visible && this.roleCoach) this.handleRolePractice({ kind: 'directory' });
    });
    kb?.on('keydown-F12', (event: KeyboardEvent) => {
      if (event.repeat || this.paused || this.settingsOverlay || this.moveList?.visible) return;
      if (this.roleSession) this.handleRolePractice({ kind: 'next' });
      else this.tutorial?.skip();
    });
    if (this.mode === 'training') {
      kb?.on('keydown-F5', (event: KeyboardEvent) => {
        if (event.repeat || this.paused || this.settingsOverlay || this.moveList?.visible) return;
        if (this.roleSession || this.roleCoach?.blocksSimulation || this.gear5Coach?.session) {
          this.handleRolePractice({ kind: 'free' });
          return;
        }
        if (this.sample) this.sample.next(this.sim);
        else {
          this.dummy.next();
          const pad = getInputHub().gamepad;
          pad?.setSolo(this.dummy.mode !== 'human');
          this.padSlots = pad?.connectedSlots ?? 0;
        }
      });
      kb?.on('keydown-F6', (event: KeyboardEvent) => {
        if (!event.repeat && !this.paused && !this.settingsOverlay && !this.moveList?.visible) this.resetTraining();
      });
      const canToggle = (event: KeyboardEvent) => !event.repeat && !this.paused && !this.settingsOverlay
        && !this.moveList?.visible && !this.roleSession && !this.gear5Coach?.session;
      kb?.on('keydown-F7', (event: KeyboardEvent) => { if (canToggle(event)) this.sim.training.infiniteMeter = !this.sim.training.infiniteMeter; });
      kb?.on('keydown-F8', (event: KeyboardEvent) => { if (canToggle(event)) this.sim.training.infiniteHp = this.sample ? true : !this.sim.training.infiniteHp; });
      kb?.on('keydown-F9', (event: KeyboardEvent) => {
        if (event.repeat || this.settingsOverlay || this.paused || this.moveList?.visible) return;
        if (this.trainFreeze) {
          this.trainFreeze = false;
          this.trainStep = false;
          this.trainScale = 1;
        } else this.trainScale = this.trainScale === 1 ? 2 : this.trainScale === 2 ? 4 : 1;
        this.roleCoach?.setSpeed(this.trainScale);
        this.syncAudioPause();
      });
      kb?.on('keydown-F10', () => {
        if (this.settingsOverlay || this.paused || this.moveList?.visible) return;
        if (this.trainFreeze) this.trainStep = true;
        else this.trainFreeze = true;
        this.roleCoach?.setSpeed(0);
        this.syncAudioPause();
      });
    }
    // Port scores count fight frames only. Keep rematches and drills instant,
    // and let the next challenger speak alone after the opening bout.
    const portIntro = hasLocalDialogue() && !!port && !this.data_.portSpar;
    if (animeRequested && !sampleRequested && this.mode !== 'training' && (!port || portIntro)) {
      const speakers = this.sim.state.fighters.filter(fighter => !port || !port.wins || fighter.player === 1);
      this.openingSpeech = new FightOpeningSpeech(speakers.map(fighter => ({ characterId: fighter.def.id, player: fighter.player })), {
        audible: () => !this.audio.muted && this.audio.volume > 0 && this.audio.groupVolume('voice') > 0,
        onVoice: listener => this.audio.onVoice(listener),
        playIntro: speaker => this.audio.playEvent({ phase: 'intro', ...speaker }),
      });
      this.openingSpeech.tick(0);
      if (!this.openingSpeech.active) this.finishOpeningSpeech();
    } else if (this.mode !== 'training' && !port) this.playRoundAnnouncement();
    this.ready = true;
  }

  private playRoundAnnouncement(): void {
    this.audio.playPresentation({ phase: 'round', key: `round-${this.sim.state.round}`, round: this.sim.state.round,
      finalRound: this.sim.state.wins.every(win => win === 1) });
  }

  private finishOpeningSpeech(): void {
    this.openingSpeech?.dispose(); this.openingSpeech = null; this.openingSkip = false;
    // No combat has stepped yet: clean only this prelude before the ordinary round system starts.
    this.audio.clearFightSounds(); this.audio.playCue('marineford_ambient');
    this.discardPendingInput();
    if (!hasLocalDialogue() || !this.data_.portRun) this.playRoundAnnouncement();
  }

  /** 防御步先留出后退窗口，再让木桩走近出拳。 */
  private syncTutorialDummy(): void {
    if (this.tutorial?.active && this.tutorial.stepId === 'block') {
      this.tutorialBlockWait++;
      if (this.tutorialBlockWait > 45 && this.dummy.mode !== 'attack') {
        this.dummy.mode = 'attack';
        this.tutorialDroveDummy = true;
      }
      return;
    }
    this.tutorialBlockWait = 0;
    if (this.tutorialDroveDummy) {
      this.dummy.mode = 'stand';
      this.tutorialDroveDummy = false;
    }
  }

  // ---------- 暂停 ----------

  private pauseOnFocusLoss(): void {
    if (this.paused) return;
    this.togglePause();
    this.setPauseUiVisible(this.paused && !this.moveList?.visible);
  }

  private discardPendingInput(): void {
    this.skillClicks.clear();
    this.sim.clearInputs();
    this.pendingTraining = { p1: 0, p2: 0 };
    this.previousTraining = { p1: 0, p2: 0 };
    this.lastInput = { p1: 0, p2: 0 };
    getInputHub().flush();
  }

  private togglePause(tutorialComplete = false): void {
    this.pace.reset();
    const phase = this.sim.state.phase;
    if (!this.paused && phase !== 'fight' && phase !== 'intro') return;
    this.paused = !this.paused;
    this.versionLabel?.setVisible(this.paused || !!this.sample);
    this.muteText.setVisible(this.paused || !!this.sample);
    this.syncAudioPause();
    if (this.paused) {
      this.discardPendingInput();
      const bg = this.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x000000, 0.6).setOrigin(0).setDepth(200);
      const title = this.add
        .text(SCREEN_W / 2, ui(119), tutorialComplete ? '基础练习完成' : '暂停', { fontFamily: UI.font, fontSize: font(30), color: UI.title, fontStyle: 'bold' })
        .setOrigin(0.5)
        .setDepth(201)
        .setStroke('#071929', ui(2));
      const items = pauseEntries(this.data_, tutorialComplete);
      const entries: { label: string; action: PauseAction | 'practice' | 'gear5' }[] = [...items];
      if (this.data_.portRun) {
        const leave = entries.find(item => item.action === 'characters');
        if (leave) leave.label = '结束连战并选人  SELECT';
      }
      if (this.roleCoach) entries.splice(tutorialComplete ? 0 : 3, 0, { label: '学会这三招  ROLE PRACTICE', action: 'practice' });
      if (this.gear5Coach) entries.splice(3, 0, { label: '五档流程练习  GEAR 5', action: 'gear5' });
      this.pauseActions = entries.map((item) => item.action);
      const line = this.roleCoach ? 32 : 36;
      const panel = this.add.rectangle(SCREEN_W / 2, ui(84), ui(450), ui(130 + line * entries.length),
        0x091b2b, 0.98).setOrigin(0.5, 0).setDepth(200).setStrokeStyle(ui(1), 0x587383);
      const menu = new MenuList(this, SCREEN_W / 2 - ui(170), ui(162), entries.map(item => {
        const [label, value] = item.label.split(/\s{2,}/);
        return { label: label!, value: value ?? '' };
      }), line, '18px', 202, 353, 342);
      const hub = getInputHub();
      const keys = (hub.displayKeys ?? hub.keyConfig).p1;
      const hint = this.add.text(SCREEN_W / 2, ui(183 + line * entries.length),
        keys === PAD_HINTS ? '↑ ↓ 选择     X 确认     A 返回战斗' :
          this.dock?.usingMouse ? '点击选项     选择「继续」返回战斗' : `↑ ↓ 选择     Enter / ${keyLabel(keys.A)} 确认     Esc / ${keyLabel(keys.B)} 继续`,
        { fontFamily: UI.font, fontSize: font(13), color: UI.dim }).setOrigin(0.5).setDepth(202);
      this.pauseUi = { bg, panel, title, hint, menu };
    } else {
      this.pauseUi?.bg.destroy();
      this.pauseUi?.panel.destroy();
      this.pauseUi?.title.destroy();
      this.pauseUi?.hint.destroy();
      this.pauseUi?.menu.destroy();
      this.pauseUi = null;
      this.pauseActions = [];
    }
    this.roleCoach?.setVisible(!this.paused && !this.moveList?.visible);
    this.gear5Coach?.setVisible(!this.paused && !this.moveList?.visible && !this.roleCoach?.active);
    getInputHub().flush(!this.paused);
  }

  private syncAudioPause(): void {
    const showHelp = !this.paused && !this.settingsOverlay && !this.moveList?.visible;
    this.tutorial?.setVisible(showHelp);
    this.trainingText?.setVisible(showHelp && this.mode === 'training' && !this.roleCoach?.active && !this.dock?.usingMouse);
    if (this.paused || this.moveList?.visible || this.trainFreeze || this.settingsOverlay || this.roleCoach?.blocksSimulation) { this.audio.pause(); this.dailyAudio.interrupt(); this.subtitles.clear(); }
    else this.audio.resume();
  }

  private updatePaused(): void {
    const menu = this.pauseUi?.menu;
    if (!menu) return;
    const action = menu.update(getInputHub().edges());
    if (action === 'back') {
      this.togglePause();
      return;
    }
    if (action !== 'select') return;
    switch (this.pauseActions[menu.index]) {
      case 'resume':
        this.togglePause();
        break;
      case 'settings':
        this.openSettingsOverlay();
        break;
      case 'moves':
        this.toggleMoveList();
        break;
      case 'cpu':
        this.togglePause();
        this.launchCpuChallenge();
        break;
      case 'gear5':
        this.togglePause();
        this.toggleGear5Practice();
        break;
      case 'practice':
        this.togglePause();
        this.handleRolePractice({ kind: 'directory' });
        break;
      case 'characters':
        this.togglePause();
        this.scene.start('CharacterSelect', this.data_.portRun
          ? portSelection(this.data_.p1, readPresentation(this.registry)) : returnToSelection(this.data_));
        break;
      default:
        this.togglePause();
        this.scene.start('Title', this.data_);
    }
  }

  private setPauseUiVisible(v: boolean): void {
    if (!this.pauseUi) return;
    this.versionLabel?.setVisible(v);
    this.muteText.setVisible(v);
    this.pauseUi.bg.setVisible(v);
    this.pauseUi.panel.setVisible(v);
    this.pauseUi.title.setVisible(v);
    this.pauseUi.hint.setVisible(v);
    this.pauseUi.menu.setVisible(v);
  }

  private openSettingsOverlay(): void {
    if (this.settingsOverlay || this.scene.isActive('Settings')) return;
    this.settingsOverlay = true;
    this.setPauseUiVisible(false);
    getInputHub().flush();
    const study = this.mode === 'training' && !this.sample && !this.roleCoach?.active
      && !this.gear5Coach?.session && !this.tutorial?.active && this.useSprites && this.presentations[0]?.style === 'anime';
    this.scene.launch('Settings', { resumeScene: 'Fight', backData: this.data_,
      ...(study ? { trainingDisplay: this.trainingDisplay } : {}) });
    this.scene.bringToTop('Settings');
  }

  private onSettingsClosed(): void {
    this.settingsOverlay = false;
    getInputHub().flush();
    this.setPauseUiVisible(true);
    this.refreshControlHint();
    this.roleCoach?.setVisible(!this.paused && !this.moveList?.visible);
    this.gear5Coach?.setVisible(!this.paused && !this.moveList?.visible && !this.roleCoach?.active);
  }

  private launchCpuChallenge(): void {
    const next = cpuChallengeData({ ...this.data_, controlModes: getInputHub().controlModes });
    delete next.rolePractice;
    this.scene.start('Preload', next);
  }

  private handleRolePractice(action: RolePracticeAction): void {
    if (!this.roleCoach || this.mode !== 'training' || this.sample) return;
    if (action.kind !== 'close') this.gear5Coach?.stop();
    if (action.kind === 'choose') {
      const practice = practiceById(action.id) ?? drillById(action.id);
      if (!practice || practice.character !== this.data_.p1) return;
      if (practice.opponent !== this.data_.p2) {
        this.scene.start('Preload', { ...this.data_, p2: practice.opponent, tutorial: false, rolePractice: practice.id });
        return;
      }
      this.tutorial?.suspend(); this.tutorial = null; this.holdPose = undefined;
      this.roleSession = createPractice(practice); this.data_.rolePractice = practice.id;
      this.resetTraining();
    } else if (action.kind === 'start') {
      this.discardPendingInput(); this.roleSession?.start(); this.roleCoach.refresh(this.roleSession);
    } else if (action.kind === 'retry') this.resetTraining();
    else if (action.kind === 'next') {
      const practices = trainingChoices(this.data_.p1), index = practices.findIndex(practice => practice.id === this.roleSession?.practice.id);
      const next = practices[index + 1];
      if (next) this.handleRolePractice({ kind: 'choose', id: next.id }); else this.roleCoach.showDirectory();
    } else if (action.kind === 'directory') {
      this.discardPendingInput(); this.tutorial?.suspend(); this.tutorial = null;
      this.roleCoach.showDirectory();
    } else if (action.kind === 'free') {
      this.roleSession = null; delete this.data_.rolePractice; this.roleCoach.free(); this.dummy.mode = 'stand';
      this.sim.training = { infiniteHp: true, infiniteMeter: true }; this.resetTraining();
    } else if (action.kind === 'cpu') {
      const next = cpuChallengeData({ ...this.data_, difficulty: 'easy', controlModes: getInputHub().controlModes });
      delete next.rolePractice; this.scene.start('Preload', next);
    } else if (action.kind === 'characters') {
      this.scene.start('CharacterSelect', returnToSelection(this.data_));
    } else if (action.kind === 'close') this.roleCoach.closeMenu();
    this.discardPendingInput(); this.syncAudioPause();
  }

  private toggleGear5Practice(): void {
    if (!this.gear5Coach || this.paused || this.settingsOverlay || this.moveList?.visible) return;
    if (this.gear5Coach.session) {
      this.gear5Coach.stop(); this.sim.training = { infiniteHp: true, infiniteMeter: true };
      this.resetTraining(); return;
    }
    this.roleSession = null; delete this.data_.rolePractice; this.roleCoach?.free();
    this.tutorial?.suspend(); this.tutorial = null; this.holdPose = undefined; this.dummy.mode = 'stand';
    this.gear5Coach.start(this.sim); this.resetTraining();
  }

  private presentationFor(fighter: FighterState): CharacterPresentation | null {
    const base = this.presentations[fighter.player];
    return fighter.form ? base?.forms?.[fighter.form] ?? null : base;
  }

  private animationsFor(fighter: FighterState): AnimTable {
    const base = this.presentations[fighter.player];
    return fighter.form ? base?.forms?.[fighter.form]?.anims ?? {} : this.viewAnims[fighter.player];
  }

  /** Candidate practice also restores HP/burn; the regular training reset retains its existing rules. */
  private resetTraining(): void {
    this.skillClicks.clear();
    this.reach.forEach(reach => reach.clear());
    this.motion.reset();
    this.worldFraming = undefined;
    this.duelCam.reset();
    this.framingFrame = this.sim.state.frame;
    if (this.gear5Coach?.session) {
      this.gear5Coach.session.reset(this.sim); this.gear5Coach.refresh(this.sim);
    } else if (this.roleSession) {
      const restart = this.roleSession.status !== 'ready';
      this.roleSession.reset(this.sim);
      if (restart) this.roleSession.start();
      this.roleCoach?.showSession(this.roleSession);
    } else if (this.sample) this.sampleResetWorld = resetSampleRound(this.sim, this.sample);
    else this.sim.resetPositions();
    this.pendingTraining = { p1: 0, p2: 0 };
    this.previousTraining = { p1: 0, p2: 0 };
    this.lastInput = { p1: 0, p2: 0 };
    getInputHub().flush();
    this.fx.clear(); this.skillFx.clear(); this.after.clear(); this.prevProj.clear();
    this.duelEffects?.clear();
    this.feel.reset(); this.flow.reset();
    this.effectsCameraX = this.sim.state.cameraX;
    this.prevInstances = [-1, -1]; this.prevSegments = [null, null]; this.prevMoveIds = [null, null];
    this.prevStates = ['idle', 'idle']; this.prevAirborne = [false, false];
    this.prevPhase = this.sim.state.phase;
    this.slowAcc = 0;
    this.flash.setAlpha(0);
    this.wasRoundOver = false;
    this.winVoiceRound = -1;
    for (const popup of this.popups) popup.text.destroy();
    this.popups = [];
    this.hud.reset();
    this.dailyAudio.reset();
    this.audio.clearFightSounds(); this.audio.playCue('marineford_ambient');
    this.syncAudioPause();
    // A sample reset can be requested outside the normal drawing pass.
    if (this.sampleResetWorld) this.drawWorld(this.sampleResetWorld);
  }

  private studyMode(): StudyView {
    return this.mode === 'training' && !this.roleCoach?.active && !this.gear5Coach?.session && !this.tutorial?.active
      ? this.trainingDisplay.view : 'normal';
  }

  private applyStudyView(): void {
    const mode = this.studyMode();
    if (mode === 'normal' && this.appliedDisplay === mode) return;
    const camera = this.cameras.main.id;
    const show = (obj: Phaser.GameObjects.GameObject, visible: boolean) => {
      if (visible) obj.cameraFilter &= ~camera;
      else obj.cameraFilter |= camera;
    };
    const fx = mode === 'normal' || mode === 'clean';
    // Mask only the fight HUD. Pause, settings and the move list remain interactive.
    for (const node of this.children.list) {
      if ('depth' in node && typeof node.depth === 'number' && node.depth >= 50 && node.depth < 200) show(node, mode === 'normal');
    }
    show(this.flash, fx);
    show(this.worldLayer, mode !== 'arena');
    for (const node of this.worldLayer.list) {
      show(node, fx || node === this.gfx || !!this.views[0]?.owns(node) || !!this.views[1]?.owns(node));
    }
    this.appliedDisplay = mode;
  }

  private expectedInput(w: WorldState): number {
    const [hero, dummy] = w.fighters;
    const ahead = hero.facing === 1 ? Btn.Right : Btn.Left;
    switch (this.tutorial?.stepId) {
      case 'walk': return ahead;
      case 'light': return Btn.A;
      case 'heavy': return Btn.C;
      case 'block': return hero.facing === 1 ? Btn.Left : Btn.Right;
      case 'special': return Btn.Skill1;
      case 'combo': return dummy.comboHits === 1 ? Btn.C : Btn.A;
    }
    if (this.gear5Coach?.session?.stage === 'awaken') return Btn.Awakening;
    const practice = this.roleSession;
    if (!practice || practice.status !== 'running') return 0;
    const id = practice instanceof ComboPractice && practice.hits ? practice.drill.follow : practice.practice.moveId;
    const slot = hero.def.skillSlots?.indexOf(id) ?? -1;
    return slot >= 0 ? SKILL_BUTTONS[slot] ?? 0 : hero.def.moves.find(move => move.id === id)?.input.button ?? 0;
  }

  private drawWorld(w: WorldState): void {
    if (this.dock && this.mode === 'training') this.dock.highlight(this.expectedInput(w));
    this.subtitles.setY(this.roleCoach?.active ? 181 : this.gear5Coach?.session ? 215 : this.tutorial?.active ? 210 : this.data_.portRun ? 152 : 90);
    const hub = getInputHub();
    const display = hub.displayKeys ?? hub.keyConfig;
    this.skillBar.draw(this.sim, display, !!(this.roleCoach?.active || this.tutorial?.active || this.gear5Coach?.session), !!this.dock?.usingMouse);
    this.dock?.draw(this.sim, display.p1);
    this.gear5Hud.draw(this.sim, hub.awakeningBindings, !!this.roleCoach?.active || !!this.tutorial?.active,
      this.mode === 'versus' || (this.mode === 'training' && this.dummy.mode === 'human'), !!this.dock?.compact, display);
    this.trainingText.setVisible(this.mode === 'training' && !this.dock?.usingMouse && !this.roleCoach?.active && !this.paused && !this.moveList?.visible && !this.settingsOverlay);
    this.gear5Coach?.setVisible(!this.paused && !this.moveList?.visible && !this.roleCoach?.active);
    this.gear5Coach?.refresh(this.sim);
    const smooth = !this.sample && !this.trainFreeze && this.trainScale === 1 && !this.paused
      && !this.holdPose && this.useSprites && !this.debug.exactFrame && !this.roleCoach?.blocksSimulation
      && this.presentations.every(presentation => presentation?.style === 'anime');
    const slow = knockoutSlowMotion(w);
    const alpha = slow ? (this.slowAcc % 3 + this.step.alpha) / 3 : this.step.alpha;
    const visual = smooth ? this.motion.sample(w, alpha) : w;
    this.reprojectTransientEffects(visual.cameraX);
    this.draw(visual);
    this.practiceMarker?.clear();
    const marker = this.roleSession?.markerX;
    if (marker !== null && marker !== undefined && this.roleSession?.status === 'running') {
      const x = this.worldToScreenX(marker, visual.cameraX);
      this.practiceMarker?.lineStyle(ui(2), 0xffd60a, 0.8).lineBetween(x - ui(20), GROUND_SCREEN_Y + ui(5), x + ui(20), GROUND_SCREEN_Y + ui(5));
      this.practiceMarker?.lineBetween(x, GROUND_SCREEN_Y - ui(8), x, GROUND_SCREEN_Y + ui(9));
    }
    this.after.draw();
    this.fx.draw();
    const sources = (this.registry.get(SPRITE_SOURCES) as Record<string, string | null> | undefined) ?? {};
    this.hud.draw(w, {
      compact: !!this.dock?.compact,
      ...(this.data_.portRun ? { portStage: this.data_.portRun.wins + 1 } : {}),
      spar: !!this.data_.portSpar,
      armor: [this.sim.hasArmor(w.fighters[0]!), this.sim.hasArmor(w.fighters[1]!)],
      opening: !!this.openingSpeech?.active,
      practice: !!this.roleCoach?.active,
      source: this.mode === 'training' ? `${this.data_.p1}:${this.presentations[0] ? '新人物样板' : sources[this.data_.p1] ?? 'block'}  ${this.data_.p2}:${this.presentations[1] ? '新人物样板' : sources[this.data_.p2] ?? 'block'}` : '',
    });
    this.applyStudyView();
  }

  private refreshControlHint(): void {
    const text = this.sample ? this.sampleHint() : this.mode === 'training'
      ? `${p1MoveHint()}  |  Esc 暂停看出招表  F9慢放 F10逐帧 F11出招表 F12跳过引导`
      : `${p1MoveHint()}   Esc 暂停 / 出招表`;
    if (this.controlText.text !== text) this.controlText.setText(text);
  }

  private sampleHint(): string {
    return this.holdPose ? `静帧检查 ${this.holdPose} · 仅检查原画/根点，正常动作验收请去掉网址的 hold 参数`
      : sampleControlHint(this.sim.state.fighters, undefined, this.sample?.capabilities).split('\n')[0]!;
  }

  private toggleMoveList(): void {
    if (this.settingsOverlay || !this.moveList) return;
    this.pace.reset();
    if (!this.moveList.visible) this.discardPendingInput();
    const w = this.sim.state;
    this.moveList.toggle(getInputHub().keyConfig, [w.fighters[0]!.facing === 1, w.fighters[1]!.facing === 1]);
    this.roleCoach?.setVisible(!this.paused && !this.moveList.visible);
    this.gear5Coach?.setVisible(!this.paused && !this.moveList.visible);
    this.setPauseUiVisible(this.paused && !this.moveList.visible);
    this.syncAudioPause();
    getInputHub().flush();
  }

  private closeMoveList(): void {
    this.pace.reset();
    this.moveList?.hide();
    this.roleCoach?.setVisible(!this.paused);
    this.gear5Coach?.setVisible(!this.paused && !this.roleCoach?.active);
    this.syncAudioPause();
    this.setPauseUiVisible(this.paused);
    getInputHub().flush();
  }

  private checkGamepadDisconnect(): void {
    const slots = getInputHub().gamepad?.connectedSlots ?? 0;
    if ((this.padSlots & ~slots) && !this.paused) {
      this.togglePause();
      this.pauseUi?.title.setText('手柄已断开');
      this.pauseUi?.hint.setText('接回手柄按 X，或点击「继续」返回战斗');
    }
    this.padSlots = slots;
  }

  override update(_time: number, deltaMs: number): void {
    this.executionTrace.updateCount++;
    this.executionTrace.deltaMs = Number.isFinite(deltaMs) ? deltaMs : null;
    this.executionTrace.sceneTimeMs = _time;
    this.executionTrace.fixedSteps = this.executionTrace.simSteps = 0;
    if (!this.ready) { this.executionTrace.gate = 'not-ready'; return; }
    if (this.diagnostics?.visible) { this.executionTrace.gate = 'diagnostics'; return; }
    const steps = this.step.advance(deltaMs);
    this.executionTrace.fixedSteps = steps;
    this.executionTrace.gate = steps ? 'simulation' : 'no-fixed-step';
    if (this.settingsOverlay) { this.executionTrace.gate = 'settings'; return; }
    if (this.moveList?.visible) {
      this.executionTrace.gate = 'move-list';
      for (let i = 0; i < steps; i++) {
        const ev = getInputHub().edges();
        if (getInputHub().gamepad?.viewPressed || this.moveList.update(ev)) {
          this.closeMoveList();
          break;
        }
      }
      return;
    }
    if (this.paused) {
      this.executionTrace.gate = 'paused';
      for (let i = 0; i < steps && this.paused && !this.settingsOverlay && !this.moveList?.visible; i++) this.updatePaused();
      return;
    }
    this.checkGamepadDisconnect();
    if (this.paused) { this.executionTrace.gate = 'gamepad-pause'; return; }
    if (!this.openingSpeech?.active && !this.roleCoach?.blocksSimulation && !this.trainFreeze
      && this.trainScale === 1 && this.sim.state.phase === 'fight') {
      if (this.pace.stalled(performance.now(), this.sim.state.frame)) {
        this.togglePause();
        this.pauseUi?.title.setText('画面停顿，已暂停');
        this.pauseUi?.hint.setText('保持游戏窗口在前台，选择「继续」返回战斗');
        return;
      }
    } else this.pace.reset();
    const hub = getInputHub();
    if (this.openingSpeech?.active) {
      this.executionTrace.gate = 'opening-speech';
      const raw = hub.snapshot();
      const start = !!((raw.p1 | raw.p2) & Btn.Start);
      this.openingSpeech.tick(deltaMs, this.openingSkip || start);
      if (!this.openingSpeech.active) this.finishOpeningSpeech();
      this.drawWorld(this.sim.state);
      return;
    }
    if (this.roleCoach?.blocksSimulation) {
      this.executionTrace.gate = 'role-menu';
      for (let i = 0; i < steps; i++) this.roleCoach.updateMenu(hub.edges());
      this.drawWorld(this.sim.state);
      return;
    }
    for (let i = 0; i < steps; i++) {
      const raw = this.skillClicks.take(hub.snapshot());
      if (hub.gamepad?.viewPressed) {
        if (this.mode === 'training' || !this.dock || this.data_.controlModes?.[0] === 'classic') {
          this.toggleMoveList();
          return;
        }
        this.dock.switch();
      }
      const pressedStart = (raw.p1 | raw.p2) & Btn.Start & ~(this.lastInput.p1 | this.lastInput.p2);
      const before = this.sim.state;
      const phase = before.phase;
      if (pressedStart && (phase === 'fight' || phase === 'intro')) {
        this.lastInput = raw;
        this.togglePause();
        return;
      }
      if (phase === 'match_end' && (pressedStart || this.resultRequested || this.data_.portRun)) {
        this.resultRequested = false;
        const w = before;
        const winner: 0 | 1 = w.wins[0] > w.wins[1] ? 0 : 1;
        const result: ResultData = { ...this.data_, winner, wins: w.wins, report: this.report };
        if (this.data_.portRun) {
          result.portResult = this.data_.portSpar ? settleSpar(this.data_.portRun, winner, this.portFrames)
            : settlePort(this.data_.portRun, winner, this.portFrames);
          result.portTrial = judgeBout(result.portResult, this.report, w.fighters[0]);
          this.ready = false;
        }
        this.scene.start('Result', result);
        return;
      }
      // 比赛结束阶段不把 Start 传给 sim（由 Result 场景接管重开）
      this.lastInput = phase === 'match_end' ? { p1: raw.p1 & ~Btn.Start, p2: raw.p2 & ~Btn.Start } : raw;
      const forcedStep = this.mode === 'training' && this.trainStep;
      if (this.mode === 'training') {
        this.pendingTraining = captureTrainingInput(this.pendingTraining, this.previousTraining, this.lastInput);
        this.previousTraining = this.lastInput;
        if (this.trainFreeze && !forcedStep) { this.executionTrace.gate = 'training-freeze'; continue; }
        this.trainStep = false;
        this.trainTick++;
        if (!forcedStep && this.trainScale > 1 && this.trainTick % this.trainScale !== 0) { this.executionTrace.gate = 'training-slow'; continue; }
        this.lastInput = this.pendingTraining;
        this.pendingTraining = { p1: 0, p2: 0 };
      }
      // F10 means one combat step. Only automatic playback stretches a KO over three ticks.
      if (forcedStep) this.slowAcc = 0;
      else if (knockoutSlowMotion(before) && ++this.slowAcc % 3 !== 0) continue;
      if (this.cpu) {
        this.lastInput = setOpponentInput(this.lastInput, this.cpu.input(this.sim));
      } else if (this.roleSession?.status === 'running') {
        this.lastInput = setOpponentInput(this.lastInput, this.roleSession.dummyInput(this.sim));
      } else if (this.roleSession) {
        // Show recovery without accepting another attack or letting the free dummy take over.
        this.lastInput = { p1: 0, p2: 0 };
      } else if (this.mode === 'training' && !this.sample) {
        this.syncTutorialDummy();
        const d = this.tutorialDroveDummy ? guardLessonInput(this.sim, 1) : this.dummy.input(this.sim, 1);
        if (d !== null) this.lastInput = setOpponentInput(this.lastInput, d);
      }

      // The gate reads the same current history as core and runs once per real step,
      // after slow-motion/step buffering, never on skipped rendering ticks.
      if (this.sample) this.lastInput = this.sample.input(this.sim, this.lastInput);
      // The world view shares fighter objects. Keep just the two values that must survive step().
      const form0 = before.fighters[0].form, form1 = before.fighters[1].form;
      this.motion.capture(before);
      this.sim.step(this.lastInput);
      const world = this.sim.state;
      if (this.data_.portRun && phase === 'fight') this.portFrames++;
      if (this.mode !== 'training') recordContacts(this.report, this.sim.hits);
      this.executionTrace.simSteps++; this.executionTrace.totalSimSteps++;
      for (const fighter of world.fighters) {
        const side = fighter.player;
        if (!this.sample && this.presentations[side]?.style === 'anime') {
          this.motion.walks[side].step(fighter, world.frame, this.animationsFor(fighter), this.wideStage);
        }
        if (world.phase === 'fight' && (side ? form1 : form0) === 'gear5' && fighter.form === null) {
          this.audio.playEvent({ phase: 'form_exit', characterId: fighter.def.id, player: side, moveId: 'g5_exit' });
        }
      }
      this.gear5Coach?.session?.observe(this.sim);
      if (this.roleSession) {
        this.roleSession.observe(this.sim);
        const speaking = CREW_EDITION && this.roleSession.status === 'passed' && this.audio.skillVoicePlaying(0);
        this.roleCoach?.afterStep(this.sim, this.roleSession, speaking);
      }
      if (this.collectAuthoringHits) {
        for (const hit of this.sim.hits) {
          this.authoringHits.push({
            frame: hit.frame, moveId: hit.moveId, attacker: hit.attacker, defender: hit.defender,
            damage: hit.damage, kind: hit.kind, projectile: hit.projectile,
            comboHits: hit.comboHits, comboDamage: hit.comboDamage,
            hpAfterStep: [world.fighters[0].hp, world.fighters[1].hp],
          });
        }
        if (this.authoringHits.length > 32) this.authoringHits.splice(0, this.authoringHits.length - 32);
      }
      this.sampleResetWorld = null;
      // Check before any hit/KO audio, effects or drawing can consume an uncovered ending pose.
      // Ordinary recovery waits until both fighters have finished attacks and reactions.
      if (this.sample && sampleResetReason(this.sim)) {
        this.resetTraining();
        continue;
      }
      this.tutorial?.tick(this.sim, this.lastInput.p1);
      this.fx.tick();
      this.skillFx.tick();
      this.duelEffects?.step(world,reducedMotion(),[this.motion.walks[0].cycle,this.motion.walks[1].cycle]);
      // Feedback shares the simulation clock, including training freezes and KO slow motion.
      this.feel.tick();
      if (this.popups.length) this.tickPopups(1);
      this.after.tick();
      this.afterStep();
      if (this.roleCoach?.blocksSimulation) { this.discardPendingInput(); this.syncAudioPause(); break; }
      if (this.tutorialCompletePending) {
        this.tutorialCompletePending = false;
        this.togglePause(true);
        break;
      }
    }
    const w = this.sampleResetWorld ?? this.sim.state;
    const roundActive = w.phase === 'fight' || w.phase === 'intro';
    if (!this.wasRoundOver && !roundActive) this.wasRoundOver = true;
    if (this.wasRoundOver && roundActive) {
      this.hud.reset();
      this.wasRoundOver = false;
    }
    this.drawWorld(w);
    const dim = reducedMotion() ? 0 : this.feel.veilAlpha;
    if (dim > 0 && this.flash.fillColor !== this.feel.veilColor) this.flash.setFillStyle(this.feel.veilColor);
    this.flash.setAlpha(dim);
    if (this.muteText.visible) {
      const unavailableGroup = (['music', 'voice'] as const).find(group => ['download_failed', 'decode_failed', 'start_failed', 'unavailable'].includes(this.audio.hudState(group)));
      const audioHud = this.audio.hudState(unavailableGroup);
      this.muteText.setText(`${unavailableGroup === 'music' ? '音乐：' : unavailableGroup === 'voice' ? '人物：' : ''}${sfxHudText(audioHud)}`);
      const audioColor = audioHud === 'muted' ? '#d98a7a' : '#e8c36a';
      // Phaser setColor redraws and uploads the text texture even if unchanged.
      if (this.muteText.style.color !== audioColor) this.muteText.setColor(audioColor);
    }
    if (this.mode === 'training') {
      if (this.sample) this.refreshControlHint();
      const t = this.sim.training;
      const simple = this.data_.controlModes?.[0] === 'simple';
      this.trainingText.setPosition(ui(this.sample || !simple ? 480 : 720), ui(this.sample ? 96 : simple ? 521 : 501));
      this.trainingText.setText(
        `F5 对手 ${this.sample ? SAMPLE_DUMMY_LABELS[this.sample.mode] : DUMMY_NAMES[this.dummy.mode]}    F6 重置    F7 ${t.infiniteMeter ? '无限气' : '普通气'}    F8 ${this.sample ? '自动恢复' : t.infiniteHp ? '无限血' : '普通血'}    ${this.trainFreeze ? 'F9 恢复    F10 下一帧' : `F9 慢放 ${this.trainScale === 1 ? '1×' : `1/${this.trainScale}`}    F10 逐帧`}    F11 出招表`,
      );
      this.trainingText.setScale(Math.min(1, ui(simple ? 459 : 920) / Math.max(1, this.trainingText.width)));
    }
  }

  /** 每个逻辑步进之后：事件 → 特效 / 音效 / 提示；状态跃迁 → 尘土 / 慢镜头 / 闪白 */
  private afterStep(): void {
    const w = this.sim.state;
    const cam = w.cameraX;
    this.reprojectTransientEffects(cam);
    const sx = (x: number) => this.worldToScreenX(x, cam);
    const sy = (y: number) => this.worldToScreenY(y);
    const reduced = reducedMotion();

    let lastBlow: HitEvent | undefined;
    for (const contact of this.sim.hits) {
      const attacker = w.fighters[contact.attacker]!;
      let h = contact;
      const id = attacker.def.id;
      const kick = sanjiFootFirePresentation(id, contact.moveId);
      if (!this.sample && !this.holdPose && this.useSprites && attacker.moveId === contact.moveId && !contact.projectile &&
        (kick || ((id === 'luffy' || id === 'akainu') && extendedPunch(contact.moveId)))) {
        const art = this.presentationFor(attacker);
        if (art?.style === 'anime') {
          const frame = this.sim.currentFrame(attacker);
          const segment = frame?.hitId ?? 1;
          const current = currentAnimation(this.sim, attacker, this.animationsFor(attacker));
          if (kick && frame?.hitboxes?.length) {
            h = kickContact(contact, attacker, art.attachments[frameName(id, current.anim, current.index)], art.textureDensity ?? 1);
          } else if (!kick) {
            const reach = this.reach[contact.attacker];
            reach.observe(contact, attacker, segment);
            const pose = reach.select(id, attacker, current, art, segment);
            h = armContact(contact, attacker, art.attachments[frameName(id, pose.anim, pose.index)],
              art.textureDensity ?? 1, frame?.hitboxes);
          }
        }
      }
      const defender = w.fighters[h.defender]!;
      const dir: 1 | -1 = attacker.facing;
      this.skillFx.contact(h, w);
      this.duelEffects?.contact(h,w);
      // One decisive mark at the corrected contact point, including low attacks and projectiles.
      const finishes = finishingContact(w, h);
      if (finishes) lastBlow = h;
      else this.feel.onHit(h, w, reduced);
      const audioEvent = { characterId: attacker.def.id, materialCharacterId: h.projectile ? projectileMoveMaterial(h.moveId) ?? attacker.def.id : attacker.def.id, player: attacker.player, moveId: h.moveId, moveInstance: attacker.moveInstance, damage: h.damage, counter: h.counter, defenderId: defender.def.id, defenderPlayer: defender.player };
      switch (h.kind) {
        case 'hit':
          if (defender.iceTime && h.moveId==='sp_ice_mirror') {
            // The live skill panel owns the follow-up cue. A second floating
            // label here would cover the spoken line under the tutorial.
            this.audio.playEvent({ ...audioEvent, phase: 'hit', finalContact:true });
            break;
          }
          // Sparks are halved: the contact mark now carries the weight, the sparks only scatter.
          if (!finishes && !reduced) this.fx.hitSpark(sx(h.x), sy(h.y), h.damage * 0.5, h.counter ? IMPACT_COLORS.counter : fighterAccent(attacker.def), dir);
          this.audio.playEvent({ ...audioEvent, phase: 'hit', finalContact: finishes && hasLocalDialogue() });
          if (h.counter && !finishes) this.popup('破招', h.x, h.y, '#ffb395');
          break;
        case 'block':
          this.fx.blockSpark(sx(h.x), sy(h.y), dir);
          this.audio.playEvent({ ...audioEvent, phase: 'block' });
          this.popup('格挡', h.x, h.y, '#9be0ff');
          break;
        case 'armor':
          this.fx.hitSpark(sx(h.x), sy(h.y), h.damage * 0.5, IMPACT_COLORS.armor, dir);
          this.audio.playEvent({ ...audioEvent, phase: 'hit', finalContact: finishes && hasLocalDialogue() });
          this.popup('扛住一击', h.x, h.y, '#ffe0a1');
          break;
        case 'throw':
          this.audio.playEvent({ ...audioEvent, phase: 'throw' });
          this.popup('抓取', h.x, Math.min(attacker.y, defender.y) - 102 * SUBPIXEL, '#fff6e8');
          break;
        case 'tech':
          this.audio.playEvent({ ...audioEvent, phase: 'block' });
          this.popup('拆投', h.x, h.y, '#9be0ff');
          break;
        case 'reflect':
          this.fx.blockSpark(sx(h.x), sy(h.y), dir, IMPACT_COLORS.reflect);
          this.audio.playEvent({ ...audioEvent, phase: 'reflect' });
          this.popup('反弹', h.x, h.y, '#cecaff');
          break;
        case 'clash':
          this.fx.hitSpark(sx(h.x), sy(h.y), 20, IMPACT_COLORS.clash, 1);
          sfx().play('hit_heavy');
          this.popup('抵消', h.x, h.y, '#dde6ff');
          break;
        default:
          break;
      }
    }
    this.tickProjectiles(w, sx, sy);
    this.hud.onEvents(this.sim.hits, 1);

    const dailyFighters = w.fighters.map(f => {
      const table = this.animationsFor(f);
      const pose = currentAnimation(this.sim, f, table, this.motion.walks[f.player].pose(f));
      if (f.state !== 'idle' && !['walk_fwd', 'walk_back', 'dash', 'backdash'].includes(f.state) && !f.state.startsWith('jump_')) this.audio.interruptDailyVoice(f.player);
      return { player: f.player, characterId: f.def.id, state: f.state, x: f.x, airborne: f.airborne,
        animationFrame: pose.index, animationFrames: table[pose.anim]?.frames ?? 1, hitstop: f.hitstop };
    });
    for (const cue of this.dailyAudio.step(dailyFighters, w.phase === 'fight', this.sim.hits.length > 0, this.audio.voiceBusy(), this.audio.characterChatter)) {
      const played = this.audio.playCue(cue.id, cue.player === undefined ? {} : { player: cue.player });
      if (played && cue.id.startsWith('voice.') && cue.player !== undefined) this.dailyAudio.notePlayed(cue.player);
    }

    // Footwork dust and speed trails read the same post-step state; one bit per player.
    const speedGhosts = this.flow.step(w, this.feel, reduced);
    for (const f of w.fighters) {
      const i = f.player;
      // MotionFlow owns dust. A second emitter used to cover the shoes with blue discs.
      const prev = this.prevStates[i];
      if ((f.state === 'landing' || f.state === 'knockdown' || f.state === 'ko') && !f.airborne && (prev !== f.state || this.prevAirborne[i])) {
        this.audio.playEvent({ phase: 'landing', characterId: f.def.id, player: f.player });
      }
      // 击飞残影
      if ((f.state === 'hit_air' || f.state === 'ko') && f.airborne && w.frame % 3 === 0
        && f.hitstop === 0 && Math.abs(f.vx) + Math.abs(f.vy) >= 6 * SUBPIXEL) {
        this.spawnAfterimage(f, cam, 4, 0.16);
      } else if ((speedGhosts & (1 << i)) && f.state !== 'roll_fwd' && f.state !== 'roll_back') {
        this.spawnAfterimage(f, cam, 4, 0.19);
      }
      const mv = f.state === 'attack' || f.state === 'throw' ? f.moveId : null;
      const move = this.sim.move(f);
      if (mv && f.moveInstance !== this.prevInstances[i]) {
        // Connected command throws reset core's instance counter, but are still the same spoken move.
        if (!(f.state === 'throw' && prev === 'attack' && this.prevMoveIds[i] === mv)) {
          // The rapid opener of a metered exercise would be cut off by the follow-up.
          const opener = CREW_EDITION && i === 0 && this.roleSession instanceof ComboPractice
            && !!this.roleSession.drill.meter && this.roleSession.drill.moveId === mv;
          this.audio.playEvent({ phase: 'start', characterId: f.def.id, player: i, moveId: mv, moveInstance: f.moveInstance }, opener);
        }
        if (move && !move.throwData && !move.projectiles?.length && !move.frames.some(frame => frame.hitboxes?.length)) {
          // Install/dodge utility effects take effect at startMove, without a fabricated active hitbox.
          this.audio.playEvent({ phase: 'swing', characterId: f.def.id, player: i, moveId: mv, moveInstance: f.moveInstance, segmentId: 'utility' });
        }
        this.prevInstances[i] = f.moveInstance;
        if (move?.type === 'super' || move?.type === 'ultimate') this.feel.superStart(reduced);
      }
      const segment = activeSegment(f, move);
      if (segment && segment !== this.prevSegments[i]) {
        this.audio.playEvent({ phase: 'swing', characterId: f.def.id, player: i, moveId: mv ?? '', moveInstance: f.moveInstance, segmentId: segment });
      }
      this.prevSegments[i] = segment;
      const recoveryStart = move && f.state === 'attack' ? totalFrames(move) - move.frames.at(-1)!.duration
        : f.state === 'throw' && move?.throwData ? move.throwData.releaseFrame : null;
      if (move && recoveryStart !== null && f.stateFrame >= recoveryStart) {
        this.skillFx.recover(this.sim, i);
        this.audio.playEvent({ phase: 'recover', characterId: f.def.id, player: i, moveId: move.id, moveInstance: f.moveInstance });
      }
      if ((mv === 'sp_meteor' || mv === 'sp_meteor_rain') && w.frame % 3 === 0) {
        this.fx.castAura(sx(f.x), sy(f.y) - 48 * RENDER_SCALE);
      }
      this.prevStates[i] = f.state;
      this.prevMoveIds[i] = mv;
      this.prevAirborne[i] = f.airborne;
      // 灼烧火星
      if (f.burnFrames > 0 && w.frame % 5 === 0) this.fx.ember(sx(f.x), sy(f.y) - 40 * RENDER_SCALE);
    }

    // 阶段跃迁
    if (w.phase !== this.prevPhase) {
      if (w.phase === 'intro') {
        this.fx.clear(); this.after.clear(); this.skillFx.clear(); this.prevProj.clear();
        this.duelEffects?.clear();
        this.feel.reset(); this.flow.reset();
        this.prevInstances = [-1, -1]; this.prevSegments = [null, null];
        this.prevMoveIds = [null, null];
        // A new round clears idle buildup, but does not bypass the 20-second voice interval.
        this.dailyAudio.interrupt();
        this.audio.clearFightSounds(); this.audio.playCue('marineford_ambient');
        if (!this.data_.portRun) this.audio.playPresentation({ phase: 'round', key: `round-${w.round}`, round: w.round, finalRound: w.wins.every(win => win === 1) });
      }
      if (w.phase === 'fight') this.audio.playPresentation({ phase: 'fight', key: `fight-${w.round}`, round: w.round });
      if (w.phase === 'round_end') {
        this.dailyAudio.interrupt();
        this.audio.clearFightSounds(w.roundWinner);
        this.audio.playCue('marineford_ambient');
        const loser = w.roundWinner === null ? null : w.fighters[w.roundWinner === 0 ? 1 : 0]!;
        if (loser && w.timer !== 0) {
          // No white screen: the backdrop sinks, lines converge on the loser and the slow motion stretches it.
          const victor = w.fighters[loser.player === 0 ? 1 : 0]!, accent = fighterAccent(victor.def);
          const x = lastBlow?.x ?? loser.x, y = lastBlow?.y ?? loser.y - 40 * SUBPIXEL;
          const dir = loser.vx === 0 ? victor.facing : loser.vx > 0 ? 1 : -1;
          if (!reduced) this.fx.koBurst(sx(x), sy(y), accent, dir);
          this.feel.ko(x, y, dir, accent, w.frame, reduced);
          this.audio.playEvent({ phase: 'ko', characterId: loser.def.id, player: loser.player });
          this.audio.playPresentation({ phase: 'ko', key: `ko-${w.round}`, round: w.round });
        }
        this.slowAcc = 0;
      }
      this.prevPhase = w.phase;
    }
    if ((w.phase === 'round_end' || w.phase === 'match_end') && w.roundWinner !== null && w.phaseFrame >= victoryVoiceFrame(w.fighters[w.roundWinner]!.def.id) && this.winVoiceRound !== w.round) {
      this.winVoiceRound = w.round;
      const winner = w.fighters[w.roundWinner]!;
      this.audio.playEvent({ phase: 'win', characterId: winner.def.id, player: winner.player });
    }
  }

  private popup(msg: string, wx: number, wy: number, color: string): void {
    if (this.studyMode() !== 'normal') return;
    const px = this.worldToScreenX(wx, this.sim.state.cameraX);
    const py = this.worldToScreenY(wy) - 20 * RENDER_SCALE;
    // Successive blocks share a single label instead of stacking identical text.
    const previous = this.popups.find(item => item.text.text === msg && item.ttl > 12 && Math.abs(item.text.x - px) < ui(105));
    if (previous) {
      previous.text.setPosition(px, Math.min(py, previous.text.y)).setAlpha(1);
      previous.ttl = 32;
      return;
    }
    const t = this.add
      .text(px, py, msg, {
        fontFamily: UI.font,
          fontSize: font(14),
          stroke: '#071929',
          strokeThickness: ui(3),
        color,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(70);
    this.worldLayer.add(t);
    this.popups.push({ text: t, ttl: 32 });
  }

  private spawnAfterimage(f: FighterState, cameraX: number, life = 8, alpha = 0.4): void {
    const view = this.views[f.player];
    if (this.useSprites && view) {
      const table = this.animationsFor(f);
      const { anim, index } = currentAnimation(this.sim, f, table, this.motion.walks[f.player].pose(f));
      const name = frameName(f.def.id, anim, index);
      let x = this.worldToScreenX(f.x, cameraX), y = this.worldToScreenY(f.y);
      const presentation = this.presentationFor(f);
      const geometry = presentation?.attachments[name];
      const key = presentation?.frameTextures?.[name] ?? (f.form ? this.presentations[f.player]?.forms?.[f.form]?.key : undefined) ?? view.key;
      const scale = UI_SCALE / (presentation?.textureDensity ?? 1);
      if (geometry && this.textures.exists(key) && this.textures.get(key).has(name)) {
        // Afterimages use atlas pivots; compensate when the candidate's explicit root lies elsewhere.
        const frame = this.textures.get(key).get(name);
        x += f.facing * ((frame.customPivot ? frame.pivotX : 0.5) * geometry.size.width - geometry.root.x) * scale;
        y += ((frame.customPivot ? frame.pivotY : 1) * geometry.size.height - geometry.root.y) * scale;
      }
      this.after.spawnSprite(key, name, x, y, f.facing === -1, f.def.color, scale, life, alpha);
      return;
    }
    const box = this.sim.pushbox(f);
    this.after.spawnBox(
      this.worldToScreenX(box.x, cameraX),
      this.worldToScreenY(box.y),
      (box.w / SUBPIXEL) * RENDER_SCALE,
      (box.h / SUBPIXEL) * RENDER_SCALE,
      f.def.color,
    );
  }

  private tickPopups(steps: number): void {
    for (const p of this.popups) {
      p.ttl -= steps;
      if (!reducedMotion()) p.text.y -= 0.3 * steps * RENDER_SCALE;
      p.text.setAlpha(Math.min(1, p.ttl / 15));
    }
    this.popups = this.popups.filter((p) => {
      if (p.ttl <= 0) p.text.destroy();
      return p.ttl > 0;
    });
  }

  private worldToScreenX(x: number, cameraX: number): number {
    return SCREEN_W / 2 + (x - cameraX) / SUBPIXEL * RENDER_SCALE;
  }

  private reprojectTransientEffects(cameraX: number): void {
    const dx = (this.effectsCameraX - cameraX) / SUBPIXEL * RENDER_SCALE;
    this.effectsCameraX = cameraX;
    if (dx === 0) return;
    this.fx.shiftCamera(dx);
    this.after.shiftCamera(dx);
    for (const popup of this.popups) popup.text.x += dx;
  }

  private worldToScreenY(y: number): number {
    return GROUND_SCREEN_Y + ((y - GROUND_Y) / SUBPIXEL) * RENDER_SCALE;
  }

  private draw(w: WorldState): void {
    const g = this.gfx;
    g.clear();
    const push = allowShake() && !reducedMotion() && this.feel.shakeLevel > 0 ? this.feel.shakeOffset() : null;
    this.stage.announce(w, !!(this.tutorial?.active || this.roleCoach?.active || this.gear5Coach?.session), this.subtitles);

    const [a, b] = w.fighters;
    const reverse = (a.state === 'attack' || a.state === 'throw') && b.state !== 'attack' && b.state !== 'throw';
    for (let i = 0; i < 2; i++) {
      const f = (i === 0) !== reverse ? a : b;
      const view = this.views[f.player];
      if (this.useSprites && view && this.drawSprite(view, f, w.cameraX)) continue;
      view?.hide();
      if (this.useSprites && this.presentations[f.player]?.style === 'anime') {
        this.ready = false; this.audio.stopAll();
        this.scene.start('Preload', { ...this.data_, failure: [`人物动作纹理在运行中丢失：${view?.missingFrames.at(-1) ?? f.state}`] });
        return;
      }
      this.drawFighter(f, w.cameraX);
    }
    // Keep a short trail only for moving attacks. A grounded pose or jump must have one silhouette.
    for (const fighter of w.fighters) {
      const swap = this.views[fighter.player]?.takeSwap();
      if (swap && this.flow.live && fighter.state === 'attack' && !fighter.hitstop
        && Math.abs(fighter.vx) >= 3 * SUBPIXEL && w.phase === 'fight') {
        this.after.spawnPose(swap, poseGhostLife(swap.from, swap.to, swap.acting), 0.14);
      }
    }
    this.skillFx.begin();
    const sx = (x: number) => this.worldToScreenX(x, w.cameraX);
    const sy = (y: number) => this.worldToScreenY(y);
    this.skillFx.fighters(this.sim, sx, sy,
      player => this.useSprites && this.presentations[player]?.style === 'anime',
      (player, name) => this.views[player]?.socket(name) ?? null, w);
    for (const p of w.projectiles) if (!this.skillFx.projectile(p, this.sim, sx, sy)) this.drawProjectile(p, w.cameraX);
    this.skillFx.finish(sx, sy);
    this.duelEffects?.draw(this.sim,w,sx,sy,reducedMotion(),player=>this.views[player]?.frozenOutline());
    this.impact.draw(this.feel, this.sim, sx, sy, reducedMotion(),!!this.duelEffects);

    this.debug.draw(
      w,
      this.sim,
      this.lastInput,
      (x) => this.worldToScreenX(x, w.cameraX),
      (y) => this.worldToScreenY(y),
    );
    const bounds = unionFightBounds(this.views.map(view => view?.cameraBounds() ?? null).filter((box): box is FightBounds => box !== null));
    const viewport = {
      width: SCREEN_W, groundY: GROUND_SCREEN_Y, top: ui(76), sideMargin: ui(24),
      preferredZoom: this.sample || reducedMotion() ? 1 : 1.26,
    };
    this.worldFraming = this.wideStage ? this.duelCam.fit(w,viewport,bounds,reducedMotion())
      : fitFightFraming(bounds, viewport, this.worldFraming, Math.max(0, w.frame - this.framingFrame));
    this.framingFrame = w.frame;
    // The push-in and the shake are display only; the stored framing keeps easing undisturbed.
    const shown = punchFraming(this.worldFraming, allowShake() && !reducedMotion() ? this.feel.punch : 1, this.worldToScreenX(this.feel.focusX, w.cameraX),
      viewport, bounds);
    this.worldLayer.setScale(shown.zoom)
      .setPosition(shown.offsetX + (push?.x ?? 0) * UI_SCALE, shown.offsetY + (push?.y ?? 0) * UI_SCALE);
    const groundX = this.wideStage ? groundCameraX(w.cameraX,shown,SCREEN_W) : w.cameraX + (push?.x ?? 0)*SUBPIXEL/2;
    this.stage.draw(groundX,w.frame,push,shown.zoom);
    // Only changes of foreground, a new particle layer or a new sprite can disturb the order.
    const layers = this.worldLayer.list as (Phaser.GameObjects.GameObject & { depth: number })[];
    for (let i = 1; i < layers.length; i++) {
      if (layers[i]!.depth < layers[i - 1]!.depth) { this.worldLayer.sort('depth'); break; }
    }
  }

  /** 精灵渲染：状态色调（受击白 / 防御蓝 / 二档粉 / 灼烧橙）与闪避半透明由 tint / alpha 表现。 */
  private drawSprite(view: FighterView, f: FighterState, cameraX: number): boolean {
    const hitState = f.state === 'hit_stand' || f.state === 'hit_crouch' || f.state === 'hit_air';
    const move = this.sim.move(f);
    let tint: number | null = null;
    if (this.studyMode() === 'motion') tint = null;
    else if (f.justHit || (f.hitstop > 0 && hitState)) tint = reducedMotion() ? null : this.feel.hurtTint(f.player, f.hitstop);
    else if (f.state === 'block_stand' || f.state === 'block_crouch') tint = 0xd0eaff;
    else if (f.install) tint = 0xffc8dd;
    else if (f.burnFrames > 0) {
      // Keep the warm cast continuous. Avoid a hard full-body colour swap every four ticks.
      const warmth = reducedMotion() ? 0 : Math.sin(this.sim.state.frame * Math.PI / 30);
      tint = 0xff0000 | (Math.round(220 + warmth * 9) << 8) | Math.round(175 + warmth * 19);
    }
    else if (this.sim.hasArmor(f)) tint = 0xffeba2;
    const dodging = !!move?.dodge && this.sim.isStrikeInvulnerable(f);
    if(this.wideStage && this.studyMode()==='normal' && dodging && !reducedMotion()) {
      if(move?.id==='sp_ice_body')tint=0x81e7ff;
      if(move?.id==='sp_light_body')tint=0xffec94;
      if(move?.id==='sp_magma_body')tint=0xff885a;
    }
    const alpha = dodging ? 0.55 : this.sim.isStrikeInvulnerable(f) && (f.state === 'roll_fwd' || f.state === 'roll_back' || f.state === 'backdash') ? 0.9 : 1;
    const w = this.sim.state;
    // Keep grounded anime poses planted through the voice intro and round call.
    let offsetX = 0;
    if (w.phase === 'intro' && this.presentations[f.player]?.style !== 'anime' && !this.openingSpeech?.active) {
      const t = Math.min(1, w.phaseFrame / 30);
      offsetX = (1 - t) * (1 - t) * 160 * RENDER_SCALE * (f.player === 0 ? -1 : 1);
    }
    const isWinner = (w.phase === 'round_end' || w.phase === 'match_end') && w.roundWinner === f.player && w.phaseFrame > 30 && !f.airborne;
    const fd = this.sim.currentFrame(f);
    const anims = this.animationsFor(f);
    const anime = this.presentations[f.player]?.style === 'anime';
    let scale = anime || f.state === 'attack' || f.state === 'throw' ? 1 : animDrawScale(anims, f.state);
    // 连续精灵本身已经包含橡胶膨胀/巨拳，保持身体与脚底尺寸稳定。
    if (!anime && !anims.idle?.pixelArt) {
      if (move?.reflect && f.state === 'attack') scale = 1.16;
      else if (move?.id === 'sp_gigant_pistol' && fd?.hitboxes) scale = 1.18;
      else if (move?.id === 'sp_gear2' && f.state === 'attack') scale = 1.06;
    }
    const screenX = this.worldToScreenX(f.x, cameraX) + offsetX;
    let override = f.player === 0 && this.holdPose ? this.holdPose : isWinner
      ? { anim: 'win', stateFrame: w.phaseFrame - 31 } : this.motion.walks[f.player].pose(f);
    if (!override && anime && !this.sample && f.state === 'attack' && f.hitMask && (f.def.id === 'luffy' || f.def.id === 'akainu')) {
      const pose = currentAnimation(this.sim, f, anims);
      const adjusted = this.reach[f.player].select(f.def.id, f, pose, this.presentationFor(f), fd?.hitboxes?.length ? fd.hitId ?? 1 : null);
      if (adjusted !== pose) override = adjusted.anim + '/' + adjusted.index;
    }
    return view.update(
      this.sim,
      f,
      screenX,
      this.worldToScreenY(f.y),
      tint,
      alpha,
      override,
      scale * UI_SCALE,
      allowShake() && !reducedMotion() ? this.feel.jitter(f.player, f.hitstop, w.frame) * UI_SCALE : 0,
      this.studyMode() === 'silhouette',
      reducedMotion() ? 0 : this.feel.recoil(f.player),
      this.wideStage && anime && !this.holdPose && !isWinner && !reducedMotion() && !this.debug.exactFrame
        ? this.motion.walks[f.player].cycle : undefined,
    );
  }

  /**
   * 占位角色：身体色块 + 头 + 眼睛；出招 active 帧把攻击框画成"伸出的肢体"；
   * 受击闪白；防御蓝边；翻滚画成球；倒地横躺。
   */
  private drawFighter(f: FighterState, cameraX: number): void {
    const g = this.gfx;
    const box = this.sim.pushbox(f);
    const S = RENDER_SCALE;
    const sx = this.worldToScreenX(box.x, cameraX);
    const sy = this.worldToScreenY(box.y);
    const sw = (box.w / SUBPIXEL) * S;
    const sh = (box.h / SUBPIXEL) * S;
    const groundY = this.worldToScreenY(f.y);

    const lying = f.state === 'knockdown' || f.state === 'ko';
    const hitState = f.state === 'hit_stand' || f.state === 'hit_crouch' || f.state === 'hit_air';
    const blocking = f.state === 'block_stand' || f.state === 'block_crouch';
    const flash = f.justHit || (f.hitstop > 0 && hitState);
    const invuln = this.sim.isStrikeInvulnerable(f);
    const move = this.sim.move(f);
    const frameNo = this.sim.state.frame;
    let bodyColor = f.def.color;
    if (flash) bodyColor = 0xffffff;
    else if (f.state === 'getup' || f.state === 'throw_tech') bodyColor = 0x9d9d9d;
    else if (blocking) bodyColor = Phaser.Display.Color.IntegerToColor(f.def.color).darken(25).color;
    else if (f.install) bodyColor = Phaser.Display.Color.IntegerToColor(f.def.color).lighten(18).color;
    else if (f.fatigueFrames > 0) bodyColor = Phaser.Display.Color.IntegerToColor(f.def.color).desaturate(40).color;

    // 灼烧：身上冒橙色火点
    if (f.burnFrames > 0 && !lying) {
      for (let i = 0; i < 3; i++) {
        const px_ = sx + ((frameNo * 7 + i * 13) % Math.max(1, sw));
        const py_ = sy + ((frameNo * 5 + i * 29) % Math.max(1, sh));
        g.fillStyle(i % 2 ? 0xff9f1c : 0xff3860, 0.9).fillRect(px_, py_, 3 * S, 3 * S);
      }
    }
    // 二档：身后蒸汽
    if (f.install && !lying) {
      for (let i = 0; i < 4; i++) {
        const t = (frameNo * 3 + i * 17) % 40;
        const px_ = sx + sw / 2 - f.facing * (6 + t * 0.4) * S + ((i * 7) % 5) * S - 2 * S;
        g.fillStyle(0xffc8dd, 0.35 + 0.3 * (1 - t / 40)).fillCircle(px_, sy + (10 + i * 12 - t * 0.3) * S, (3 - t / 20) * S);
      }
    }
    // 熔岩化闪避：半透明橙红
    if (move?.dodge && invuln) {
      g.fillStyle(0xff6b35, 0.45).fillRect(sx, sy, sw, sh);
      g.lineStyle(1, 0xffd60a, 0.8).strokeRect(sx, sy, sw, sh);
      return;
    }
    // 橡胶气球：大圆
    if (move?.reflect && f.state === 'attack') {
      const cx = this.worldToScreenX(f.x, cameraX);
      const r = sh * 0.6;
      g.fillStyle(f.def.color, 1).fillCircle(cx, groundY - r, r);
      g.lineStyle(1, 0xffffff, 0.7).strokeCircle(cx, groundY - r, r);
      const headW = sw * 0.6;
      g.fillStyle(0xffe8d6, 1).fillRect(cx - headW / 2, groundY - r * 2 - 8 * S, headW, 10 * S);
      return;
    }

    if (lying) {
      const lw = sh * 0.9;
      const lx = f.facing === 1 ? sx + sw - lw : sx;
      g.fillStyle(bodyColor, 1).fillRect(lx, groundY - 14 * S, lw, 14 * S);
      return;
    }

    // 翻滚：一个球，无敌期间描白边
    if (f.state === 'roll_fwd' || f.state === 'roll_back') {
      const r = sw * 0.55;
      const cx = this.worldToScreenX(f.x, cameraX);
      g.fillStyle(bodyColor, 1).fillCircle(cx, groundY - r, r);
      if (invuln) g.lineStyle(1, 0xffffff, 0.9).strokeCircle(cx, groundY - r, r);
      return;
    }

    // 后撤步：向后倾斜的平行四边形（用两块矩形近似）
    if (f.state === 'backdash') {
      const lean = -f.facing * 6 * S;
      g.fillStyle(bodyColor, invuln ? 0.55 : 1).fillRect(sx + lean, sy, sw, sh / 2);
      g.fillStyle(bodyColor, invuln ? 0.55 : 1).fillRect(sx, sy + sh / 2, sw, sh / 2);
      return;
    }

    g.fillStyle(bodyColor, 1).fillRect(sx, sy, sw, sh);
    // 霸体：金色描边
    if (this.sim.hasArmor(f)) g.lineStyle(2 * S, 0xffd60a, 0.9).strokeRect(sx - 1 * S, sy - 1 * S, sw + 2 * S, sh + 2 * S);
    // 前冲：身后拖影
    if (f.state === 'dash') {
      g.fillStyle(bodyColor, 0.3).fillRect(sx - f.facing * 6 * S, sy + 4 * S, sw, sh - 4 * S);
    }
    // 防御：面朝侧一道蓝色护盾线
    if (blocking) {
      const shieldX = f.facing === 1 ? sx + sw + 2 * S : sx - 4 * S;
      g.fillStyle(0x48cae4, 1).fillRect(shieldX, sy + 4 * S, 2 * S, sh - 8 * S);
    }
    // 投技：攻击方伸手抓
    if (f.state === 'throw') {
      const armX = f.facing === 1 ? sx + sw : sx - 20 * S;
      g.fillStyle(f.def.color, 0.9).fillRect(armX, sy + sh * 0.25, 20 * S, 8 * S);
    }
    const headW = sw * 0.6;
    g.fillStyle(0xffe8d6, 1).fillRect(sx + (sw - headW) / 2, sy - 10 * S, headW, 10 * S);
    const eyeX = f.facing === 1 ? sx + sw / 2 + headW * 0.15 : sx + sw / 2 - headW * 0.25;
    g.fillStyle(0x000000, 1).fillRect(eyeX, sy - 7 * S, 2 * S, 2 * S);

    // 伸出的肢体：用当前帧的攻击框（无论是否已命中）表现；指令投的抓取框画成手
    const fd = this.sim.currentFrame(f);
    if (fd?.hitboxes && move?.throwData) {
      const [x, y, w, h] = fd.hitboxes[0]!;
      const wx = f.facing === 1 ? x : -x - w;
      g.fillStyle(0xffd60a, 0.5).fillRect(
        this.worldToScreenX(f.x + wx * SUBPIXEL, cameraX),
        this.worldToScreenY(f.y + y * SUBPIXEL),
        w * S,
        h * S,
      );
    } else if (fd?.hitboxes) {
      for (const hb of fd.hitboxes) {
        const [x, y, w, h] = hb;
        const wx = f.facing === 1 ? x : -x - w;
        g.fillStyle(f.def.color, 0.85).fillRect(
          this.worldToScreenX(f.x + wx * SUBPIXEL, cameraX),
          this.worldToScreenY(f.y + y * SUBPIXEL),
          w * S,
          h * S,
        );
      }
    } else if (f.state === 'attack') {
      // 启动 / 收招：画一段短肢体表示"正在出招"
      const armY = sy + sh * 0.3;
      const armX = f.facing === 1 ? sx + sw : sx - 8 * S;
      g.fillStyle(f.def.color, 0.6).fillRect(armX, armY, 8 * S, 6 * S);
    }
  }

  /** 飞行道具：犬头圆 + 尾；熔岩流星 = 发光团 + 下落尾。被弹反后变蓝。 */
  private drawProjectile(p: ProjectileState, cameraX: number): void {
    const g = this.gfx;
    const b = this.sim.projectileBox(p);
    const S = RENDER_SCALE;
    const sx = this.worldToScreenX(b.x, cameraX);
    const sy = this.worldToScreenY(b.y);
    const sw = (b.w / SUBPIXEL) * S;
    const sh = (b.h / SUBPIXEL) * S;
    const main = p.reflected ? 0x48cae4 : 0xff6b35;
    const accent = p.reflected ? 0xcaf0f8 : 0xffd60a;
    if (p.kind === 'dog') {
      const cx = sx + sw / 2;
      const cy = sy + sh / 2;
      g.fillStyle(main, 1).fillCircle(cx, cy, sw / 2);
      const dir = p.vx >= 0 ? 1 : -1;
      g.fillStyle(accent, 1).fillRect(cx + dir * sw * 0.15, cy - sh * 0.25, 4 * S, 4 * S);
      // 尾迹
      for (let i = 1; i <= 3; i++) g.fillStyle(main, 0.35 - i * 0.1).fillCircle(cx - dir * i * 8 * S, cy, sw / 2 - i * 2 * S);
    } else {
      const cx = sx + sw / 2;
      const cy = sy + sh / 2;
      const rx = Math.max(16 * S, sw * 0.7);
      const ry = Math.max(18 * S, sh * 0.78);
      g.fillStyle(0xffe066, 0.28).fillEllipse(cx, cy, rx * 2.1, ry * 2.1);
      g.fillStyle(main, 0.95).fillEllipse(cx, cy, rx * 1.55, ry * 1.7);
      g.fillStyle(accent, 0.9).fillEllipse(cx, cy + 2 * S, rx * 0.7, ry * 0.7);
      g.fillStyle(0xffffff, 0.45).fillEllipse(cx - 3 * S, cy - 4 * S, 5 * S, 4 * S);
      const dirY = p.vy >= 0 ? 1 : -1;
      for (let i = 1; i <= 5; i++) {
        g.fillStyle(main, 0.28 - i * 0.04).fillEllipse(cx, cy - dirY * i * 9 * S, rx * (1 - i * 0.12), ry * (1 - i * 0.1));
      }
    }
  }

  private tickProjectiles(w: WorldState, sx: (x: number) => number, sy: (y: number) => number): void {
    for (const p of w.projectiles) {
      if (!this.prevProj.has(p.id)) {
        const owner = w.fighters[p.owner]!;
        this.audio.playEvent({ phase: 'projectile_spawn', characterId: owner.def.id, materialCharacterId: projectileMaterial(p.kind) ?? owner.def.id, player: p.owner, moveId: p.moveId, projectileKind: p.kind });
      }
      if (p.kind === 'meteor') this.fx.meteorTrail(sx(p.x), sy(p.y));
    }
    for (const end of this.sim.projectileEnds) {
      const material = projectileMaterial(end.kind);
      const prior = this.prevProj.get(end.id);
      this.skillFx.projectileEnd(end, endedProjectileVisual(end, w, material ? characters[material]?.moves ?? [] : [], prior), prior);
      const owner = w.fighters[end.owner]!;
      // A wide single-hit wave may be born and consumed before any live-projectile sample.
      if (end.kind === 'twinkle_shining_wave' && !this.prevProj.has(end.id) && (end.reason === 'hit' || end.reason === 'block' || end.reason === 'clash')) {
        this.audio.playEvent({ phase: 'projectile_spawn', characterId: owner.def.id, materialCharacterId: material ?? owner.def.id, player: end.owner, moveId: end.moveId, projectileKind: end.kind });
      }
      this.audio.playEvent({ phase: 'projectile_end', characterId: owner.def.id, materialCharacterId: projectileMaterial(end.kind) ?? owner.def.id, player: end.owner, moveId: end.moveId, projectileKind: end.kind, endReason: end.reason });
      if (end.reason === 'ground' && end.kind === 'meteor') {
        this.fx.groundBurst(sx(end.x), sy(GROUND_Y));
        this.feel.thud(1.8, 0, 1, w.frame, reducedMotion());
      }
    }
    this.prevProj.clear();
    for (const p of w.projectiles) this.prevProj.set(p.id, { ...p });
  }
}
