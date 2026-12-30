import { Btn, K, P, Rng, SUBPIXEL, firstActiveFrame, inStartupOrActive, type FightSim, type FighterState, type PlayerIndex, type ProjectileState } from '@core/index';
import { DIFFICULTY, type AiAction, type AiOption, type AiProfile, type Btn4, type Difficulty } from './types';
import { actionCanReach } from './attackRange';
import { ExchangeMemory } from './exchangeMemory';

const BTN: Record<Btn4, number> = { A: Btn.A, B: Btn.B, C: Btn.C, D: Btn.D };
const NOTHING_TO_DO: readonly number[] = [];

/** Project only the visible projectile, not the other player's command or intended landing point. */
export function projectileThreat(p: ProjectileState, me: FighterState, range: number): boolean {
  if (p.owner === me.player || p.contacted === me.player) return false;
  if (p.vx === 0) {
    const dx = (me.x - p.x) * p.facing / SUBPIXEL;
    const margin = me.def.pushboxStand[2] / 2;
    if (dx < p.box[0] - margin || dx > p.box[0] + p.box[2] + margin) return false;
    const bottom = p.y + (p.box[1] + p.box[3]) * SUBPIXEL;
    const top = me.y + me.def.pushboxStand[1] * SUBPIXEL;
    const ticks = Math.min(32, p.ttl - 1);
    return p.y + p.box[1] * SUBPIXEL <= me.y &&
      bottom + p.vy * ticks + p.gravity * ticks * (ticks + 1) / 2 >= top;
  }
  return Math.sign(p.vx) === Math.sign(me.x - p.x) && Math.abs(p.x - me.x) < range * SUBPIXEL;
}

/**
 * CPU 对手。每帧 input(sim) 返回一名玩家的输入位图。
 * - 只读世界状态，只输出输入，搓招通过多帧脚本队列完成（AGENTS.md：AI 不直接改 core）
 * - 可种子随机，同一 seed 与同一对局输入 → 同一行为（保证可复现测试）
 * - 难度只改变"人的缺陷"参数：反应延迟、防御率、搓招成功率、连段意愿
 */
export class Cpu {
  private readonly rng: Rng;
  private readonly params;
  /** 待发送的输入脚本（每帧一个位图） */
  private script: number[] = [];
  /** 持续按住（防御 / 行走 / 奔跑） */
  private hold: { bits: number; frames: number; block?: boolean } | null = null;
  /** 下一次中立决策的逻辑帧；动作和硬直期间经过的时间同样计入反应间隔。 */
  private nextDecisionAt = 0;
  /** A safe awakening opportunity must remain observed for the same reaction delay. */
  private awakeningOpportunityAt: number | null = null;
  /** 同一招连续再出也要作为新动作观察。 */
  private lastOppInstance: number | null = null;
  private readWindup = false;
  private observedAttackAt = 0;
  private techAt: number | null = null;
  private fallingSince: number | null = null;
  private incomingSince: number | null = null;
  private shot: { id: number; instance: number; move: string; seen: number; repeated: boolean; answer?: boolean } | null = null;
  private airborneSince: number | null = null;
  private readonly memory = new ExchangeMemory();
  /** 特殊技冷却：motion+button → 上次使用的帧号（防止同一招无脑连发） */
  private lastUsed = new Map<string, number>();
  private frame = 0;
  /** 看到威胁后，等到 readyAt 才防御（反应延迟） */
  private pendingBlock: { readyAt: number; low: boolean } | null = null;
  /** 同一次出招只决定一次续招，避免在 hitstop 中反复重置搓招脚本。 */
  private comboConsideredInstance = -1;
  /** 诊断：实际读取 followups 的次数 */
  followupChecks = 0;

  constructor(
    private readonly player: PlayerIndex,
    private readonly profile: AiProfile,
    readonly difficulty: Difficulty = 'normal',
    seed = 1,
  ) {
    this.rng = new Rng(seed);
    this.params = DIFFICULTY[difficulty];
  }

  input(sim: FightSim): number {
    const w = sim.state;
    this.frame = w.frame;
    if (w.phase !== 'fight') {
      this.techAt = this.fallingSince = this.incomingSince = this.airborneSince = null;
      this.shot = null;
      this.memory.reset();
      this.comboConsideredInstance = -1;
      this.script = [];
      this.hold = null;
      this.pendingBlock = null;
      this.lastOppInstance = null;
      this.nextDecisionAt = 0;
      this.awakeningOpportunityAt = null;
      return 0;
    }
    const me = w.fighters[this.player];
    const opp = w.fighters[this.player === 0 ? 1 : 0];
    if (this.difficulty !== 'easy' && sim.hits.length) this.memory.observe(this.player, sim.hits, this.frame, w.fighters, this.params.reaction);
    const incoming = w.projectiles.find(p => p.vx !== 0 && projectileThreat(p, me, 220));
    if (incoming && this.shot?.id !== incoming.id) {
      const last = this.shot;
      this.shot = { id: incoming.id, instance: incoming.moveInstance, move: incoming.moveId, seen: this.frame,
        repeated: !!last && last.move === incoming.moveId && last.instance !== incoming.moveInstance && this.frame - last.seen <= 125 };
      this.incomingSince = null;
    }
    this.incomingSince = incoming ? this.incomingSince ?? this.frame : null;
    this.airborneSince = opp.airborne ? this.airborneSince ?? this.frame : null;
    if (me.state !== 'attack') this.comboConsideredInstance = -1;
    const safeAwakening = this.canAwakenSafely(sim, me, opp);
    if (!safeAwakening) this.awakeningOpportunityAt = null;
    else if (this.awakeningOpportunityAt === null) this.awakeningOpportunityAt = this.frame;

    if (me.state === 'thrown') {
      if (this.techAt === null) {
        this.script = []; this.pendingBlock = null; this.hold = null;
        const window = sim.move(opp)?.throwData?.techWindow ?? 0;
        // A short tech window is not permission to halve reaction time.
        this.techAt = window > this.params.reaction && this.roll(this.params.techChance)
          ? this.frame + this.params.reaction : -1;
      }
      return this.frame === this.techAt ? Btn.C : 0;
    }
    this.techAt = null;

    const falling = w.projectiles.find(p => p.vx === 0 && projectileThreat(p, me, 220));
    if (!falling) this.fallingSince = null;
    else {
      this.fallingSince ??= this.frame;
      if (this.frame - this.fallingSince >= this.params.reaction && this.actionable(me) && !this.hold?.block) {
        this.fallingSince = this.frame;
        if (this.roll(this.params.blockChance)) {
          this.script = [];
          this.enqueue({ kind: 'block', frames: Math.min(falling.ttl, 22), low: falling.guard === 'low' }, me, opp);
          return this.dequeue();
        }
        const evade = this.pick(this.profile.projectileAnswer, me, opp, sim);
        if (evade) {
          this.script = []; this.hold = null;
          this.enqueue(evade, me, opp);
          return this.dequeue();
        }
      }
    }

    if (me.state === 'hit_air' && me.vy > 0 && !me.hardKnockdown) return this.roll(this.params.comboWill) ? Btn.A : 0;

    const oppInstance = opp.state === 'attack' ? opp.moveInstance : null;
    const oppStarted = oppInstance !== null && oppInstance !== this.lastOppInstance;
    this.lastOppInstance = oppInstance;
    if (oppStarted) {
      this.observedAttackAt = this.frame;
      this.readWindup = false;
      this.pendingBlock = null;
    }

    // 新起手：只登记延迟防御，当帧不挡。已在预判防御中则保留。
    if (oppStarted && this.isThreat(sim, opp) && this.roll(this.params.blockChance)) {
      if (!this.hold?.block) {
        this.pendingBlock = {
          readyAt: this.frame + this.params.reaction,
          low: this.pickLow(sim, opp),
        };
      }
    }
    if (this.pendingBlock && !this.isThreat(sim, opp) && opp.state !== 'attack') this.pendingBlock = null;

    // 命中确认：必须在取消窗口内决策，不被中立决策间隔 / actionable 挡掉
    if (this.canCancelCombo(me)) {
      if (this.comboConsideredInstance !== me.moveInstance) {
        const confirm = this.profile.followups.find(group => group.from.includes(me.moveId ?? ''))?.confirmHitId;
        // A cancel window also opens on guard. A contact-specific route waits for its own real hit.
        if (confirm !== undefined && (sim.currentFrame(me)?.hitId !== confirm || !opp.justHit ||
          !sim.hits.some(hit => hit.attacker === this.player && hit.moveId === me.moveId && !hit.projectile && hit.kind === 'hit'))) {
          return this.dequeue();
        }
        this.comboConsideredInstance = me.moveInstance;
        const follow = this.decideFollowup(sim, me);
        if (follow) {
          this.script = [];
          this.hold = null;
          this.enqueue(follow, me, opp);
        }
      }
      return this.dequeue();
    }

    if (this.pendingBlock && this.frame >= this.pendingBlock.readyAt) {
      const pending = this.pendingBlock;
      this.pendingBlock = null;
      // 反应完成时重新检查剩余威胁，不能把等待过的帧数再加到持防时间里。
      // 对手已收招/离开射程时取消过期防御，让正常决策处理确反或接近。
      if (this.isThreat(sim, opp)) {
        this.script = [];
        this.enqueue({ kind: 'block', frames: this.threatFrames(sim, opp), low: pending.low }, me, opp);
        return this.dequeue();
      }
    }

    // After seeing two real shots, the same visible wind-up at close range is a cue.
    // A change of move beats the prediction. Cannot react before the normal delay.
    if (!this.readWindup && this.shot?.repeated && oppInstance !== null && this.shot.instance !== oppInstance &&
      opp.moveId === this.shot.move && this.frame - this.shot.seen <= 110 && this.difficulty !== 'easy' &&
      this.frame - this.observedAttackAt >= this.params.reaction && this.actionable(me) && !this.script.length &&
      Math.abs(opp.x - me.x) < 119 * SUBPIXEL) {
      this.readWindup = true;
      if (this.roll(this.difficulty === 'hard' ? 87 : 62)) return this.crossShot(me, opp);
    }
    // Repeated horizontal shots reward a timed forward roll, not rolling as soon as
    // the projectile appears. Only a move already visible for a full reaction qualifies.
    if (incoming && this.shot?.repeated && this.difficulty !== 'easy' && this.incomingSince !== null &&
      this.frame - this.incomingSince >= this.params.reaction && this.actionable(me) && !this.script.length &&
      incoming.vx * me.facing < 0 && !incoming.gravity && !incoming.vy) {
      const plan = this.shot;
      if (plan.answer === undefined && this.tryReflect(sim, me, opp, incoming)) {
        plan.answer = false;
        return this.dequeue();
      }
      plan.answer ??= this.roll(this.difficulty === 'hard' ? 91 : 70);
      if (plan.answer) {
        const { rollSpeed, rollInvuln } = me.def.movement;
        const margin = (me.def.pushboxStand[2] + incoming.box[2]) * SUBPIXEL / 2;
        const reach = (Math.abs(incoming.vx) + rollSpeed) * (rollInvuln - 2) - margin;
        if (Math.abs(incoming.x - me.x) > reach) return me.facing > 0 ? Btn.Right : Btn.Left;
        plan.answer = false;
        return this.crossShot(me, opp);
      }
    }

    if (this.script.length) return this.script.shift()!;
    if (this.hold) {
      if (--this.hold.frames <= 0) this.hold = null;
      else if (this.hold.block) return (this.hold.bits & Btn.Down) | (me.facing === 1 ? Btn.Left : Btn.Right);
      else return this.hold.bits;
    }

    // Don't let a guard expire between two hits of the same string. Keep the
    // previously chosen height, so a real high/low mix-up still beats it.
    if (me.state === 'block_stand' || me.state === 'block_crouch') {
      return (me.facing === 1 ? Btn.Left : Btn.Right) | (me.bits & Btn.Down);
    }
    if (!this.actionable(me)) return 0;

    if (this.frame < this.nextDecisionAt) return 0;
    this.nextDecisionAt = this.frame + this.params.reaction;

    if (safeAwakening && this.awakeningOpportunityAt !== null && this.frame - this.awakeningOpportunityAt >= this.params.reaction) {
      this.awakeningOpportunityAt = null;
      return Btn.Awakening;
    }
    const action = this.decide(sim, me, opp);
    if (action) {
      const room = me.facing === 1 ? me.x - sim.limits.left : sim.limits.right - me.x;
      const retreat = action.kind === 'backdash' || (action.kind === 'walk' && action.dir === -1);
      this.enqueue(retreat && room <= (me.def.pushboxStand[2] / 2 + 5) * SUBPIXEL
        ? { kind: 'block', frames: 8, low: !opp.airborne && this.pickLow(sim, opp) } : action, me, opp);
    }
    return this.dequeue();
  }

  private tryReflect(sim: FightSim, me: FighterState, opp: FighterState, shot: ProjectileState): boolean {
    const move = sim.effectiveMoves(me).find(candidate => candidate.reflect);
    const option = move && this.profile.projectileAnswer.find(({ action }) => action.kind === 'special'
      && action.motion === move.input.motion && (move.input.button & (action.button === 'P' ? P : K)) !== 0);
    if (!move || !option || option.action.kind !== 'special') return false;
    const index = move.frames.findIndex(frame => frame.hitboxes?.length);
    const active = move.frames[index], box = active?.hitboxes?.[0];
    if (!active || !box) return false;
    // Approximate the position of an already travelling shot, including the time
    // needed to enter the command. This ignores the opponent's next action.
    const speed = Math.abs(shot.vx) / SUBPIXEL, gap = Math.abs(shot.x - me.x) / SUBPIXEL;
    const starts = firstActiveFrame(move) + 3;
    if (gap < speed * starts + box[0] || gap > speed * (starts + active.duration - 3) + box[0] + box[2]) return false;
    if (!this.roll(this.difficulty === 'hard' ? 60 : 45)) return false;
    const reflect = this.pick([option], me, opp, sim);
    if (!reflect) return false;
    this.hold = null;
    this.enqueue(reflect, me, opp);
    return true;
  }

  private crossShot(me: FighterState, opp: FighterState): number {
    this.hold = null;
    this.enqueue({ kind: 'roll', dir: 1 }, me, opp);
    return this.dequeue();
  }

  private dequeue(): number {
    if (this.script.length) return this.script.shift()!;
    const h = this.hold;
    return h ? h.bits : 0;
  }

  private canCancelCombo(me: FighterState): boolean {
    return me.state === 'attack' && me.hasHit && me.stateFrame <= me.cancelUntil;
  }

  private decideFollowup(sim: FightSim, me: FighterState): AiAction | null {
    this.followupChecks++;
    if (!this.roll(this.params.comboWill)) return null;
    const myMove = sim.move(me);
    if (myMove?.id === 'g5_elastic_rush' && !me.formExitPending) return { kind: 'special', motion: '214', button: 'P' };
    if (this.profile.confirmCombo && myMove?.id === this.profile.confirmCombo.from) {
      return this.profile.confirmCombo.action;
    }
    const group = this.profile.followups.find((f) => f.from.includes('*') || (myMove && f.from.includes(myMove.id)));
    return group ? this.pick(group.options, me, undefined, sim) : null;
  }

  private decide(sim: FightSim, me: FighterState, opp: FighterState): AiAction | null {
    const dist = Math.abs(me.x - opp.x) / SUBPIXEL;
    const oppMove = sim.move(opp);
    if (sim.iceTimeEnabled && me.def.id==='aokiji' && dist<63 && !opp.airborne) {
      if (opp.iceTime && opp.stun>15) return {kind:'special', motion:'214',button:'P'};
      if (!opp.iceTime && (opp.state==='idle' || opp.state==='walk_fwd') && sim.state.frame>=(opp.iceImmuneUntil??0) &&
          this.roll(this.params.comboWill*.42)) return {kind:'special',motion:'214',button:'K',cooldown:115};
    }
    // A projectile move can have no melee boxes at all. Empty hands are not a
    // whiff before the shot is released, nor while it is bearing down on us.
    if (opp.state === 'attack' && oppMove && !inStartupOrActive(oppMove, opp.stateFrame)
      && this.frame - this.observedAttackAt >= this.params.reaction
      && !oppMove.projectiles?.some(p => p.frame >= opp.stateFrame)
      && (this.incomingSince === null || this.frame - this.incomingSince < this.params.reaction)
      && (this.fallingSince === null || this.frame - this.fallingSince < this.params.reaction) && this.roll(this.params.comboWill)) {
      // 确反按实际招式可达性筛选，不用近身分区截断长手的合法反击距离。
      const a = this.pick(this.profile.punish ?? this.profile.close, me, opp, sim);
      if (a) return a;
    }
    if (opp.state === 'attack' && this.frame - this.observedAttackAt >= this.params.reaction && oppMove && this.profile.armorBreak && sim.hasArmor(opp) && dist < this.profile.midRange && actionCanReach(this.profile.armorBreak, me, opp, sim.effectiveMoves(me), sim.limits) && this.roll(this.params.motionSuccess)) {
      return this.profile.armorBreak;
    }
    if (opp.state === 'attack' && this.frame - this.observedAttackAt >= this.params.reaction && this.isThreat(sim, opp) && this.pendingBlock === null && this.roll(this.params.blockChance)) {
      return { kind: 'block', frames: this.threatFrames(sim, opp), low: this.pickLow(sim, opp) };
    }

    // Vertical projectiles already had their delayed guard or evasion decision in input().
    if (this.incomingSince !== null && this.frame - this.incomingSince >= this.params.reaction) {
      const a = this.pick(this.profile.projectileAnswer, me, opp, sim);
      if (a) return a;
    }

    if (this.airborneSince !== null && this.frame - this.airborneSince >= this.params.reaction && dist < 120 && opp.y < -20 * SUBPIXEL) {
      const a = this.pick(this.profile.antiAir, me, opp, sim);
      if (a) return a;
    }

    if (opp.state === 'knockdown' || opp.state === 'getup') {
      const a = this.pick(this.profile.okizeme, me, opp, sim);
      if (a) return a;
    }

    // Learn only from past exchanges, not from buttons or a queued move.
    // The opponent can exploit the read by varying the next approach.
    const read = this.memory.take(this.frame);
    if (read && this.roll(this.difficulty === 'hard' ? 58 : 32)) {
      if (read === 'guard' && dist <= this.profile.closeRange) {
        const grab = { kind: 'throw' } as const;
        if (actionCanReach(grab, me, opp, sim.effectiveMoves(me), sim.limits)) return grab;
        return { kind: 'walk', dir: 1, frames: 6 };
      }
      if (read === 'pressure' && dist < this.profile.midRange) {
        // Step out of reach to invite a whiff. The wall check in input() also applies here.
        return { kind: 'walk', dir: -1, frames: 7 };
      }
      if (read === 'projectile' && dist > this.profile.closeRange) {
        return this.profile.guardOnApproach ? { kind: 'roll', dir: 1 } : { kind: 'jump', dir: 1 };
      }
    }

    if (!this.roll(this.params.aggression)) {
      if (this.profile.guardOnApproach && dist <= this.profile.midRange) {
        return { kind: 'block', low: !opp.airborne && this.roll(75), frames: this.params.reaction };
      }
      return this.roll(50) ? { kind: 'wait', frames: 6 } : { kind: 'walk', dir: dist < this.profile.closeRange ? -1 : 1, frames: 8 };
    }
    const zone = dist < this.profile.closeRange ? this.profile.close : dist < this.profile.midRange ? this.profile.mid : this.profile.far;
    return this.pick(zone, me, opp, sim) ?? { kind: 'walk', dir: 1, frames: 8 };
  }

  private canAwakenSafely(sim: FightSim, me: FighterState, opp: FighterState): boolean {
    if (sim.awakeningAvailability(this.player) !== 'ready') return false;
    const dist = Math.abs(me.x - opp.x) / SUBPIXEL;
    // React to visible current danger only; never inspect the player's next input.
    if (sim.state.projectiles.some(p => projectileThreat(p, me, 320))) return false;
    if (opp.airborne) return false;
    const move = sim.move(opp);
    if (opp.state === 'attack') {
      const remaining = move ? move.frames.reduce((total, frame) => total + frame.duration, 0) - opp.stateFrame : 0;
      return !!move && !inStartupOrActive(move, opp.stateFrame) && remaining >= 36 && dist >= 120;
    }
    return dist >= 220 && !['throw', 'thrown'].includes(opp.state);
  }

  private isThreat(sim: FightSim, opp: FightSim['state']['fighters'][number]): boolean {
    if (opp.state !== 'attack') return false;
    const m = sim.move(opp);
    if (!m || !inStartupOrActive(m, opp.stateFrame)) return false;
    let reach = 0;
    for (const f of m.frames) for (const hb of f.hitboxes ?? []) reach = Math.max(reach, hb[0] + hb[2]);
    const me = sim.state.fighters[this.player];
    const remaining = Math.max(0, firstActiveFrame(m) - opp.stateFrame);
    const towards = Math.sign(opp.x - me.x) === Math.sign(me.vx) ? (Math.abs(me.vx) * remaining) / SUBPIXEL : 0;
    const advance = Math.max(0, ...m.frames.map((f) => f.velocity?.x ?? 0)) * remaining;
    return Math.abs(me.x - opp.x) / SUBPIXEL - towards - advance < reach + 40;
  }

  private threatFrames(sim: FightSim, opp: FighterState): number {
    const m = sim.move(opp);
    if (!m) return 12;
    const total = m.frames.reduce((n, f) => n + f.duration, 0);
    let lastActiveEnd = 0;
    let acc = 0;
    for (const f of m.frames) {
      acc += f.duration;
      if (f.hitboxes) lastActiveEnd = acc;
    }
    const until = Math.max(lastActiveEnd, Math.min(total, lastActiveEnd + 4)) - opp.stateFrame;
    return Math.max(8, until + 4);
  }

  private pickLow(sim: FightSim, opp: FighterState): boolean {
    const g = sim.move(opp)?.guard;
    if (g !== 'low' && g !== 'high') return this.roll(50);
    const correct = this.roll(this.difficulty === 'hard' ? 85 : this.difficulty === 'normal' ? 72 : 56);
    return correct === (g === 'low');
  }

  private actionable(me: FighterState): boolean {
    return me.state === 'idle' || me.state === 'walk_fwd' || me.state === 'walk_back' || me.state === 'crouch' || me.state === 'dash';
  }

  private enqueue(a: AiAction, me: FighterState, opp: FighterState): void {
    const F = me.facing === 1 ? Btn.Right : Btn.Left;
    const B = me.facing === 1 ? Btn.Left : Btn.Right;
    const D = Btn.Down;
    switch (a.kind) {
      case 'walk':
        this.hold = { bits: a.dir === 1 ? F : B, frames: a.frames };
        break;
      case 'run':
        this.script = [F, 0, F];
        this.hold = { bits: F, frames: a.frames };
        break;
      case 'backdash':
        this.script = [B, 0, B, 0];
        break;
      case 'jump': {
        const dir = a.dir === 1 ? F : a.dir === -1 ? B : 0;
        const s: number[] = [Btn.Up | dir, Btn.Up | dir, Btn.Up | dir, Btn.Up | dir, 0];
        if (a.attack) {
          for (let i = 0; i < (a.delay ?? 12); i++) s.push(0);
          s.push(BTN[a.attack], 0);
        }
        this.script = s;
        break;
      }
      case 'normal': {
        const dir = a.forward ? F : 0;
        const stance = a.stance === 'crouch' ? D : 0;
        this.script = [stance | dir | BTN[a.button], stance | dir, 0];
        break;
      }
      case 'throw':
        this.script = [F | Btn.C, F, 0];
        break;
      case 'special':
        this.script = this.motionScript(a.motion, a.button === 'P' ? P : K, F, B, D);
        this.lastUsed.set(`${a.motion}${a.button}`, this.frame);
        break;
      case 'block':
        this.hold = { bits: a.low ? B | D : B, frames: a.frames, block: true };
        break;
      case 'roll':
        this.script = [(a.dir === 1 ? F : B) | Btn.A | Btn.B, 0];
        break;
      case 'wait':
        this.hold = { bits: 0, frames: a.frames };
        break;
    }
    void opp;
  }

  private motionScript(motion: string, buttons: number, F: number, B: number, D: number): number[] {
    const btn = buttons === P ? Btn.C : Btn.D;
    if (!this.roll(this.params.motionSuccess)) return [btn, 0];
    switch (motion) {
      case '236':
        return [D, D | F, F | btn, 0];
      case '214':
        return [D, D | B, B | btn, 0];
      case '623':
        return [F, 0, D, D | F, D | F | btn, 0];
      case '22':
        return [D, 0, D | btn, 0];
      case '236236':
        return [D, D | F, F, 0, D, D | F, F | btn, 0];
      case '214214':
        return [D, D | B, B, 0, D, D | B, B | btn, 0];
      default:
        return [btn, 0];
    }
  }

  private roll(percent: number): boolean {
    return this.rng.nextInt(100) < percent;
  }

  private pick(options: AiOption[], me: FighterState, opp?: FighterState, sim?: FightSim): AiAction | null {
    const ok = options.filter((o) => {
      if (opp && !actionCanReach(o.action, me, opp, sim?.effectiveMoves(me), sim?.limits)) return false;
      if (o.action.kind !== 'special') return true;
      if ((o.action.minMeter ?? 0) > me.meter) return false;
      const action = o.action;
      if (sim && (me.form === 'gear5' || me.fatigueSource === 'gear5' && me.fatigueFrames > 0)) {
        const buttons = action.button === 'P' ? P : K;
        if (!sim.effectiveMoves(me).some(move => move.input.motion === action.motion && (move.input.button & buttons) !== 0
          && !move.install && (move.meterCost ?? 0) <= me.meter)) return false;
      }
      const last = this.lastUsed.get(`${o.action.motion}${o.action.button}`);
      return last === undefined || this.frame - last >= (o.action.cooldown ?? 0);
    });
    const total = ok.reduce((n, o) => n + o.weight, 0);
    if (total <= 0) return null;
    let r = this.rng.nextInt(total);
    for (const o of ok) {
      r -= o.weight;
      if (r < 0) return o.action;
    }
    return ok[ok.length - 1]?.action ?? null;
  }

  get pending(): readonly number[] {
    return this.script.length ? this.script : NOTHING_TO_DO;
  }
}
