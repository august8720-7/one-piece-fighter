/** Stress the harbour ladder with the same repetitive legal inputs on both builds.
 * Reports independent bouts, not consecutive clear probabilities or human win rates.
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { strict as assert } from 'node:assert';
const { characters, characterAi, Cpu, FightSim, SKILL_BUTTONS } = await import(pathToFileURL(resolve(process.argv[2])));
const route = ['sanji', 'twinkle', 'labubu', 'aokiji', 'shanks', 'luffy'];
const samples = Number(process.argv[3] ?? 28);
assert(Number.isInteger(samples) && samples > 0 && samples <= 500);
const patterns = [
  ['eqex',9], ['eqex',12], ['eeqx',10], ['eqex',8], ['eeq',9], ['eeeqex',11], ['eeqe',8], ['eqrqx',10],
  ['eqex',10], ['eqex',11], ['e',6], ['q',6], ['qr',7], ['eq',6], ['eqx',7], ['errq',8],
];
for (const [pattern, interval] of patterns) {
  const row = [];
  const inputs = [...pattern].map(k => SKILL_BUTTONS['qerfgzxcv'.indexOf(k)]);
  for (const [index, opponent] of route.entries()) {
    let wins = 0, hp = 0;
    const difficulty = ['easy','easy','normal','normal','hard','hard'][index];
    for (let seed=0; seed<samples; seed++) {
      const sim = new FightSim({ p1: characters.akainu, p2: characters[opponent], seed: 1, controlModes: ['simple','classic'],
        gear5Enabled: [false, opponent === 'luffy'], introFrames: 80, roundTime: 99, roundsToWin: 1 });
      const cpu = new Cpu(1, characterAi[opponent], difficulty, 553 + seed * 177);
      for (let t=0; t<6550 && !sim.state.roundOver; t++) {
        const command = t % interval ? 0 : inputs[(t / interval) % inputs.length];
        sim.step({ p1: command, p2: cpu.input(sim) });
      }
      assert(sim.state.roundOver, 'A single round ran past its deadline');
      if (sim.state.winner === 0) wins++;
      hp += sim.state.fighters[0].hp;
    }
    row.push([wins, Math.floor(hp/samples)]);
  }
  console.log(JSON.stringify({ pattern, interval, n: samples, row }));
}
