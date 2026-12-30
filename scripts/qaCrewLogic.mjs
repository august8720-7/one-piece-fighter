/** Read-only coverage and real input checks. No production save data or unlocked candidates. */
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = resolve(project,'.local-releases/roster-1230');
const json = p => JSON.parse(readFileSync(p,'utf8'));
const [version, option] = process.argv.slice(2);
assert(option === undefined || option === '--check', 'Unrecognized coverage option');
const baseline = version === '--roster';
assert(baseline || /^\d\d$/.test(version), 'Specify a packaged version number, or --roster');
const candidate=baseline ? null : resolve(work,'candidate'+version);
const receipt=baseline ? null : json(resolve(candidate,'package-report.json'));
const additions=baseline ? null : json(resolve(work,receipt.castId,'rosterAssets.json'));
const dir='src/render/anime/uiArtManifest.json';
const menu=json(resolve(project,dir));
if (!baseline) {
  delete menu.characters.labubu;
  delete menu.characters.twinkle;
  Object.assign(menu.characters, additions.ui);
}
const bundled = await build({
  stdin:{contents:[
    "export {characters,characterAnims,characterAi} from './src/characters/index'",
    "export {FightSim,Btn,SKILL_BUTTONS,px} from './src/core/index'",
    "export {DEFAULT_SIMPLE_P1, keyLabel, toKeyMap} from './src/input/keymap'",
    "export {CREW_PLAYABLE,CREW_ADDITIONS,CREW_EDITION} from './src/characters/crewEdition'",
    "export {rosterCandidates0929} from './src/characters/rosterCandidates0929'",
    "export {trainingChoices,createPractice} from './src/render/ui/comboPractice'",
    "export {ladderFor,portPicks} from './src/render/ui/portRoster'",
    "export {evaluateAnimeEntry} from './src/render/anime/entryGate'",
    "export {DEFAULT_ANIMS} from './src/render/animations'",
    "export {proceduralMoveIssues1021} from './src/render/fx/proceduralProjectileFx1021'",
  ].join(';\n'),resolveDir:project,loader:'ts'},
  bundle:true,write:false,platform:'node',format:'esm',
  define:{'import.meta.env.DEV':'false','import.meta.env.MODE':JSON.stringify(baseline?'production':'grand-line')},
  plugins:[{name:'use-verified-crew-ui',setup(b) {
    b.onLoad({filter:/uiArtManifest\.json$/},()=>({contents:JSON.stringify(menu),loader:'json'}));
    // The 14/15-fighter packages measured the seventh hit of Storm, before its last strike.
    if (option==='--check' && receipt && receipt.characters<21) b.onLoad({filter:/crewAdvanced1230\.json$/},({path})=>{
      const drills=json(path);
      drills.find(row=>row.id==='luffy.advanced').hits=7;
      return {contents:JSON.stringify(drills),loader:'json'};
    });
    // Recover the historical subset for a read-only check, never when creating a new approval.
    if (option==='--check' && receipt) b.onLoad({filter:/crewLineup\.json$/},({path})=>{
      const lineup=json(path);
      const order=lineup.order.filter(id=>Object.hasOwn(menu.characters,id));
      assert.equal(order.length,receipt.characters);
      const unvoiced=receipt.voicePack === undefined && receipt.unvoiced?.length
        ? order.slice(14) : lineup.unvoiced.filter(id=>order.includes(id));
      assert.deepEqual(unvoiced,receipt.unvoiced??[]);
      return {contents:JSON.stringify({...lineup,order,unvoiced}),loader:'json'};
    });
  }}],
});
const api=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const {characters, Btn, SKILL_BUTTONS, FightSim, px, trainingChoices, createPractice}=api;
const all = {...characters,...Object.fromEntries(api.rosterCandidates0929.map(x=>[x.def.id,x.def]))};
const roster={characters:all,states:Object.keys(api.DEFAULT_ANIMS).filter(k=>k!=='portrait')};
if (baseline) {
  assert.equal(Object.keys(all).length,23);
  writeFileSync(resolve(work,'roster.json'),JSON.stringify(roster,null,1)+'\n',{flag:'wx'});
  console.log('Exported source definitions and required states.');
} else {
  const cast=api.CREW_PLAYABLE;
  if (receipt.keyboard) assert.deepEqual(receipt.keyboard,api.DEFAULT_SIMPLE_P1);
  assert(api.CREW_EDITION);
  assert.equal(cast.length,receipt.characters);
  if (receipt.order) assert.deepEqual(cast,receipt.order);
  const noVoice = new Set(receipt.unvoiced??[]);
  for(const id of noVoice) assert(cast.includes(id) && !receipt.files.some(row=>row.file.includes('voice-'+id+'-')));
  assert.deepEqual([...receipt.added].sort(),[...api.CREW_ADDITIONS].sort());
  assert(cast.length>=14 && cast.length<=21 && cast.length===5+api.CREW_ADDITIONS.length);
  const same=(ids,hint)=>assert.deepEqual([...ids].sort(),[...cast].sort(),hint);
  for(const catalog of [characters,api.characterAi,api.characterAnims,menu.characters])same(Object.keys(catalog),'Roster mismatch');
  assert.deepEqual(api.portPicks([],Object.keys(characters)),cast);
  const source=json(resolve(work,'roster.json'));
  const base=json(resolve(project,'src/render/deliveryManifest.json'));
  const bank={...base.records,...additions.records};
  const assets={}, results={}, actors=[], issues=[];
  const entryKeys=[];
  for(const id of cast) {
    const def=characters[id];
    assert.deepEqual(JSON.parse(JSON.stringify(def)),source.characters[id],'Combat data changed: '+id);
    const path=bank['assets/characters/'+id+'/anime/runtime.json'].file;
    const rt=json(resolve(candidate,'site',path));
    assert.equal(rt.characterId,id);
    assets[id]={runtime:rt};
    assert.equal(def.skillSlots.length,9);
    const route=api.ladderFor(id,cast);
    assert.equal(route.foes.length,6);
    assert.equal(new Set([...route.foes,id]).size,7);
    assert(route.foes.every(k=>cast.includes(k)));
    if (cast.length%7===0) for(let row=0;row<cast.length/7;row++) {
      assert.equal(route.foes.filter(k=>Math.floor(cast.indexOf(k)/7)===row).length,42/cast.length);
    }
    actors.push(...route.foes);
    const plans=trainingChoices(id);
    assert.equal(plans.filter(p=>!p.follow).length,3);
    assert.equal(plans.filter(p=>p.follow).length,2);
    const cases=[];
    for(const plan of plans) {
      const {moveId,follow,opponent}=plan;
      assert(cast.includes(opponent));
      const button=key=>{
        const slot=def.skillSlots.indexOf(key);
        if(slot>=0)return SKILL_BUTTONS[slot];
        const m=def.moves.find(v=>v.id===key);
        return m.input.button | (key.startsWith('cr_')?Btn.Down:0);
      };
      const start=button(moveId),end=follow?button(follow):0;
      assert(start&&(!follow||end),plan.id);
      for (const mirrored of [false,true]) {
        const sim=new FightSim({p1:def,p2:characters[opponent],introFrames:0,roundTime:-1,controlModes:['simple','classic'],
          wideStage:receipt.wideStage===true,iceTime:receipt.iceTime===true});
        const test=createPractice(plan);
        test.reset(sim,mirrored); test.start();
        let sent=false,first=-1;
        for(let t=0;t<300 && test.status==='running';t++){
          const [one,two]=sim.state.fighters;
          let input=0;
          if(!sent) {
            if(plan.result==='grab'){
              if(Math.abs(two.x-one.x)>px(40))input=mirrored?Btn.Left:Btn.Right;
              else input=start;
            } else if(plan.result==='reflect') {
              if(sim.state.projectiles.some(p=>p.owner===1&&Math.abs(p.x-one.x)<px(90)))input=start;
            } else if(plan.result==='recovery'){
              if(two.moveId==='sp_step_thrust'&&two.stateFrame>=14)input=start;
            } else if(t===(plan.result==='air'||plan.result==='route'?30:0))input=start;
            if(input===start)sent=true;
          } else if(follow&&first>=0&&t===first+4)input=end;
          sim.step({p1:input,p2:test.dummyInput(sim)});
          test.observe(sim);
          if(first===-1&&test.hits)first=t;
        }
        const ok=test.status==='passed';
        if(!ok)issues.push([id,plan.id,mirrored,test.status,test.message]);
        if(ok && follow && cast.length===21){
          // Continue guarding to the actual end of the finisher. A target that stops
          // one contact too soon would otherwise pass and under-report the live combo.
          for(let t=0;t<190;t++){
            const guard=sim.state.fighters[1].facing===1?Btn.Left:Btn.Right;
            sim.step({p1:0,p2:guard});
            for(const hit of sim.hits)if(hit.attacker===0&&hit.defender===1&&hit.kind==='hit'&&hit.moveId===follow)
              issues.push([id,plan.id,mirrored,'early-completion',test.hits,hit.comboHits,hit.comboDamage]);
            if(sim.state.fighters[0].state!=='attack'&&!sim.state.projectiles.length)break;
          }
        }
        const item={id:plan.id,mirrored,ok,hits:test.hits,damage:test.damage};
        if (follow && receipt.keyboard) {
          const bindings=api.toKeyMap(receipt.keyboard);
          item.buttons=[start,end].map(bits=>{
            const base=bits & ~Btn.Down;
            const code=Object.keys(bindings).find(key=>bindings[key]===base);
            assert(code,plan.id);
            return (bits & Btn.Down ? api.keyLabel(receipt.keyboard.Down)+' + ' : '')+api.keyLabel(code);
          });
        }
        cases.push(item);
      }
    }
    if (api.CREW_ADDITIONS.includes(id)) {
      for (const move of def.moves) {
        const problems=api.proceduralMoveIssues1021(id,move,rt);
        if(problems?.length)issues.push([id,move.id,problems]);
      }
    }
    results[id]={cases,foes:route.foes,motions:Object.keys(rt.anims).length,actions:def.moves.length};
  }
  for(const id of cast) {
    assert.equal(actors.filter(c=>c===id).length,6);
    for(const foe of cast) {
      const gate=api.evaluateAnimeEntry({art:'anime',scope:'full',quality:'high'},[characters[id],characters[foe]],assets,{},'cpu');
      if(!gate.ok)issues.push([id,foe,...gate.issues]);
      else entryKeys.push([id,foe]);
    }
  }
  const stats={fighters:cast.length,pairs:entryKeys.length,tests:Object.values(results).reduce((n,r)=>n+r.cases.length,0),issues};
  console.log(JSON.stringify(stats).slice(0,1350));
  if(issues.length)process.exitCode=1;
  else if (option==='--check') assert.deepEqual(JSON.parse(JSON.stringify({stats,results,entryKeys})),json(resolve(candidate,'coverage.json')));
  else writeFileSync(resolve(candidate,'coverage.json'),JSON.stringify({stats,results,entryKeys},null,1)+'\n',{flag:'wx'});
}
