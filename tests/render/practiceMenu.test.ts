import { describe, expect, it, vi } from 'vitest';
import { characters } from '../../src/characters';
import { Btn, FightSim } from '../../src/core';
import { PAD_HINTS } from '../../src/input/gamepad';
import { ComboPractice, comboFor, trainingChoices } from '../../src/render/ui/comboPractice';
import { roleChoiceCommand } from '../../src/render/ui/rolePlaystyles';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { directoryLabel, openerHint, practiceLines } from '../../src/render/ui/practiceMenu';

describe('the lesson menu and real inputs agree', () => {
  it('identifies the actual move beside each single-move objective', () => {
    for (const def of Object.values(characters)) {
      for (const practice of trainingChoices(def.id)) {
        const label = directoryLabel(def, practice);
        expect(label).toContain(practice.title);
        if (practice !== comboFor(def.id)) {
          const move = def.moves.find(m => m.id === practice.moveId)!;
          expect(label).toContain(move.name);
        }
        expect(practiceLines(practice.goal).replaceAll('\n', '')).toBe(practice.goal);
      }
    }
    expect(practiceLines(comboFor('luffy')!.goal).split('\n').every(s => s.length >= 5)).toBe(true);
  });

  it('distinguishes menu confirmation from attacking, including a second press of X', () => {
    for (const def of Object.values(characters)) {
      const intro = comboFor(def.id)!;
      const first = roleChoiceCommand(def, intro.moveId, PAD_HINTS, 'simple', 1);
      expect(openerHint(true, first).includes('松开再按 X')).toBe(first === 'X');
      expect(openerHint(false, first)).toContain('Enter');
    }
  });

  it('leaves the original light to heavy timing intact at the new starting distance', () => {
    const drill = comboFor('akainu')!;
    function attempt(distance: number, mirror: boolean, delay: number) {
      const sim = new FightSim({ p1: characters.akainu!, p2: characters.luffy!, introFrames: 0,
        roundTime: -1, seed: 7, controlModes: ['simple', 'classic'] });
      const session = new ComboPractice({ ...drill, distance });
      session.reset(sim, mirror);
      session.start();
      const impacts: number[][] = [];
      for (let frame = 0; frame < 120 && session.status === 'running'; frame++) {
        sim.step({ p1: frame === 0 ? Btn.A : frame === delay ? Btn.C : 0, p2: session.dummyInput(sim) });
        session.observe(sim);
        for (const hit of sim.hits) impacts.push([frame, hit.damage]);
      }
      return { status: session.status, impacts, hits: session.hits, damage: session.damage };
    }
    for (let delay = 1; delay <= 41; delay++) {
      const original = attempt(46, false, delay);
      for (const mirror of [false, true]) expect(attempt(drill.distance, mirror, delay)).toEqual(original);
    }
  });
});
