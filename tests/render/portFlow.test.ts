import { describe, expect, it } from 'vitest';
import { FightSim } from '../../src/core';
import { characters, characterAi } from '../../src/characters';
import { Cpu } from '../../src/ai/cpu';
import { PORT_PICKS, portFight, portSelection, portStart, settlePort, settleSpar } from '../../src/render/ui/portFlow';
import { PortRecords } from '../../src/render/ui/portRun';

const profile = { art: 'anime', quality: 'high', scope: 'full' } as const;

describe('port challenge integrated with the playable roster', () => {
  it.each(PORT_PICKS)('%s has six distinct eligible opponents, full resources and rising difficulty', hero => {
    let run = portStart(hero);
    const records = new PortRecords(null);
    const order: string[] = [], levels: string[] = [];
    for (let i = 0; i < 6; i++) {
      const next = portFight(run, profile, ['simple', 'simple']);
      expect(next).toMatchObject({ ...profile, p1: hero, mode: 'cpu', controlModes: ['simple', 'classic'] });
      expect(next.portRun?.wins).toBe(i);
      expect(characters[next.p2]).toBeDefined();
      expect(characterAi[next.p2]).toBeDefined();
      order.push(next.p2); levels.push(next.difficulty!);
      const win = settlePort(run, 0, 600, records);
      expect(win.state).toBe(i === 5 ? 'clear' : 'next');
      expect(win.lastFoe).toBe(next.p2);
      run = win.run;
    }
    expect(levels).toEqual(['easy', 'easy', 'normal', 'normal', 'hard', 'hard']);
    expect(new Set(order).size).toBe(6);
    expect(order).not.toContain(hero);
    expect(order.every(id => PORT_PICKS.includes(id))).toBe(true);
    if (PORT_PICKS.length === 7) expect(order.sort()).toEqual(PORT_PICKS.filter(id => id !== hero).sort());
    expect(records.get(hero)).toEqual({ wins: 6, bestFrames: 3600 });
    expect(() => portFight(run, profile, ['simple', 'simple'])).toThrow();
  });

  it('plays six complete one-round battles with real CPU inputs against idle opponents', () => {
    let run = portStart('akainu');
    const scores = new PortRecords(null);
    for (let i = 0; i < 6; i++) {
      const entry = portFight(run, profile, ['classic', 'classic']);
      const sim = new FightSim({ p1: characters[entry.p1]!, p2: characters[entry.p2]!,
        roundsToWin: 1, roundTime: 99, introFrames: 80, seed: i + 1 });
      const cpu = new Cpu(0, characterAi[entry.p1]!, 'normal', 21 + i);
      let frames = 0;
      for (let t = 0; t < 6500 && sim.state.phase !== 'match_end'; t++) {
        if (sim.state.phase === 'fight') frames++;
        sim.step({ p1: cpu.input(sim), p2: 0 });
      }
      expect(sim.state.wins).toEqual([1, 0]);
      expect(sim.state.phase).toBe('match_end');
      expect(frames).toBeGreaterThan(0);
      expect(frames).toBeLessThanOrEqual(99 * 60);
      run = settlePort(run, 0, frames, scores).run;
    }
    expect(scores.get('akainu').bestFrames).toBe(run.frames);
  });

  it('keeps a loss separate from a retry, and never advances the defeated player', () => {
    const records = new PortRecords(null);
    const first = settlePort(portStart('sanji'), 0, 600, records);
    const loss = settlePort(first.run, 1, 400, records);
    expect(loss.state).toBe('failed');
    expect(loss.run.wins).toBe(1);
    expect(loss.lastFoe).toBe(first.run.foes[1]);
    const practice = settleSpar(loss.run, 0, 400, records);
    expect(practice.sparWon).toBe(true);
    expect(practice.run).toEqual(loss.run);
    expect(practice.lastFoe).toBe(loss.lastFoe);
    expect(practice.streakRecord).toBe(false);
    expect(portSelection(loss.run.hero, profile)).toMatchObject({ p1: 'sanji', portSelect: true });
    expect(portStart(loss.run.hero)).toMatchObject({ wins: 0, frames: 0 });
    expect(records.get('sanji')).toEqual({ wins: 1, bestFrames: null });
  });
});
