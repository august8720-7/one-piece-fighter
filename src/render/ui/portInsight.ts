export type Line = { hits: number; counters: number; blocks: number; longest: number; bestDamage: number };

type Rule = readonly [(s: Line, f: Line) => boolean, string];

const MANY = 3;
const LONG_COMBO = 5;

const LOST: readonly Rule[] = [
  [(s, f) => s.hits === 0 && f.blocks > 0, '出手打不进去，先试着换个时机再进攻'],
  [(s) => s.hits === 0, '这场一下没打中，先练到能稳稳打中一次'],
  [(s, f) => s.blocks === 0 && f.hits > 0, '这场一次也没防住，先学会稳稳防住一下'],
  [(s, f) => f.longest >= LONG_COMBO && f.longest > s.longest, '吃了一套长连段，先练防住对手第一下'],
  [(s, f) => f.counters >= MANY && f.counters > s.counters, '出招多次被打断，看准对手出完招再出手'],
  [(s, f) => s.blocks >= MANY && s.blocks >= f.hits && s.hits < f.hits, '防守已经很稳了，防住之后要记得还手'],
  [(s, f) => f.blocks >= MANY && f.blocks >= s.hits, '进攻多半被防住，试着变一变出手时机'],
  [(s) => s.hits >= MANY && s.longest < 2, '打中之后没能连上，先练熟一套短连段'],
  [(s, f) => f.hits >= MANY && f.hits >= s.hits * 2, '挨打远多于命中，先守稳再找机会还手'],
  [(s, f) => s.hits >= f.hits && s.bestDamage < f.bestDamage, '命中不比对手少，下功夫把连段打完整'],
  [(s, f) => Math.min(s.hits, f.hits) >= MANY && Math.abs(s.hits - f.hits) <= 2, '这场有来有回，胜负只在几下之间，再来'],
];
const LOST_REST = '这场没有明显短板，试着每次多连一下';

const WON: readonly Rule[] = [
  [(s) => s.hits === 0, '虽然赢了但没打中过，试着主动去进攻'],
  [(_s, f) => f.hits === 0, '一下没挨就拿下，记住这场的出手节奏'],
  [(s, f) => s.blocks === 0 && f.hits >= MANY, '赢在进攻，可一次也没防住，防守要补上'],
  [(_s, f) => f.longest >= LONG_COMBO, '赢了也吃过长连段，对手第一下要防住'],
  [(_s, f) => f.counters >= MANY, '赢了但出招几次被打断，看准了再出手'],
  [(s, f) => f.hits >= MANY && f.hits >= s.hits, '赢得惊险，挨的不比打的少，防守该补了'],
  [(s, f) => f.blocks >= MANY && f.blocks >= s.hits, '赢了，不过进攻多半被防住，出手要多变'],
  [(s) => s.hits >= MANY && s.longest < 2, '这场命中都很零散，试着接成一套连段'],
  [(s, f) => s.blocks >= MANY && s.blocks >= f.hits, '这场防守很稳，试着在防住后多打一套'],
  [(s, f) => s.hits >= f.hits * 2, '这场优势很大，可以试着打更长的连段'],
];
const WON_REST = '攻防都没有明显短板，照这个节奏打下去';

const num = (x: number): number => (x > 0 && x < Infinity ? x : 0);
const clean = (l: Line): Line => ({
  hits: num(l.hits),
  counters: num(l.counters),
  blocks: num(l.blocks),
  longest: num(l.longest),
  bestDamage: num(l.bestDamage),
});

export function portInsight(self: Line, foe: Line, won: boolean): string {
  const s = clean(self);
  const f = clean(foe);
  for (const [test, tip] of won ? WON : LOST) if (test(s, f)) return tip;
  return won ? WON_REST : LOST_REST;
}
