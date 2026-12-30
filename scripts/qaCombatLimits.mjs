/**
 * Run on a local esbuild bundle exporting the shipping core, characters and AI.
 * Bounded searches return their exact samples, never universal proofs.
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';

const { FightSim, Btn, characters, characterAi, Cpu, px, STAGE_LEFT, STAGE_RIGHT, MAX_METER, SKILL_BUTTONS, LOGIC_FPS } =
  await import(pathToFileURL(resolve(process.argv[2])));
const cast = Object.values(characters);
const output = { roster: cast.map(f => f.id), cases: 0, steps: 0, aiGames: 0, failures: [], threats: [], ai: [] };
const options = (p1, p2, mode = 'simple') => ({ p1, p2, introFrames: 0, roundTime: -1, seed: 412,
  gear5Enabled: [!!p1.gear5, !!p2.gear5], controlModes: [mode, mode] });
const idle = { p1: 0, p2: 0 };
const ground = new Set(['idle', 'crouch', 'walk_fwd', 'walk_back', 'dash']);
const counters = Object.fromEntries(['stun', 'invulnerability', 'armor', 'combo', 'attack', 'pressure', 'guard'].map(k => [k, { n: 0 }]));
const commands = [Btn.A, Btn.B, Btn.C, Btn.D, Btn.A | Btn.B, Btn.C | Btn.D, Btn.Down | Btn.B, Btn.Down | Btn.D,
  Btn.Right | Btn.C, ...SKILL_BUTTONS, Btn.Awakening];
const diff = ['easy', 'normal', 'hard'];

function updateRecord(id, n, test) {
  if (n > counters[id].n) counters[id] = { ...test, n };
}
function position(sim, facing, gap, wall) {
  const [a, d] = sim.state.fighters;
  d.x = wall ? (facing > 0 ? STAGE_RIGHT : STAGE_LEFT) - facing * px(d.def.pushboxStand[2]) / 2 : facing * px(gap) / 2;
  a.x = d.x - facing * px(gap);
  a.facing = facing;
  d.facing = -facing;
  a.meter = MAX_METER;
}
function check(sim, info) {
  output.steps++;
  const w = sim.state;
  for (const f of w.fighters) {
    if (f.hp < 0 || f.hp > f.def.maxHp || f.meter < 0 || f.meter > MAX_METER || ![f.x, f.y, f.vx, f.vy].every(Number.isSafeInteger)) {
      throw new Error(JSON.stringify([info, 'invalid fighter', f.def.id, w.frame, f.state]));
    }
  }
}
for (const p1 of cast) for (const p2 of cast) {
  for (const [distance, wall] of [[38, true], [85, false], [190, false]]) {
    for (const facing of [1, -1]) for (const cmd of commands) {
      const sim = new FightSim(options(p1, p2));
      position(sim, facing, distance, wall);
      const test = { a: p1.id, d: p2.id, distance, wall, facing, cmd };
      const pressed = cmd === (Btn.Right | Btn.C) && facing === -1 ? Btn.Left | Btn.C : cmd;
      const [a, d] = sim.state.fighters;
      let stun = 0, invulnerability = 0, armor = 0, quiet = false;
      for (let frame = 0; frame < 900; frame++) {
        sim.step(frame ? idle : { p1: pressed, p2: 0 });
        check(sim, test);
        if (frame === 0) test.move = a.moveId || a.state;
        stun = d.state.startsWith('hit_') || d.state === 'thrown' ? stun + 1 : 0;
        armor = sim.hasArmor(a) ? armor + 1 : 0;
        invulnerability = sim.isStrikeInvulnerable(a) ? invulnerability + 1 : 0;
        updateRecord('stun', stun, test);
        updateRecord('armor', armor, test);
        updateRecord('invulnerability', invulnerability, test);
        updateRecord('combo', d.comboHits, test);
        if (sim.state.roundOver || (frame > 4 && sim.state.projectiles.length === 0 &&
          ground.has(a.state) && ground.has(d.state) && !a.form && !a.formExitPending && !a.hitstop && !d.hitstop && !a.install && !d.burnFrames)) {
          quiet = true;updateRecord('attack', frame + 1, test);break;
        }
      }
      if (!quiet) output.failures.push({ ...test, end: [a.state, d.state, sim.state.projectiles.length] });
      output.cases++;
    }
  }
}

const guardButton = (test, f, frame) => {
  const away = f.facing === 1 ? Btn.Left : Btn.Right;
  switch(test) {
    case 0: return away;
    case 1: return away | Btn.Down;
    case 2: return frame % 6 === 0 ? Btn.A | Btn.B : 0;
    case 3: return Btn.Up | (f.facing === 1 ? Btn.Right : Btn.Left);
    case 4: return frame % 4 === 0 ? Btn.A : 0;
    default:return 0;
  }
};
for (const p1 of cast) for (const p2 of cast) for (const cmd of [Btn.A, Btn.C, Btn.Down | Btn.B, Btn.Right | Btn.C, ...SKILL_BUTTONS]) {
  let trapped = 0;
  for (let tactic = 0; tactic < 5; tactic++) {
    const sim = new FightSim(options(p1, p2));
    position(sim, 1, 40, true);
    const [a, d] = sim.state.fighters;
    const test = { a: p1.id, d: p2.id, cmd, tactic };
    let escaped = false, locked = 0, blocked = 0;
    for (let frame = 0; frame < 480; frame++) {
      let press = cmd;
      if (cmd & Btn.Right && a.facing < 0) press = (cmd & ~Btn.Right) | Btn.Left;
      const approach = (Math.abs(a.x-d.x) > px(50) && cmd !== (Btn.Right | Btn.C)) ? (a.facing > 0 ? Btn.Right : Btn.Left) : 0;
      sim.step({ p1: (frame % 4 === 0 ? press : 0) | approach, p2: guardButton(tactic, d, frame) });
      check(sim, test);
      if (a.x > d.x || a.justHit || d.x < STAGE_RIGHT - px(105)) escaped = true;
      const recovery = d.hitstop > 0 || d.stun > 0 && (d.state.startsWith('hit_') || d.state.startsWith('block_'));
      locked = recovery ? locked + 1 : 0;
      blocked = d.state.startsWith('block_') ? blocked + 1 : 0;
      updateRecord('pressure', locked, test);
      updateRecord('guard', blocked, test);
      updateRecord('combo', d.comboHits, test);
      if (sim.state.roundOver) break;
    }
    if (!escaped && d.hp === 0) trapped++;
    output.cases++;
  }
  if (trapped===5) output.threats.push({a:p1.id,d:p2.id,cmd});
}
for (const a of cast) for (const d of cast) {
  const row={a:a.id,d:d.id,w:0,l:0,draw:0,timeout:0,uniqueGames:0,seconds:0,activeMoves:[]};
  const signatures = new Set(), moves=new Set();
  for (let seed = 0; seed < 10; seed++) {
    const sim = new FightSim({ ...options(a,d,'classic'), roundTime:99,roundsToWin:1 });
    const first=new Cpu(0,characterAi[a.id], 'normal', 415+seed*7);
    const second=new Cpu(1,characterAi[d.id], 'normal', 178+seed*11);
    const tape=[];
    for (let i=0;i<99*LOGIC_FPS+60 && !sim.state.roundOver;i++) {
      const p1=first.input(sim),p2=second.input(sim);
      sim.step({p1,p2});
      check(sim,row);
      tape.push(p1,p2);
      const hero = sim.state.fighters[0];
      if (hero.moveId) moves.add(hero.moveId);
    }
    const w=sim.state;
    assert(w.roundOver);
    signatures.add(createHash('sha256').update(new Uint8Array(new Uint32Array(tape).buffer)).digest('hex'));
    row.uniqueGames=signatures.size;
    row.seconds+=w.frame/LOGIC_FPS;
    if (w.timer===0) row.timeout++;
    if (w.winner===0)row.w++; else if(w.winner===1) row.l++;else row.draw++;
    output.aiGames++;
  }
  row.activeMoves=[...moves].sort();
  row.seconds=+(row.seconds/10).toFixed(2);
  output.ai.push(row);
}
output.difficulties=[];
for (const difficulty of diff) {
  const cases=[];
  for (const def of cast) {
    const frames=[];
    for (let seed=0;seed<10;seed++){
      const sim=new FightSim({...options(def,characters.luffy,'classic'),roundTime:60});
      const cpu=new Cpu(0,characterAi[def.id], difficulty, 900+seed);
      while (!sim.state.roundOver) {
        sim.step({p1:cpu.input(sim),p2:0});check(sim,def.id);
      }
      frames.push(sim.state.frame);
    }
    cases.push({hero:def.id,meanSeconds:+(frames.reduce((a,b)=>a+b,0)/frames.length/60).toFixed(2),timeouts:frames.filter(n=>n>=3600).length});
  }
  output.difficulties.push({difficulty,cases});
}
output.maxima=counters;
console.log(JSON.stringify(output,null,2));
if(output.failures.length)process.exitCode=1;
