import { expect, it } from 'vitest';
import { nextStudyView, STUDY_VIEWS } from '../../src/render/studyView';
import { armContact } from '../../src/render/fx/strikeContact';
import { ProgressStorage } from '../../src/render/ui/progressStorage';
import { px, type HitEvent } from '../../src/core';
import { padSkillLabel } from '../../src/input/gamepad';

it('cycles training views in both directions without changing the original order', () => {
  for (const view of STUDY_VIEWS) {
    expect(nextStudyView(nextStudyView(view, 1), -1)).toBe(view);
  }
  expect(nextStudyView('normal', -1)).toBe('arena');
});
it('keeps the real horizontal contact and confines its vertical adjustment to the hitbox on either side', () => {
  const pose = { root: { x: 200, y: 300 }, size: { width: 800, height: 400 },
    sockets: { shoulder: { x: 200, y: 60 }, wrist: { x: 600, y: 20 } } };
  for (const facing of [1, -1] as const) {
    const actor = { x: px(-12), y: 0, facing };
    const hit: HitEvent = { attacker: 0, defender: 1, kind: 'hit', frame: 212, moveId: 'sp_gatling', x: actor.x + px(50 * facing),
      y: px(-77), projectile: false, damage: 28, counter: false, comboHits: 1, comboDamage: 28 };
    const fixed = armContact(hit, actor, pose, 2, [[10, -90, 120, 24]]);
    expect(fixed).toEqual({ ...hit, y: px(-66) });
    expect(hit.y).toBe(px(-77));
    expect(armContact(hit, actor, undefined, 2)).toBe(hit);
    expect(armContact(hit, actor, pose, 0)).toBe(hit);
    expect(armContact(hit, actor, pose, 2, [[0, -90, 4, 24]])).toBe(hit);
  }
});
it('does not replace unreadable saves and clears a storage warning only when all affected keys recover', () => {
  const data = new Map<string, string>([['old', 'record']]);
  let deny = true;
  const storage = new ProgressStorage(() => ({
    getItem(k) { if (deny) throw new Error('denied'); return data.get(k) ?? null; },
    setItem(k,v) { if (deny) throw new Error('quota'); data.set(k,v); },
  }));
  expect(() => storage.getItem('old')).toThrow();
  expect(() => storage.setItem('second', '2')).toThrow();
  deny = false;
  expect(() => storage.setItem('old', 'erase')).toThrow();
  expect(storage.getItem('old')).toBe('record');
  storage.setItem('old', 'merged');
  expect(storage.warning).toBe(true);
  storage.setItem('second', '2');
  expect(storage.warning).toBe(false);
});
it('lists each actual pad chord next to the corresponding skill, including both sticks', () => {
  expect(Array.from({ length: 9 }, (_, i) => padSkillLabel(i))).toEqual(
    ['X', 'A', 'Y', 'B', 'LB', 'RB', '按左摇杆', '按右摇杆', 'LT'].map(name => 'RT + ' + name));
});
