import { describe, expect, it } from 'vitest';
import { portInsight } from '../../src/render/ui/portInsight';
import type { Line } from '../../src/render/ui/portInsight';

const L = (hits = 0, counters = 0, blocks = 0, longest = 0, bestDamage = 0): Line => ({ hits, counters, blocks, longest, bestDamage });
const han = (s: string): number => (s.match(/[\u4e00-\u9fff]/g) ?? []).length;
const fits = (s: string): boolean => s.length <= 26 && han(s) >= 16 && han(s) <= 23 && !/[!！\d]/.test(s);

const cases: Array<[string, Line, Line, boolean, RegExp]> = [
  ['败：零命中且出手被防住', L(0), L(8, 1, 3, 4, 30), false, /打不进去/],
  ['败：零命中', L(0), L(8, 1, 0, 4, 30), false, /一下没打中/],
  ['败：一次没防住', L(4, 0, 0, 2, 10), L(9, 1, 2, 3, 20), false, /先学会稳稳防住/],
  ['败：被长连段击中', L(5, 1, 2, 3, 18), L(9, 1, 2, 7, 40), false, /吃了一套长连段/],
  ['败：多次被破招', L(6, 0, 2, 3, 18), L(8, 3, 1, 3, 20), false, /多次被打断/],
  ['败：防得稳但还手少', L(2, 0, 6, 2, 10), L(5, 0, 1, 3, 25), false, /防守已经很稳/],
  ['败：激战', L(8, 1, 2, 3, 25), L(9, 1, 2, 3, 25), false, /有来有回/],
  ['败：无明显弱项', L(5, 1, 2, 3, 20), L(8, 1, 2, 3, 20), false, /每次多连一下/],
  ['胜：完胜', L(9, 2, 1, 5, 40), L(0), true, /一下没挨/],
  ['胜：吃过长连段', L(9, 1, 2, 4, 30), L(6, 0, 1, 6, 35), true, /赢了也吃过长连段/],
  ['胜：险胜', L(6, 1, 2, 4, 30), L(7, 1, 1, 3, 15), true, /赢得惊险/],
  ['胜：靠防守', L(6, 1, 5, 3, 20), L(4, 0, 1, 2, 10), true, /防守很稳/],
  ['胜：优势获胜', L(10, 1, 2, 4, 30), L(4, 0, 1, 2, 10), true, /优势很大/],
  ['胜：无明显弱项', L(7, 1, 2, 3, 20), L(5, 1, 2, 3, 18), true, /照这个节奏打下去/],
];

describe('portInsight', () => {
  for (const [name, self, foe, won, expected] of cases) it(name, () => {
    const tip = portInsight(self, foe, won);
    expect(tip).toMatch(expected);
    expect(fits(tip)).toBe(true);
  });
  it('阈值边界：四连不算长连段，两次被破招不算多次', () => {
    expect(portInsight(L(5, 1, 2, 3, 18), L(9, 1, 2, 4, 40), false)).not.toMatch(/长连段/);
    expect(portInsight(L(6, 0, 2, 3, 18), L(8, 2, 1, 3, 20), false)).not.toMatch(/被打断/);
  });
  it('脏数据按零处理，冻结的入参不被改写', () => {
    const bad = Object.freeze(L(NaN, -3, Infinity, NaN, -1));
    expect(portInsight(bad, bad, false)).toMatch(/一下没打中/);
    expect(portInsight(bad, bad, true)).toMatch(/没打中过/);
  });
  it('全量扫描：每句都合规且可达，胜败文案不混用', () => {
    const v = [0, 2, 6], lines: Line[] = [], lost: string[] = [], won: string[] = [];
    for (const a of v) for (const b of v) for (const c of v) for (const d of v) for (const e of v) lines.push(L(a, b, c, d, e));
    const add = (xs: string[], x: string): void => { if (xs.indexOf(x) < 0) xs.push(x); };
    for (const s of lines) for (const f of lines) { add(lost, portInsight(s, f, false)); add(won, portInsight(s, f, true)); }
    expect(lost.concat(won).filter((t) => !fits(t))).toEqual([]);
    expect(lost.filter((t) => won.indexOf(t) >= 0)).toEqual([]);
    expect([lost.length, won.length]).toEqual([12, 11]);
  });
});
