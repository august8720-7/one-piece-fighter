import type { FightSim } from '@core/index';
import type { RolePracticeSession } from './rolePractice';
import { ComboPractice } from './comboPractice';

/** Only the presentation waits. Practice success belongs to the original contact observer. */
export class PracticePlayback {
  private endFrame: number | null = null;
  private lastHit = -1;
  private hitCount = 0;
  private damage = 0;
  private reflected = false;
  private instance = -1;
  finishing = false;

  get result(): string {
    const hits = this.hitCount ? `${this.hitCount} 段命中   ${this.damage} 伤害` : '';
    return this.reflected ? (hits ? `反射成功   回击 ${this.damage} 伤害` : '反射成功') : hits;
  }

  /** Count only the target move of the current attempt. Throw latches and chip aren't hits. */
  step(sim: FightSim, session: RolePracticeSession, skillSpeaking = false): void {
    const { fighters, frame, projectiles, phase } = sim.state;
    const target = session.practice.moveId;
    const player = fighters[0];
    if (this.endFrame === null && player.moveId === target && this.instance !== player.moveInstance) {
      this.instance = player.moveInstance;
      this.hitCount = this.damage = 0;
    }
    for (const hit of sim.hits) {
      if (hit.attacker !== 0 || hit.defender !== 1) continue;
      if (session.practice.result === 'reflect' && hit.kind === 'reflect' && hit.projectile && hit.moveId === 'sp_inugami') {
        this.reflected = true;
        continue;
      }
      const returning = this.reflected && hit.projectile && hit.moveId === 'sp_inugami';
      if (hit.kind !== 'hit' || hit.damage <= 0 || (hit.moveId !== target && !returning)) continue;
      this.hitCount++;
      this.damage += hit.damage;
      this.lastHit = frame;
    }
    if (session instanceof ComboPractice) {
      this.hitCount = session.hits;
      this.damage = session.damage;
    }
    if (session.status !== 'passed' && session.status !== 'failed') return;
    this.endFrame ??= frame;
    const elapsed = frame - this.endFrame;
    const settled = fighters.every(f => !f.airborne && !f.hitstop
      && (f.state === 'idle' || f.state === 'crouch' || f.state === 'ko'));
    // Let the whole kick, release or return projectile play. Never trap the UI on an unending state.
    const motion = elapsed < 150 && (elapsed < (session.status === 'passed' ? 42 : 15)
      || frame - this.lastHit < 24 || !settled || projectiles.length > 0);
    // A stuck output device cannot keep an already completed drill on screen indefinitely.
    const voice = session.status === 'passed' && skillSpeaking && elapsed < 210;
    this.finishing = phase === 'fight' && (motion || voice);
  }
}
