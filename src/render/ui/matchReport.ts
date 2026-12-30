import type { HitEvent } from '@core/index';

const empty = () => ({ hits: 0, counters: 0, blocks: 0, longest: 0, bestDamage: 0, firstBlood: false, hurt: false });
export type MatchReport = readonly [ReturnType<typeof empty>, ReturnType<typeof empty>];
export const newMatchReport = (): MatchReport => [empty(), empty()];

/** Feed once per simulation step. The KO hit is recorded even if this step changed phase. */
export function recordContacts(report: MatchReport, events: readonly HitEvent[]): void {
  const untouched = !report[0].hurt && !report[1].hurt;
  let landed = 0;
  for (const event of events) {
    if (event.kind === 'block') {
      report[event.defender].blocks++;
    } else if (event.damage > 0 && (event.kind === 'hit' || event.kind === 'armor')) {
      // An armored trade still costs health, so it also settles who struck first.
      landed |= 1 << event.attacker;
      report[event.defender].hurt = true;
      if (event.kind !== 'hit') continue;
      const attacker = report[event.attacker];
      attacker.hits++;
      if (event.counter) attacker.counters++;
      attacker.longest = Math.max(attacker.longest, event.comboHits);
      attacker.bestDamage = Math.max(attacker.bestDamage, event.comboDamage);
    }
  }
  // A same-step trade gives the opening hit to nobody.
  if (untouched && (landed === 1 || landed === 2)) report[landed === 1 ? 0 : 1].firstBlood = true;
}
