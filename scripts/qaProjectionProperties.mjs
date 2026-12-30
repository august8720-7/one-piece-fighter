/** Bounded checks on every projectile of playable characters. Inputs alone drive each
 * bout after its explicit start positions and meter. Track actual single-owner shots. */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { strict as assert } from 'node:assert';
const { FightSim, characters, Btn, SKILL_BUTTONS, px } = await import(pathToFileURL(resolve(process.argv[2])));
const defs = Object.values(characters);
const gaps = [39, 47, 62, 76, 95, 112, 143, 179, 214, 264, 310];
const summary = { cases: 0, tracked: 0, interactions: 0, repeated: 0, moves: {}, maxSteps: 245 };
for (const caster of defs) for (const m of caster.moves) {
  if (!m.projectiles?.length) continue;
  const slot = caster.skillSlots.indexOf(m.id);
  assert(slot >= 0, m.id);
  const key = SKILL_BUTTONS[slot];
  const result = { cases: 0, hits: 0, blocks: 0, most: 0, avoided: 0, singleOwner: true };
  for (const rival of defs) for (const side of [0, 1]) for (const gap of gaps) for (const defense of ['neutral','guard','crouch','roll','jump']) {
    const sim = new FightSim({ p1: side ? rival : caster, p2: side ? caster : rival,
      seed: 314, introFrames: 0, roundTime: -1, controlModes: ['simple','simple'] });
    const [first,second] = sim.state.fighters;
    first.x = -px(gap)/2; second.x = -first.x;
    const a = sim.state.fighters[side], d = sim.state.fighters[1-side];
    a.meter = 300;
    const marked = new Map();
    let contacts = 0;
    for (let i=0; i<summary.maxSteps; i++) {
      const away = d.facing===1 ? Btn.Left : Btn.Right;
      const other = defense==='guard' ? away : defense==='crouch' ? Btn.Down :
        defense==='jump' ? Btn.Up : defense==='roll' && i%31===7 ? Btn.A|Btn.B : 0;
      const command = i === 0 ? key : 0;
      const old = [...sim.state.projectiles];
      sim.step(side ? {p1: other, p2:command} : {p1:command,p2:other});
      if (i===0) assert.equal(a.moveId,m.id);
      // Live shots that survived their first body contact keep the same target
      // and may never spend another point of durability on the same body.
      for (const shot of old) {
        assert.equal(shot.owner, side);
        if (marked.has(shot.id)) {
          assert.equal(shot.contacted, 1-side);
          assert.equal(shot.durability, marked.get(shot.id));
        }
      }
      for (const shot of sim.state.projectiles) if (shot.contacted===d.player && !marked.has(shot.id)) {
        marked.set(shot.id,shot.durability);
        summary.tracked++;
      }
      for (const e of sim.hits) {
        if (!e.projectile || e.attacker !== side || !['hit','armor','block'].includes(e.kind)) continue;
        if (e.kind === 'block') result.blocks++; else result.hits++;
        contacts++;
      }
      if (contacts > m.projectiles.length) {
        summary.repeated++;
        assert.fail(JSON.stringify({cast:caster.id,def:rival.id,m:m.id,gap,side,defense,contacts}));
      }
      if (i>0 && a.state!=='attack' && !sim.state.projectiles.length) break;
    }
    assert.equal(sim.state.projectiles.length, 0, m.id);
    if(!contacts) result.avoided++;
    result.most=Math.max(contacts,result.most);
    summary.cases++;result.cases++;summary.interactions+=contacts;
  }
  summary.moves[m.id]=result;
}
assert(summary.tracked>0);
console.log(JSON.stringify(summary,null,2));
