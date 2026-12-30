/** --quick checks the working tree in memory. Two paths compare builds on identical tapes. */
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { deepStrictEqual } from 'node:assert';
import { performance } from 'node:perf_hooks';

const start = performance.now();
const args = process.argv.slice(2);
const quick = args[0] === '--quick';
if (quick ? args.length !== 1 : args.length !== 2) {
  throw new Error('Usage: node scripts/qaReplay.mjs --quick | before.mjs after.mjs');
}
async function workingTree() {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./qaCoreEntry.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm', platform: 'node', define: { 'import.meta.env.DEV': 'false' },
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
const [before, after = before] = quick ? [await workingTree()]
  : await Promise.all(args.map(file => import(pathToFileURL(resolve(file)))));
const { Btn, Rng, SKILL_BUTTONS } = before;
const ids = Object.keys(before.characters);
deepStrictEqual(ids, Object.keys(after.characters));
const keys = [0, Btn.Left, Btn.Right, Btn.Down, Btn.Up, Btn.A, Btn.C, Btn.A | Btn.B, ...SKILL_BUTTONS];
function snapshot(sim) {
  const { phase, timer, wins, fighters, projectiles } = sim.state;
  return JSON.stringify({ phase, timer, wins,
    fighters: fighters.map(f => [f.state, f.stateFrame, f.x, f.y, f.vx, f.vy, f.hp, f.meter, f.moveId, f.install, f.installFrames, f.fatigueFrames, f.hitstop, f.stun, f.comboHits, f.comboDamage]),
    hits: sim.hits.map(e => [e.frame, e.kind, e.attacker, e.defender, e.moveId, e.damage, e.counter, e.comboHits, e.comboDamage, e.projectile, e.x, e.y]),
    projectiles, ends: sim.projectileEnds });
}
const init = (engine, p1, p2) => new engine.FightSim({ p1: engine.characters[p1], p2: engine.characters[p2],
  seed: 37, introFrames: 0, controlModes: ['simple', 'simple'] });
const trace = quick ? [] : ids.slice(0, 4).map((hero, index) => {
  const rival = ids[(index + 1) % 4];
  const engines = [before, after].map(engine => init(engine, hero, rival));
  const hash = engines.map(() => createHash('sha256'));
  const rng = new Rng(713 + index);
  let first = null;
  for (let tick = 0; tick < 2400; tick++) {
    const input = { p1: keys[rng.nextInt(keys.length)], p2: keys[rng.nextInt(keys.length)] };
    const previous = first ? null : JSON.parse(snapshot(engines[0])).fighters;
    const frames = engines.map((sim, i) => {
      if (tick % 300 === 0) for (const f of sim.state.fighters) f.meter = 300;
      sim.step(input);
      const frame = snapshot(sim);
      hash[i].update(frame);
      return frame;
    });
    if (!first && frames[0] !== frames[1]) {
      first = { tick, input, previous, compared: frames.map(f => JSON.parse(f).fighters) };
    }
  }
  return { hero, rival, sha256: hash.map(h => h.digest('hex')), first };
});
const ticks = 1800;
const tapes = ids.flatMap((p1, i) => ids.map((p2, j) => {
  const rng = new Rng(911 + i * ids.length + j);
  const inputs = Array.from({ length: ticks }, () => ({
    p1: keys[rng.nextInt(keys.length)], p2: keys[rng.nextInt(keys.length)],
  }));
  return { p1, p2, inputs };
}));
// The historical digest intentionally omits new fields. Check complete public state separately,
// including buffers, contact boxes and presentation events, without changing the benchmark.
function checkFrame(a, b, tape) {
  try {
    deepStrictEqual(a.state, b.state);
    deepStrictEqual(a.hits, b.hits);
    deepStrictEqual(a.projectileEnds, b.projectileEnds);
    deepStrictEqual(a.skillFeedback, b.skillFeedback);
    deepStrictEqual(a.awakeningFeedback, b.awakeningFeedback);
    deepStrictEqual(a.rng.getState(), b.rng.getState());
  } catch (cause) {
    throw new Error(`Replay mismatch: ${tape.p1} vs ${tape.p2}, frame ${a.state.frame}`, { cause });
  }
}
function play(engine, verify) {
  const start = performance.now();
  const digest = createHash('sha256');
  let frames = 0, contacts = 0;
  for (const tape of tapes) {
    const sim = init(engine, tape.p1, tape.p2);
    const duplicate = verify ? init(engine, tape.p1, tape.p2) : null;
    for (const input of tape.inputs) {
      sim.step(input);
      if (duplicate) {
        duplicate.step(input);
        const current = snapshot(sim);
        if (quick) checkFrame(sim, duplicate, tape);
        else deepStrictEqual(current, snapshot(duplicate));
        digest.update(current);
      }
      contacts += sim.hits.length;
      frames++;
    }
  }
  return { ms: +(performance.now() - start).toFixed(2), frames, contacts, sha256: digest.digest('hex') };
}
if (quick) {
  const result = play(before, true);
  console.log(JSON.stringify({ matches: tapes.length, ...result, totalMs: +(performance.now() - start).toFixed(2) }));
} else compareBuilds();

function compareBuilds() {
  const pairs = [before, after];
  const verified = pairs.map(engine => play(engine, true));
  const runs = [[], []];
  for (let i = 0; i < 8; i++) {
    for (const which of i % 2 ? [1, 0] : [0, 1]) {
      const result = play(pairs[which], false);
      deepStrictEqual(result.contacts, verified[which].contacts);
      if (i > 0) runs[which].push(result.ms);
    }
  }
  const benchmark = verified.map((value, i) => {
    const median = [...runs[i]].sort((a, b) => a - b)[3];
    return { ...value, singlePassMs: runs[i], median, realtimeFactor: +(value.frames / 60 * 1000 / median).toFixed(2),
      duplicateAndVerifyFactor: +(value.frames / 60 * 1000 / value.ms).toFixed(2) };
  });
  console.log(JSON.stringify({ trace, ids, ticks, benchmark }, null, 2));
}
