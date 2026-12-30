import { afterEach, describe, expect, it, vi } from 'vitest';
import { Btn, FightSim, px, type HitEvent, type InputFrame, type MoveType, type WorldState } from '../../src/core';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import {
  IMPACT_COLORS, IMPACT_TIERS, ImpactFeel, KO_PUNCH_CAP, KO_SHAKE_CAP, PRIM_BUDGET, PUNCH_CAP, PrimList, SHAKE_CAP,
  classifyImpact, fighterAccent, finishingContact, hash01, impactInput, knockoutSlowMotion, punchScale, shakeVector, type ImpactInput, type ImpactKind,
} from '../../src/render/fx/impactFeel';

const duel = (gap = 46) => {
  const sim = new FightSim({ p1: luffyDef, p2: akainuDef, seed: 1, introFrames: 0, roundTime: -1 });
  sim.training = { infiniteHp: false, infiniteMeter: true };
  sim.state.fighters[0].x = px(-gap / 2);
  sim.state.fighters[1].x = px(gap / 2);
  return sim;
};
/** Steps the real simulation and returns every contact with the world it happened in. */
function contacts(sim: FightSim, input: (tick: number) => InputFrame, ticks = 150): { hit: HitEvent; kind: ImpactKind; input: ImpactInput }[] {
  const out = [];
  for (let tick = 0; tick < ticks; tick++) {
    sim.step(input(tick));
    for (const hit of sim.hits) {
      const read = impactInput(hit, sim.state);
      out.push({ hit: { ...hit }, kind: classifyImpact(read).kind, input: read });
    }
  }
  return out;
}
const strike = (over: Partial<ImpactInput> = {}): ImpactInput => ({
  kind: 'hit', damage: 80, moveType: 'normal', hitstop: 11, counter: false, comboHits: 1, projectile: false,
  finisher: true, launch: false, thrown: false, dirX: 1, dirY: 0, ...over,
});
const event = (over: Partial<HitEvent> = {}): HitEvent => ({
  frame: 0, kind: 'hit', attacker: 0, defender: 1, moveId: 'st_c', damage: 80, counter: false,
  comboHits: 1, comboDamage: 80, projectile: false, x: px(10), y: px(-60), ...over,
});
const luma = (color: number) => (0.299 * ((color >> 16) & 0xff) + 0.587 * ((color >> 8) & 0xff) + 0.114 * (color & 0xff)) / 255;
const screen = (v: number) => v / 256 * 2;
const painted = (feel: ImpactFeel, reduced = false) => {
  const list = new PrimList();
  feel.emit(list, screen, screen, 1, reduced);
  return list.items.slice(0, list.count).map(prim => ({ ...prim }));
};

afterEach(() => vi.restoreAllMocks());

describe('impact tiers read from real contacts', () => {
  it('ranks a jab, a heavy normal, a blowback and a super finisher by what the move really is', () => {
    expect(contacts(duel(), t => ({ p1: t === 0 ? Btn.A : 0, p2: 0 }), 30)[0]).toMatchObject({ kind: 'light', input: { finisher: true, launch: false } });
    expect(contacts(duel(), t => ({ p1: t === 0 ? Btn.C : 0, p2: 0 }), 40)[0]).toMatchObject({ kind: 'medium', input: { moveType: 'normal', dirX: 1 } });
    expect(contacts(duel(), t => ({ p1: t === 0 ? Btn.C | Btn.D : 0, p2: 0 }), 60)[0]).toMatchObject({ kind: 'heavy', input: { moveType: 'blowback', launch: true } });
    const motion = [Btn.Down, Btn.Down | Btn.Left, Btn.Left, Btn.Down, Btn.Down | Btn.Left, Btn.Left | Btn.A];
    const giant = contacts(duel(120), t => ({ p1: motion[t] ?? 0, p2: 0 }), 90);
    expect(giant[0]).toMatchObject({ kind: 'super', hit: { moveId: 'sp_gigant_pistol' }, input: { moveType: 'super', finisher: true, damage: 300 } });
  });

  it('keeps the early hits of a multi-hit super below its closing hit, and late combo hits at their real weight', () => {
    const motion = [Btn.Down, Btn.Down | Btn.Right, Btn.Right, Btn.Down, Btn.Down | Btn.Right, Btn.Right | Btn.A];
    const storm = contacts(duel(60), t => ({ p1: motion[t] ?? 0, p2: 0 }), 140).filter(item => item.hit.moveId === 'sp_storm');
    expect(storm.length).toBeGreaterThanOrEqual(4);
    expect(storm.slice(0, -1).every(item => item.kind === 'medium' && !item.input.finisher)).toBe(true);
    expect(storm.at(-1)).toMatchObject({ kind: 'super', input: { finisher: true } });
    // Combo scaling shrinks the event damage, never the weight of the move itself.
    expect(storm.at(-1)!.hit.damage).toBeLessThan(40);
    expect(storm.at(-1)!.input.damage).toBe(40);
  });

  it('gives guard, armor, grab, tech and the throw release their own kinds', () => {
    expect(contacts(duel(), t => ({ p1: t === 0 ? Btn.C : 0, p2: Btn.Right }), 40)[0]).toMatchObject({ kind: 'block', hit: { kind: 'block' } });
    const armored = duel();
    for (const p2 of [Btn.Down, Btn.Down | Btn.Left, Btn.Left | Btn.A]) armored.step({ p1: 0, p2 });
    expect(armored.state.fighters[1].moveId).toBe('sp_daifunka');
    expect(contacts(armored, t => ({ p1: t === 0 ? Btn.A : 0, p2: 0 }), 12)[0]).toMatchObject({ kind: 'armor', hit: { kind: 'armor', defender: 1 } });
    const thrown = contacts(duel(40), t => ({ p1: t === 0 ? Btn.Right | Btn.C : 0, p2: 0 }), 60);
    expect(thrown.map(item => item.kind)).toEqual(['grab', 'heavy']);
    expect(thrown[1]!.input).toMatchObject({ thrown: true, dirY: 1, launch: true });
    const teched = contacts(duel(40), t => ({ p1: t === 0 ? Btn.Right | Btn.C : 0, p2: t === 3 ? Btn.C : 0 }), 20);
    expect(teched.map(item => item.kind)).toEqual(['grab', 'tech']);
    expect(classifyImpact(strike({ kind: 'clash', projectile: true })).kind).toBe('clash');
    expect(classifyImpact(strike({ kind: 'reflect', projectile: true })).kind).toBe('reflect');
  });

  it('makes a counter hit heavier and pink, a projectile lighter, and a long string calmer without touching closers', () => {
    const plain = classifyImpact(strike()), counter = classifyImpact(strike({ counter: true }));
    expect(counter.shake).toBeGreaterThan(plain.shake);
    expect(counter.size).toBeGreaterThan(plain.size);
    expect(counter.tint).not.toBe(plain.tint);
    const shot = classifyImpact(strike({ projectile: true, damage: 120 }));
    expect(shot.shake).toBeLessThan(classifyImpact(strike({ damage: 120 })).shake);
    expect(shot.punch).toBe(0);
    expect(classifyImpact(strike({ comboHits: 6 })).shake).toBeLessThan(plain.shake);
    expect(classifyImpact(strike({ comboHits: 6, launch: true })).shake).toBe(classifyImpact(strike({ launch: true })).shake);
    expect(classifyImpact(strike({ damage: 30, hitstop: 7 })).shake).toBe(0);
  });
});

describe('hard limits', () => {
  it('no tier, modifier or combination exceeds the shake, tremble and push-in caps', () => {
    const types: (MoveType | null)[] = ['normal', 'command_normal', 'blowback', 'special', 'super', 'ultimate', 'throw', null];
    for (const kind of ['hit', 'block', 'armor', 'throw', 'tech', 'reflect', 'clash'] as const) for (const moveType of types)
      for (const damage of [0, 30, 60, 95, 150, 480]) for (const counter of [false, true]) for (const projectile of [false, true])
        for (const launch of [false, true]) for (const comboHits of [1, 4, 12]) {
          const p = classifyImpact(strike({ kind, moveType, damage, counter, projectile, launch, comboHits, hitstop: damage > 100 ? 18 : 7 }));
          expect(p.shake + p.jitter).toBeLessThanOrEqual(SHAKE_CAP + 1e-9);
          expect(p.punch).toBeLessThanOrEqual(PUNCH_CAP);
          expect(p.veil).toBeLessThanOrEqual(0.3);
          expect(Math.hypot(p.dirX, p.dirY)).toBeLessThanOrEqual(1.001);
          expect(luma(p.veilColor)).toBeLessThan(0.12);
        }
    expect(IMPACT_TIERS.ko.shake).toBeLessThanOrEqual(KO_SHAKE_CAP);
    expect(IMPACT_TIERS.ko.punch).toBeLessThanOrEqual(KO_PUNCH_CAP);
  });

  it('holds every limit through a long deterministic storm of overlapping events, including a KO', () => {
    const sim = duel(), feel = new ImpactFeel(), list = new PrimList();
    const kinds = ['hit', 'hit', 'hit', 'block', 'armor', 'throw', 'tech', 'reflect', 'clash'] as const;
    const moves = ['st_a', 'st_c', 'cd', 'sp_bazooka', 'sp_gigant_pistol', 'ult_red_hawk', 'throw_fwd'];
    let finished = false, peak = 0;
    for (let tick = 0; tick < 900; tick++) {
      feel.tick();
      const world = { ...sim.state, frame: tick } as WorldState;
      for (const side of [0, 1] as const) world.fighters[side].hitstop = Math.floor(hash01(tick, side) * 19);
      if (hash01(tick, 7) < 0.45) {
        const attacker = hash01(tick, 8) < 0.5 ? 0 : 1;
        feel.onHit(event({ kind: kinds[Math.floor(hash01(tick, 9) * kinds.length)]!, attacker, defender: attacker === 0 ? 1 : 0,
          moveId: moves[Math.floor(hash01(tick, 10) * moves.length)]!, counter: hash01(tick, 11) < 0.3,
          projectile: hash01(tick, 12) < 0.2, comboHits: 1 + Math.floor(hash01(tick, 13) * 14), x: px(hash01(tick, 14) * 300 - 150) }), world, false);
      }
      if (hash01(tick, 15) < 0.08) feel.thud(3, 0, 1, tick, false);
      if (hash01(tick, 16) < 0.1) feel.dust('slam', px(20), 0, 1, 20, tick);
      if (tick === 500) { feel.ko(px(40), px(-60), 1, 0xff8f7d, tick, false); finished = true; }
      const cap = finished ? KO_SHAKE_CAP : SHAKE_CAP, offset = feel.shakeOffset(), length = Math.hypot(offset.x, offset.y);
      peak = Math.max(peak, length);
      expect(length).toBeLessThanOrEqual(cap + 1e-9);
      for (const side of [0, 1] as const) expect(length + Math.abs(feel.jitter(side, world.fighters[side].hitstop, tick))).toBeLessThanOrEqual(cap + 1e-9);
      expect(feel.punch).toBeLessThanOrEqual(1 + (finished ? KO_PUNCH_CAP : PUNCH_CAP) + 1e-9);
      expect(feel.punch).toBeGreaterThanOrEqual(1);
      expect(feel.veilAlpha).toBeLessThanOrEqual(0.5);
      list.clear();
      feel.emit(list, screen, screen, 1, false);
      expect(list.count).toBeLessThanOrEqual(PRIM_BUDGET);
    }
    expect(peak).toBeGreaterThan(SHAKE_CAP);
  });

  it('a full set of the largest shapes is cut at the budget, newest first', () => {
    const feel = new ImpactFeel(), sim = duel();
    for (let i = 0; i < 12; i++) feel.ko(px(i * 10), px(-60), 1, 0xff8f7d, i, false);
    const list = new PrimList();
    feel.emit(list, screen, screen, 1, false);
    expect(list.count).toBe(PRIM_BUDGET);
    // The newest KO sits at the front of the list.
    expect(list.items[0]).toMatchObject({ kind: 'disc', x: screen(px(110)) });
    expect(JSON.stringify(sim.state)).toBe(JSON.stringify(duel().state));
  });
});

describe('the simulation clock is the only clock', () => {
  it('never advances without tick, so pause, frame stepping and hitstop hold the picture', () => {
    const sim = duel(), feel = new ImpactFeel();
    sim.state.fighters[1].hitstop = 14;
    const random = vi.spyOn(Math, 'random'), now = vi.spyOn(Date, 'now'), clock = vi.spyOn(performance, 'now');
    feel.onHit(event({ moveId: 'cd', damage: 90 }), sim.state, false);
    const snapshot = () => ({ offset: { ...feel.shakeOffset() }, punch: feel.punch, veil: feel.veilAlpha,
      jitter: feel.jitter(1, 14, sim.state.frame), prims: painted(feel) });
    const first = snapshot();
    for (let render = 0; render < 50; render++) expect(snapshot()).toEqual(first);
    feel.tick();
    const second = snapshot();
    expect(second.prims).not.toEqual(first.prims);
    expect(first.veil).toBeCloseTo(0.05);
    expect(second.veil).toBeCloseTo(IMPACT_TIERS.heavy.veil);
    feel.tick();
    expect(feel.veilAlpha).toBeLessThan(second.veil);
    expect(random).not.toHaveBeenCalled(); expect(now).not.toHaveBeenCalled(); expect(clock).not.toHaveBeenCalled();
  });

  it('replays identically from the same events and reads the world without writing it', () => {
    const run = () => {
      const sim = duel(), feel = new ImpactFeel(), frames: unknown[] = [];
      const before = JSON.stringify(sim.state);
      for (let tick = 0; tick < 40; tick++) {
        feel.tick();
        if (tick % 9 === 0) feel.onHit(event({ moveId: tick % 2 ? 'cd' : 'st_a', counter: tick === 18, x: px(tick) }), sim.state, false);
        frames.push([{ ...feel.shakeOffset() }, feel.punch, feel.veilAlpha, feel.veilColor, painted(feel)]);
      }
      expect(JSON.stringify(sim.state)).toBe(before);
      return frames;
    };
    expect(run()).toEqual(run());
  });

  it('shakes along the blow first, then alternates and decays to exactly zero', () => {
    for (const dir of [1, -1] as const) {
      const out = { x: 0, y: 0 };
      shakeVector(3, 0, 3, dir, 0, 5, out);
      expect(Math.sign(out.x)).toBe(dir);
      expect(Math.abs(out.x)).toBeGreaterThan(2.5);
      shakeVector(3, 1, 3, dir, 0, 5, out);
      expect(Math.sign(out.x)).toBe(-dir);
    }
    const out = { x: 0, y: 0 }, lengths = [];
    for (let age = 0; age < 40; age++) { shakeVector(3, age, 3, 0.34, -0.94, 9, out); lengths.push(Math.hypot(out.x, out.y)); }
    for (let i = 1; i < lengths.length; i++) expect(lengths[i]!).toBeLessThanOrEqual(lengths[i - 1]!);
    expect(lengths[0]).toBeLessThanOrEqual(3);
    expect(lengths.at(-1)).toBe(0);
    // An uppercut lifts the screen rather than pushing it sideways.
    shakeVector(3, 0, 3, 0.34, -0.94, 9, out);
    expect(out.y).toBeLessThan(0); expect(Math.abs(out.y)).toBeGreaterThan(Math.abs(out.x));
    expect(punchScale(0.03, 0, 16)).toBeGreaterThan(1);
    expect(punchScale(0.03, 2, 16)).toBeCloseTo(1.03);
    expect(punchScale(0.03, 16, 16)).toBe(1);
  });

  it('a weaker contact never cuts a stronger motion short, and reset clears everything', () => {
    const sim = duel(), feel = new ImpactFeel();
    feel.onHit(event({ moveId: 'sp_gigant_pistol', damage: 300 }), sim.state, false);
    feel.tick();
    const strong = { level: feel.shakeLevel, punch: feel.punch, veil: feel.veilAlpha };
    feel.onHit(event({ moveId: 'st_a', damage: 34 }), sim.state, false);
    expect({ level: feel.shakeLevel, punch: feel.punch, veil: feel.veilAlpha }).toEqual(strong);
    feel.reset();
    expect(feel.shakeLevel).toBe(0); expect(feel.punch).toBe(1); expect(feel.veilAlpha).toBe(0);
    expect(feel.jitter(1, 10, 3)).toBe(0); expect(feel.hurtTint(1, 10)).toBeNull();
    expect(painted(feel)).toEqual([]);
  });

  it('trembles only the fighter that was struck, only during its hitstop, fading with it', () => {
    const sim = duel(), feel = new ImpactFeel();
    sim.state.fighters[1].hitstop = 12; sim.state.fighters[0].hitstop = 12;
    feel.onHit(event({ moveId: 'st_a', damage: 34 }), sim.state, false);
    expect(feel.jitter(0, 12, 4)).toBe(0);
    expect(Math.abs(feel.jitter(1, 12, 4))).toBeCloseTo(IMPACT_TIERS.light.jitter);
    expect(feel.jitter(1, 12, 4)).toBe(-feel.jitter(1, 12, 5));
    expect(Math.abs(feel.jitter(1, 3, 4))).toBeLessThan(Math.abs(feel.jitter(1, 12, 4)));
    expect(feel.jitter(1, 0, 4)).toBe(0);
    expect(feel.hurtTint(1, 12)).not.toBeNull(); expect(feel.hurtTint(1, 8)).toBeNull();
    // The former victim strikes back: it must not tremble through its own hitstop.
    feel.onHit(event({ attacker: 1, defender: 0, moveId: 'st_a', damage: 38 }), sim.state, false);
    expect(feel.jitter(1, 12, 4)).toBe(0);
    expect(feel.jitter(0, 12, 4)).not.toBe(0);
  });
});

describe('reduced motion and the finishing blow', () => {
  it('transfers weight over a planted heel on each strike and never advances on render alone', () => {
    for (const facing of [-1, 1] as const) for (const height of [26, 80]) {
      const sim = duel(), feel = new ImpactFeel();
      const [striker, target] = sim.state.fighters;
      striker.facing = facing;
      target.state = 'hit_stand';
      const hit = event({ y: px(-height) });
      const worldBefore = JSON.stringify(sim.state);
      feel.onHit(hit, sim.state, false);
      const first = feel.recoil(1);
      expect(first).not.toBe(0);
      expect(feel.recoil(0)).toBe(0);
      expect(Math.sign(first)).toBe(height < 40 ? -facing : facing);
      for (let i = 0; i < 10; i++) expect(feel.recoil(1)).toBe(first);
      let previous = 0;
      for (let age = 0; age < 14; age++) {
        const angle = Math.abs(feel.recoil(1));
        expect(angle).toBeLessThanOrEqual(0.068);
        if (age <= 4) expect(angle).toBeGreaterThan(previous);
        else expect(angle).toBeLessThan(previous);
        previous = angle;
        feel.tick();
      }
      expect(feel.recoil(1)).toBe(0);
      feel.onHit({ ...hit, comboHits: 3 }, sim.state, false);
      expect(Math.abs(feel.recoil(1))).toBeGreaterThan(Math.abs(first));
      expect(JSON.stringify(sim.state)).toBe(worldBefore);
      feel.reset();
      expect(feel.recoil(1)).toBe(0);
      feel.onHit(hit, sim.state, true);
      expect(feel.recoil(1)).toBe(0);
      target.state = 'hit_air';
      feel.onHit(hit, sim.state, false);
      expect(feel.recoil(1)).toBe(0);
    }
  });

  it('uses one bounded backdrop envelope for simultaneous and staggered supers, counters and KOs', () => {
    const sim = duel();
    for (const reduced of [true, false]) for (let gap = 0; gap < 30; gap++) {
      const feel = new ImpactFeel();
      let last = 0, peak = 0;
      for (let tick = 0; tick <= 100; tick++) {
        feel.tick();
        if (tick === 0 || tick === gap) {
          feel.superStart(reduced);
          const first = feel.veilAlpha;
          feel.superStart(reduced);
          expect(feel.veilAlpha).toBe(first);
        }
        if (tick === gap) feel.onHit(event({ moveId: 'sp_gigant_pistol', damage: 300, counter: true }), sim.state, reduced);
        if (tick === gap * 2) feel.ko(px(40), px(-20), -1, 0xff8f7d, tick, reduced);
        const alpha = feel.veilAlpha;
        expect(alpha).toBeGreaterThanOrEqual(0);
        expect(Math.abs(alpha - last)).toBeLessThanOrEqual(0.05 + 1e-10);
        if (reduced) expect(alpha).toBe(0);
        peak = Math.max(peak, alpha);
        last = alpha;
      }
      expect(peak).toBeCloseTo(reduced ? 0 : IMPACT_TIERS.ko.veil);
      expect(last).toBe(0);
    }
  });

  it('uses the actual final hit on either side, without a false impact for timeouts, burn or draws', () => {
    for (const attacker of [0, 1] as const) {
      const defender = attacker === 0 ? 1 : 0;
      const state = { phase: 'round_end' as const, roundWinner: attacker, timer: 75, phaseFrame: 0 };
      const low = event({ attacker, defender, x: px(8), y: px(-11) });
      expect(finishingContact(state, low)).toBe(true);
      expect(finishingContact(state, { ...low, projectile: true })).toBe(true);
      expect(finishingContact(state, { ...low, kind: 'burn' })).toBe(false);
      expect(finishingContact(state, { ...low, damage: 0 })).toBe(false);
      expect(finishingContact({ ...state, phase: 'fight' }, low)).toBe(false);
      expect(finishingContact({ ...state, roundWinner: null }, low)).toBe(false);
      expect(finishingContact({ ...state, roundWinner: defender }, low)).toBe(false);
      expect(finishingContact({ ...state, timer: 0 }, low)).toBe(false);
      for (let phaseFrame = 0; phaseFrame < 150; phaseFrame++) {
        expect(knockoutSlowMotion({ ...state, phaseFrame })).toBe(phaseFrame < 40);
        expect(knockoutSlowMotion({ ...state, phaseFrame, timer: 0 })).toBe(false);
      }
    }
  });

  it('keeps the face clear with directional fragments rather than opaque concentric hit targets', () => {
    const sim = duel();
    for (const facing of [1, -1] as const) {
      sim.state.fighters[0].facing = facing;
      const initial = event({ x: 0, y: 0, moveId: 'st_c', damage: 95, counter: true });
      const feel = new ImpactFeel();
      feel.onHit(initial, sim.state, false);
      const first = painted(feel);
      expect(first.some(p => p.color === IMPACT_COLORS.counter)).toBe(true);
      const tips = first.filter(p => p.kind === 'tri');
      expect(tips.reduce((sum, p) => sum + p.x * facing, 0)).toBeGreaterThan(0);
      for (let i = 0; i < 14; i++) {
        expect(painted(feel).some(p => p.kind === 'ring' || (p.kind === 'disc' && p.r > 16))).toBe(false);
        feel.tick();
      }
    }
  });

  it('reduced motion removes shake, push-in, veil, tremble and dust but keeps a simpler mark', () => {
    const sim = duel(), full = new ImpactFeel(), calm = new ImpactFeel();
    sim.state.fighters[1].hitstop = 18;
    for (const [feel, reduced] of [[full, false], [calm, true]] as const) {
      feel.onHit(event({ moveId: 'sp_gigant_pistol', damage: 300, counter: true }), sim.state, reduced);
      feel.thud(3, 0, 1, 0, reduced);
    }
    expect(calm.shakeLevel).toBe(0); expect(calm.shakeOffset()).toEqual({ x: 0, y: 0 });
    expect(calm.punch).toBe(1); expect(calm.veilAlpha).toBe(0);
    expect(calm.jitter(1, 18, 2)).toBe(0); expect(calm.hurtTint(1, 18)).toBeNull();
    const simple = painted(calm, true), rich = painted(full);
    expect(simple.length).toBeGreaterThan(0);
    expect(simple.length).toBeLessThan(rich.length / 3);
    calm.dust('slam', 0, 0, 1, 20, 1);
    expect(painted(calm, true)).toEqual(simple);
    calm.ko(px(40), px(-60), 1, 0xff8f7d, 3, true);
    expect(calm.shakeLevel).toBe(0); expect(calm.punch).toBe(1); expect(calm.veilAlpha).toBe(0);
  });

  it('ends a round with a dark veil and converging lines, never a bright full-screen fill', () => {
    const feel = new ImpactFeel();
    feel.ko(px(40), px(-60), -1, fighterAccent(luffyDef), 100, false);
    expect(feel.veilAlpha).toBeLessThanOrEqual(0.5);
    expect(luma(feel.veilColor)).toBeLessThan(0.1);
    expect(Math.sign(feel.shakeOffset().x)).toBe(-1);
    expect(feel.punch).toBeGreaterThan(1);
    const prims = painted(feel), lines = prims.filter(prim => prim.kind === 'tri' && Math.hypot(prim.x2 - prim.x, prim.y2 - prim.y) > 600);
    expect(lines.length).toBe(16);
    // The only filled discs are the dark halo and a small core: nothing covers the screen.
    for (const disc of prims.filter(prim => prim.kind === 'disc')) expect(disc.r).toBeLessThan(140);
    // The lean peaks two logic frames in, above the ordinary cap and inside the KO cap.
    feel.tick(); feel.tick();
    expect(feel.punch).toBeGreaterThan(1 + PUNCH_CAP);
    expect(feel.punch).toBeLessThanOrEqual(1 + KO_PUNCH_CAP);
    // It outlasts most of the 40-frame slow motion and then fades out by itself.
    for (let tick = 0; tick < 27; tick++) feel.tick();
    expect(painted(feel).length).toBeGreaterThan(0);
    for (let tick = 0; tick < 12; tick++) feel.tick();
    expect(painted(feel)).toEqual([]); expect(feel.veilAlpha).toBe(0);
  });
});

describe('visual vocabulary', () => {
  it('guard, armor, clash, reflect, tech and counter colours stay clear of the health and meter palette', () => {
    // Both HUD themes: health, lagging health, meter, and the P1/P2 marker lines.
    const hud = [0x75e7b7, 0xffca57, 0xff5e62, 0xbf4860, 0xffcd55, 0x67d6e7, 0xffd60a, 0xf4a261, 0xe63946, 0xf77f00, 0x9b2226, 0xff5464, 0x49cce8];
    const distance = (a: number, b: number) => Math.hypot(((a >> 16) & 0xff) - ((b >> 16) & 0xff), ((a >> 8) & 0xff) - ((b >> 8) & 0xff), (a & 0xff) - (b & 0xff));
    const { counter, guard, armor, reflect, clash } = IMPACT_COLORS;
    for (const color of [counter, guard, armor, reflect, clash]) for (const bar of hud) expect(distance(color, bar)).toBeGreaterThan(70);
    expect(luma(IMPACT_COLORS.ink)).toBeLessThan(0.08);
    expect(luma(IMPACT_COLORS.core)).toBeGreaterThan(0.9);
  });

  it('draws each event with a different set of shapes, each with a dark underlay for bright stages', () => {
    const sim = duel(), signature = (kind: HitEvent['kind'], counter = false) => {
      const feel = new ImpactFeel();
      feel.onHit(event({ kind, counter, moveId: 'st_c', projectile: kind === 'clash' || kind === 'reflect' }), sim.state, false);
      feel.tick();
      const prims = painted(feel);
      expect(prims.some(prim => prim.color === IMPACT_COLORS.ink)).toBe(true);
      return prims.map(prim => prim.kind).join(',');
    };
    const all = [signature('hit'), signature('hit', true), signature('block'), signature('armor'), signature('throw'), signature('tech'), signature('reflect'), signature('clash')];
    expect(new Set(all).size).toBe(all.length);
    // A guard never radiates and an armor plate never arcs.
    expect(signature('block')).not.toContain('tri');
    expect(signature('armor')).not.toContain('arc');
  });

  it('grows with the tier and stays far larger than a 3.6px forge ember even for a jab', () => {
    const reach = (kind: ImpactKind) => IMPACT_TIERS[kind].size;
    expect(reach('light')).toBeGreaterThanOrEqual(3.6 * 4);
    expect(reach('medium')).toBeGreaterThan(reach('light'));
    expect(reach('heavy')).toBeGreaterThan(reach('medium'));
    expect(reach('super')).toBeGreaterThan(reach('heavy'));
    expect(reach('ko')).toBeGreaterThan(reach('super'));
    const sim = duel(), feel = new ImpactFeel();
    feel.onHit(event({ moveId: 'st_a', damage: 34 }), sim.state, false);
    const prims = painted(feel);
    expect(prims.some(prim => prim.color === IMPACT_COLORS.core && prim.alpha >= 0.9)).toBe(true);
    expect(prims.some(prim => prim.color === fighterAccent(luffyDef))).toBe(true);
    expect(new Set([luffyDef, akainuDef].map(fighterAccent)).size).toBe(2);
  });
});
