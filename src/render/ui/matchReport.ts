import type { HitEvent } from '@core/index';

const empty = () => ({ hits: 0, counters: 0, blocks: 0, longest: 0, bestDamage: 0 });
export type MatchReport = readonly [ReturnType<typeof empty>, ReturnType<typeof empty>];
export const newMatchReport = (): MatchReport => [empty(), empty()];

/** Feed once per simulation step. The KO hit is recorded even if this step changed phase. */
export function recordContacts(report: MatchReport, events: readonly HitEvent[]): void {
  for (const event of events) {
    if (event.kind === 'block') {
      report[event.defender].blocks++;
    } else if (event.kind === 'hit' && event.damage > 0) {
      const attacker = report[event.attacker];
      attacker.hits++;
      if (event.counter) attacker.counters++;
      attacker.longest = Math.max(attacker.longest, event.comboHits);
      attacker.bestDamage = Math.max(attacker.bestDamage, event.comboDamage);
    }
  }
}
