import { describe, expect, it } from 'vitest';
import { characters } from '../../src/characters';
import { Btn, FightSim, GETUP_FRAMES, LANDING_FRAMES, LOGIC_FPS, MAX_METER, Rng, SKILL_BUTTONS, THROW_TECH_FRAMES,
  type FighterState, type InputFrame } from '../../src/core';
import { FixedStep } from '../../src/render/FixedStep';

const roster = Object.values(characters);
const keys = [0, 0, 0, Btn.Left, Btn.Right, Btn.Down, Btn.Up, Btn.A, Btn.B, Btn.C, Btn.D, Btn.A | Btn.B, Btn.C | Btn.D,
  Btn.Right | Btn.C, Btn.Left | Btn.C, Btn.Down | Btn.B, Btn.Down | Btn.D, ...SKILL_BUTTONS, Btn.Awakening];
const flip = (bits: number) => (bits & ~(Btn.Left | Btn.Right)) | ((bits & Btn.Left) << 1) | ((bits & Btn.Right) >> 1);
const fields = ['hp', 'meter', 'state', 'stateFrame', 'moveId', 'hitstop', 'stun', 'comboDamage', 'comboHits', 'y', 'vy',
  'install', 'form', 'airborne', 'armorBroken', 'burnFrames', 'wallBounce'] as const;
const sample = (rng: Rng) => keys[rng.nextInt(keys.length)]!;
function duel(a: number, b: number) {
  const p1 = roster[a]!, p2 = roster[b]!;
  const sim = new FightSim({ p1, p2, introFrames: 0, roundTime: -1, controlModes: ['simple', 'simple'],
    gear5Enabled: [!!p1.gear5, !!p2.gear5] });
  for (const f of sim.state.fighters) f.meter = MAX_METER;
  return sim;
}

function check(actual: FighterState, other: FighterState, sign: 1 | -1): string | null {
  if (actual.hp < 0 || actual.hp > actual.def.maxHp || actual.meter < 0 || actual.meter > MAX_METER ||
    !Number.isSafeInteger(actual.x) || !Number.isSafeInteger(actual.y)) return 'bounds';
  if (actual.x !== other.x * sign || actual.vx !== other.vx * sign || actual.facing !== other.facing * sign) return 'horizontal';
  return fields.find(field => actual[field] !== other[field]) ?? null;
}

function symmetry(a: number, b: number, seed: number, steps: number) {
  const original = duel(a, b), swapped = duel(b, a), reflected = duel(a, b);
  for (const sim of [swapped, reflected]) for (const f of sim.state.fighters) {
    f.x = -f.x;
    f.facing = f.facing === 1 ? -1 : 1;
  }
  const rng = new Rng(227 + 11 * seed);
  for (let tick = 0; tick < steps; tick++) {
    const p1 = sample(rng), p2 = sample(rng);
    original.step({ p1, p2 });
    swapped.step({ p1: p2, p2: p1 });
    reflected.step({ p1: flip(p1), p2: flip(p2) });
    const world = original.state, alternate = swapped.state, mirror = reflected.state;
    for (const i of [0, 1] as const) {
      const f = world.fighters[i];
      const difference = check(f, alternate.fighters[i ? 0 : 1], 1) ?? check(f, mirror.fighters[i], -1);
      if (difference) throw new Error(`${f.def.id} vs ${world.fighters[i ? 0 : 1].def.id}, seed ${seed}, step ${tick}, ${difference}`);
    }
    if (world.roundOver) return tick + 1;
  }
  return steps;
}

describe('PC combat invariants', () => {
  it('exchanges player slots and mirrors controls on every live matchup, with past failing seeds', () => {
    let frames = 0;
    for (const a of roster.keys()) for (const b of roster.keys()) frames += symmetry(a, b, a * 7 + b, 540);
    for (const [a, b, seed] of [['labubu', 'twinkle', 33], ['labubu', 'aokiji', 41], ['twinkle', 'shanks', 44],
      ['sanji', 'luffy', 31], ['sanji', 'labubu', 17], ['twinkle', 'luffy', 61], ['sanji', 'akainu', 0]] as const) {
      frames += symmetry(roster.indexOf(characters[a]!), roster.indexOf(characters[b]!), seed, 1800);
    }
    expect(frames).toBeGreaterThan(25000);
  });

  it('runs a longer reproducible mirror sweep on demand', async () => {
    const count = Number(process.env.OPF_SYMMETRY_SEEDS ?? '1');
    if (count === 1) { expect(symmetry(0, 0, 0, 1800)).toBeGreaterThan(0); return; }
    if (!Number.isInteger(count) || count < 1 || count > 256) throw new Error('OPF_SYMMETRY_SEEDS must be in [1, 256]');
    let frames = 0;
    for (const a of roster.keys()) for (const b of roster.keys()) {
      for (let seed = 0; seed < count; seed++) frames += symmetry(a, b, seed, 1800);
      // The complete sweep blocks worker IPC for minutes if run as one synchronous task.
      // Yield between matchups only. Within a fight every step still runs synchronously.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    expect(frames).toBeGreaterThan(0);
    console.log({ seeds: count, pairs: roster.length ** 2, frames });
  }, 300_000);

  it('consumes buffered attacks on recovery, excluding earlier expired taps, on either side', () => {
    const states = ['hit_stand', 'hit_crouch', 'block_stand', 'block_crouch', 'getup', 'landing', 'throw_tech'] as const;
    let cases = 0;
    for (const id of roster.keys()) for (const state of states) for (const side of [0, 1] as const) {
      const total = state === 'getup' ? GETUP_FRAMES : state === 'throw_tech' ? THROW_TECH_FRAMES : state === 'landing' ? LANDING_FRAMES : 12;
      for (let offset = -Math.min(5, total - 1); offset <= 1; offset++) {
        for (const command of [Btn.A, Btn.A | Btn.B, Btn.Skill1, Btn.Up]) {
          const sim = duel(id, id);
          const f = sim.state.fighters[side];
          f.state = state; f.stun = total; f.stateFrame = 0;
          for (let tick = 0; tick <= total - 1 + Math.max(0, offset); tick++) {
            const bits = tick === total - 1 + offset ? command : 0;
            sim.step(side ? { p1: 0, p2: bits } : { p1: bits, p2: 0 });
            const current = sim.state.fighters[side].state;
            if (tick < total - 1 && (current === 'attack' || current === 'roll_fwd' || current === 'prejump')) {
              throw new Error(`early input ${state} ${tick}`);
            }
          }
          const valid = offset >= (command === Btn.Up ? 0 : -3);
          const expected = command === Btn.Up ? 'prejump' : command === (Btn.A | Btn.B) ? 'roll_fwd' : 'attack';
          if ((sim.state.fighters[side].state === expected) !== valid) throw new Error(`${f.def.id} ${state} ${offset} ${command} got ${f.state}`);
          cases++;
        }
      }
    }
    expect(cases).toBeGreaterThan(2000);
  });

  it('produces the same states at 30 to 240 Hz for the same timestamped tick input', () => {
    const rng = new Rng(784);
    const tape: InputFrame[] = Array.from({ length: 10 * LOGIC_FPS }, () => ({ p1: sample(rng), p2: sample(rng) }));
    const play = (hz: number) => {
      const sim = duel(0, 1), clock = new FixedStep(), frames: string[] = [];
      for (let index = 0; index < hz * 10; index++) {
        for (let steps = clock.advance(1000 / hz); steps > 0; steps--) {
          sim.step(tape[frames.length]!);
          const w = sim.state;
          frames.push(JSON.stringify([w.frame, w.cameraX, w.phase, w.fighters.map(f => [f.x, f.y, f.hp, f.meter, f.state, f.moveId]), sim.hits]));
        }
      }
      return frames;
    };
    const reference = play(60);
    expect(reference).toHaveLength(600);
    for (const hz of [30, 50, 75, 90, 120, 144, 165, 240]) expect(play(hz)).toEqual(reference);
  });
});
