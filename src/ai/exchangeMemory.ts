import type { HitEvent, PlayerIndex } from '@core/index';

export type Read = 'guard' | 'pressure' | 'projectile';

/**
 * One short-lived prediction per pair of similar exchanges. The only evidence is
 * previous resolved contacts. A multi-hit attack is never a series of decisions.
 */
export class ExchangeMemory {
  private last: { kind: Read; frame: number; instance: number } | null = null;
  private plan: { kind: Read; earliest: number; expires: number } | null = null;

  reset(): void { this.last = this.plan = null; }

  observe(player: PlayerIndex, hits: readonly HitEvent[], frame: number,
    fighters: readonly { moveInstance: number }[], reaction: number): void {
    for (const hit of hits) {
      if (hit.kind !== 'block' && hit.kind !== 'hit' && hit.kind !== 'armor') continue;
      const kind: Read | null = hit.attacker === player
        ? hit.kind === 'block' && !hit.projectile ? 'guard' : null
        : hit.projectile ? 'projectile' : 'pressure';
      if (!kind) { this.reset(); continue; }
      const instance = fighters[hit.attacker]!.moveInstance;
      if (this.last?.kind === kind && this.last.instance === instance) continue;
      if (this.last?.kind === kind && frame - this.last.frame <= 240) {
        this.plan = { kind, earliest: frame + reaction, expires: frame + 105 };
        this.last = null;
      } else {
        if (this.plan?.kind !== kind) this.plan = null;
        this.last = { kind, frame, instance };
      }
    }
  }

  take(frame: number): Read | null {
    if (!this.plan || frame < this.plan.earliest) return null;
    const plan = this.plan;
    this.plan = null;
    return frame <= plan.expires ? plan.kind : null;
  }
}
