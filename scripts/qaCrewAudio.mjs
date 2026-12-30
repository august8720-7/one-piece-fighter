/** Rebuild the real voice catalog in memory and compare it with the local release. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const project = fileURLToPath(root);
const work = resolve(project, '.local-releases/roster-1230');
const [version, option] = process.argv.slice(2);
assert(/^\d\d$/.test(version) && (option === undefined || option === '--check'), 'Use a two-digit release number');
const target = resolve(work, 'candidate'+version);
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const digest = buf => createHash('sha256').update(buf).digest('hex');
const receipt = json(resolve(target, 'package-report.json'));
const data = json(resolve(work, 'roster.json')).characters;
const sheet = json(resolve(project, 'scripts/crewVoiceSheet.json'));
const lineup = json(resolve(project, 'src/characters/crewLineup.json'));
// v013 predates the explicit bank name in the release receipt.
if (option === '--check' && version === '13') {
  lineup.voicePack = 'voices02';
  lineup.unvoiced = Object.keys(sheet);
} else if (Number(version) >= 14) {
  assert.equal(receipt.voicePack, lineup.voicePack, 'Unexpected local voice bank');
}
const main = readFileSync(resolve(target, 'site/assets', receipt.modules[1]), 'utf8');
const result = await build({
  stdin: { contents: [
    "export { readSevenVoiceBuild } from './scripts/sevenVoiceBuild'",
    "export { auditionOrder } from './src/audio/voicePreview'",
    "export { eventCues } from './src/audio/audioCues'",
    "export { rosterCandidateEventCues } from './src/audio/rosterVoiceCandidates1003'",
    "export { rosterReleaseEventCues } from './src/audio/rosterSfx1004'",
    "export { FightSim, SKILL_BUTTONS } from './src/core/index'",
    "export { DEFAULT_SIMPLE_P1, DEFAULT_SIMPLE_P2, toKeyMap } from './src/input/keymap'",
    "export { DailyAudio } from './src/audio/DailyAudio'",
  ].join(';\n'), loader: 'ts', resolveDir: project },
  bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'checked-voice-lineup', setup(b) {
    b.onLoad({filter:/crewLineup\.json$/}, () => ({contents: JSON.stringify(lineup), loader: 'json'}));
  } }],
  define: { 'import.meta.env.MODE': '"grand-line"', 'import.meta.env.DEV':'false' },
});
const api = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
const baseVoicePack=receipt.baseVoicePack??'pack03';
if(receipt.iceTime)assert.equal(baseVoicePack,lineup.baseVoicePack);
const { audio, delivery, packSha } = api.readSevenVoiceBuild(root, baseVoicePack, receipt.castId);
assert.equal(packSha, receipt.localVoicePack, 'Stale package');
assert.deepEqual(lineup.unvoiced, receipt.unvoiced);
assert.deepEqual(lineup.order, receipt.order);
const source = json(resolve(work, lineup.voicePack, 'voice.json'));
const previous = json(resolve(work, 'voices02/voice.json'));
for (const [id, cue] of Object.entries(previous.cues)) assert.deepEqual(source.cues[id], cue, id);
const base = json(resolve(project, '.local-releases/voice-1228',baseVoicePack,'pack.json'));
const originalBase = json(resolve(project, '.local-releases/voice-1228/pack03/pack.json'));
for(const [file,check] of Object.entries(originalBase.fileChecks)) assert.deepEqual(base.fileChecks[file],check,file);
const lines = new Map([...base.lines, ...source.lines].map(row => [row.file,row]));
for (const line of previous.lines) assert.deepEqual(lines.get(line.file), line);
const actors = {}, banks = new Map(), owners = new Map();
const has = id => Object.hasOwn(audio.cues, id);
const spoke = (id,event) => has('voice.'+id+'.'+event);
const voiced = Object.fromEntries(Object.entries(audio.cues).filter(([,v]) => v.group==='voice'));
const captioned = f => lines.get(f)?.transcriptVerified && !!lines.get(f)?.translation;
const retained = new Set();
if (receipt.keyboard) assert.deepEqual(api.DEFAULT_SIMPLE_P1,receipt.keyboard);
const controls = [api.DEFAULT_SIMPLE_P1, api.DEFAULT_SIMPLE_P2].map(binding => {
  const map = api.toKeyMap(binding);
  return api.SKILL_BUTTONS.map((button,slot) => {
    const key = binding['Skill'+(slot+1)];
    assert.equal(map[key],button,key);
    return map[key];
  });
});
let simulatedStarts = 0;
for (const id of lineup.order) {
  const pending = lineup.unvoiced.includes(id);
  const roles = Object.entries(voiced).filter(([key]) => key.startsWith('voice.'+id+'.'));
  const clips = new Set(roles.flatMap(([,v])=>v.files));
  const previews = api.auditionOrder(id, voiced, captioned);
  assert.equal(roles.length === 0, pending, id);
  assert.equal(previews.length === 0, pending, id);
  for (const k of ['footstep','movement']) {
    const key = 'sfx.'+id+'.'+k;
    const cue = audio.cues[key];
    assert.equal(cue.group,'sfx');
    assert(main.includes(key) && cue.files.every(f=>f.startsWith('assets/audio/sfx/') && delivery.records[f]),key);
  }
  if (sheet[id]) {
    const events = Object.keys(sheet[id].lines);
    assert.deepEqual(events.filter(k=>/^(sp_|ult_)/.test(k)),data[id].skillSlots);
    if (!pending) {
      const expected = [...events, 'move', 'effort', 'attack', 'hurt', 'ko'];
      assert.deepEqual(roles.map(([key]) => key.split('.')[2]).sort(),expected.sort(),id);
      assert.deepEqual([...previews].sort(),['intro',...data[id].skillSlots,'win'].sort(),id);
      for (const [key,cue] of roles) {
        const event=key.split('.')[2];
        for (const file of cue.files) assert.equal(!!captioned(file),events.includes(event),key);
      }
    }
    for (const [slot,moveId] of data[id].skillSlots.entries()) {
      const move = data[id].moves.find(m=>m.id===moveId);
      const phase = move.projectiles?.length?'projectile_spawn':move.throwData?'throw':'swing';
      assert(has(['sfx','crew',id,moveId,phase].join('.')));
      for (const player of [0,1]) {
        const sim = new api.FightSim({
          p1:player===0 ? data[id] : data.luffy, p2:player===1 ? data[id] : data.luffy,
          introFrames:0, roundTime:-1, controlModes:['simple','simple'], wideStage:receipt.wideStage===true, iceTime:receipt.iceTime===true,
        });
        const fighter = sim.state.fighters[player];
        fighter.meter = 300;
        const button = controls[player][slot];
        sim.step({ p1:player===0 ? button : 0, p2:player===1 ? button : 0 });
        assert(['attack','throw'].includes(fighter.state),id+'.'+moveId);
        assert.equal(fighter.moveId,moveId);
        const start = { characterId:fighter.def.id, player:fighter.player, moveId:fighter.moveId,
          moveInstance:fighter.moveInstance, phase:'start' };
        const cues = api.rosterCandidateEventCues(start,api.eventCues(start,has),has);
        const heard = api.rosterReleaseEventCues(start,cues,has).filter(c=>c.id.startsWith('voice.'));
        const key = 'voice.'+id+'.'+moveId;
        assert.deepEqual(heard,pending ? [] : [{id:key,player}]);
        if (!pending) for (const file of voiced[key].files) assert(captioned(file),key);
        simulatedStarts++;
      }
    }
  }
  if (!pending) assert(previews.includes('intro') && previews.includes('win') && spoke(id,'select'),id);
  for (const file of clips) {
    assert(file.startsWith('assets/audio/voice/'+id+'/') && lines.has(file));
    const rec=delivery.records[file], sl=rec.slice;
    assert(main.includes(file) && main.includes(rec.sourceSha256), file);
    if (!banks.has(rec.file)) {
      const b=readFileSync(resolve(target,'site',rec.file));
      assert.equal(digest(b),rec.sha256);
      banks.set(rec.file,b);
    }
    const clip=banks.get(rec.file).subarray(sl.offset,sl.offset+sl.length);
    assert.equal(clip.length,sl.length);
    assert.equal(clip.subarray(0,4).toString(),'OggS');
    assert(clip.subarray(0,100).includes('OpusHead'));
    const h=digest(clip);
    assert(!owners.has(h) || owners.get(h)===id, 'Shared recording across actors: '+id);
    owners.set(h,id);
    if (lineup.order.indexOf(id)<14) retained.add(file);
  }
  actors[id]={files:clips.size, previews:previews.length};
}
if(receipt.iceTime){
  const [file]=voiced['voice.aokiji.sp_ice_mirror'].files;
  assert.equal(lines.get(file).original,'アイスタイム！');
  assert.equal(lines.get(file).translation,'冰冻时刻！');
  assert(retained.delete(file));
}
assert.equal(retained.size,300);
// Check both sides, including the original deferred cast on the archived release.
const thirdRow = lineup.order.slice(14);
assert.equal(simulatedStarts,thirdRow.length * 9 * 2);
for (const id of thirdRow) for (const side of [0,1]) {
  const pair = [0,1].map(player => ({ player, characterId:player===side?id:'luffy', state:'idle', x:player*300,
    animationFrame:0, animationFrames:4, airborne:false, hitstop:0 }));
  const daily = new api.DailyAudio(has);
  const events = [];
  for (let tick=1;tick<=360;tick++) for (const cue of daily.step(pair,true,false,false,true)) {
    events.push([tick,cue.id,cue.player]);
    daily.notePlayed(cue.player);
  }
  const expected = lineup.unvoiced.includes(id) ? [[240,'voice.luffy.idle',1-side]]
    : pair.map((f,i) => [240+i,'voice.'+f.characterId+'.idle',i]);
  assert.deepEqual(events,expected);
}
const sum = key => Object.values(actors).reduce((n,r)=>n+r[key],0);
const report = { package:receipt.releaseName, packSha, files:sum('files'), previews:sum('previews'),
  movementPairs:lineup.order.length, mixedIdleTests:thirdRow.length*2, actors };
const output = resolve(target,'voice-coverage.json');
if (option==='--check') assert.deepEqual(json(output),report);
else writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({...report,simulatedStarts}));
