/** Package a local-only One Piece expanded build with an explicit allowlist and immutable sources. */
import { createHash } from 'node:crypto';
import { readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync } from 'node:fs';
import { resolve,dirname,relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { portAssets } from './portAssets.mjs';
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const work=resolve(project,'.local-releases/roster-1230');
const [version,castId='cast07']=process.argv.slice(2);
if (!/^\d\d$/.test(version) || !/^cast\d\d$/.test(castId)) throw Error('Expected a build number and roster package');
const source=resolve(work,'build'+version), release=resolve(work,'candidate'+version);
const asJson=p=>JSON.parse(readFileSync(p,'utf8'));
const digest=b=>createHash('sha256').update(b).digest('hex');
const verify=(ok,hint)=>{if(!ok)throw Error(hint);};
verify(!existsSync(release),'Keep the existing package');
const index=asJson(resolve(source,'delivery-build.json'));
verify(/^[a-f0-9]{64}$/.test(index.localVoicePack) && /^[a-f0-9]{64}$/.test(index.version),'Only verified local delivery mode is accepted');
const modules=['index','main','phaser'].map(tag=>{
  const list=readdirSync(resolve(source,'assets')).filter(file=>file.startsWith(tag+'-') && /^[a-z]+-[\w-]+\.js$/.test(file));
  verify(list.length===1,tag);
  return list[0];
});
const main=readFileSync(resolve(source,'assets',modules[1]),'utf8');
verify(readFileSync(resolve(source,'index.html'),'utf8').includes('./assets/'+modules[0]) &&
  readFileSync(resolve(source,'assets',modules[0]),'utf8').includes('./'+modules[1]) && main.includes('./'+modules[2]),'Module graph');
const art=asJson(resolve(work,castId,'rosterAssets.json'));
const {order,inherited,unvoiced,baseVoicePack,voicePack,effectsPack}=asJson(resolve(project,'src/characters/crewLineup.json'));
const keyboard=asJson(resolve(project,'src/input/crewKeyboard.json'));
verify(Object.values(keyboard).length===19 && new Set(Object.values(keyboard)).size===19 &&
  Object.values(keyboard).every(code=>main.includes(code)), 'Incomplete default keyboard');
const original=asJson(resolve(project,'src/audio/nonvoicePolicy1020.json')).rosterCharacterIds;
verify(/^voices[0-9]{2}$/.test(voicePack) && new Set(order).size===order.length &&
  order.length>=14 && order.length<=21 && order.every(id=>original.includes(id) && !['labubu','twinkle'].includes(id)),
  'Invalid active roster');
const party=order.filter(id=>!inherited.includes(id));
const awaitingRecordings=new Set(['rocks','blackbeard','roger','shiki','rayleigh','gaban','beckman']);
verify(unvoiced.length===new Set(unvoiced).size && unvoiced.every(id=>party.includes(id)&&awaitingRecordings.has(id)),
  'Invalid pending voice list');
verify(party.length+5===order.length && inherited.length===5,'Wrong base roster');
const voices=asJson(resolve(work,voicePack,'voice.json'));
verify(!main.includes('星星人') && !main.includes('LABUBU'),'Guest still registered');
verify(Object.values(art.counts).every(c=>c.introducedPoses>0),'Empty source map');
verify(Object.keys(art.ui).length===party.length && party.every(id=>art.ui[id]),'Unexpected extra character');
verify(/^foley[0-9]{2}$/.test(effectsPack),'Bad effects folder');
const effects=asJson(resolve(work,effectsPack,'effects.json'));
verify(Object.keys(effects.cues).length===party.length*9 && Object.values(effects.cues).every(v=>
  v.group==='sfx' && party.includes(v.characterId) && v.files.every(k=>k.startsWith('assets/audio/sfx/crew/') && effects.records[k])),
  'Bad skill sounds');
const inputs={...art.records,...voices.records,...effects.records};
const byPath=new Map(Object.values(inputs).map(r=>[r.file,r]));
verify(/^pack[0-9]{2,3}$/.test(baseVoicePack),'Invalid base voice directory');
const baseVoice=asJson(resolve(project,'.local-releases/voice-1228',baseVoicePack,'pack.json'));
const iceCue=baseVoice.cues['voice.aokiji.sp_ice_mirror'];
const iceRecording=baseVoice.records[iceCue.files[0]];
verify(iceCue.files.length===1 && /^assets\/delivery\/audio-character-aokiji-[a-f0-9]{20}\.bin$/.test(iceRecording.file)
  && index.files.includes(iceRecording.file) && main.includes(iceCue.files[0])
  && baseVoice.lines.some(l=>l.file===iceCue.files[0] && l.original==='アイスタイム！' && l.transcriptVerified),
  'Missing or wrong Ice Time call');
byPath.set(iceRecording.file,iceRecording);
for(const [k,v] of Object.entries(inputs))verify(main.includes(k)&&main.includes(v.sha256)&&main.includes(v.sourceSha256)&&index.files.includes(v.file),'Missing asset '+k);
for(const id of party){
  const runtime=asJson(resolve(work,castId,id+'.json'));
  verify(runtime.characterId===id && Object.keys(runtime.anims).length>=54 && runtime.anims.held_leg_flip,'Bad runtime '+id);
  if(unvoiced.includes(id)){
    verify(!Object.keys(voices.cues).some(key=>key.startsWith('voice.'+id+'.')) &&
      !Object.keys(voices.records).some(key=>key.startsWith('assets/audio/voice/'+id+'/')),'Unexpected substitute voice');
  }else for(const phase of ['select','intro','effort','hurt','ko','win']){
    verify(voices.cues['voice.'+id+'.'+phase]?.files.length>0,'Missing voice '+id);
  }
}
const base=resolve(project,'.local-releases/goal-1223/candidate-voice04');
const before=asJson(resolve(base,'package-report.json'));
const prior=new Map(before.files.map(f=>[f.file,f]));
const records=new Map();
function include(file,expected){
  verify(!records.has(file) && !file.split('/').some(s=>!s||s==='.'||s==='..') && !/[:\\]/.test(file),'Unsafe path '+file);
  const input=resolve(source,file);const bytes=readFileSync(input);
  const sha256=digest(bytes);
  if(expected)verify(sha256===expected.sha256&&bytes.length===expected.bytes,'Content changed '+file);
  records.set(file,{file,bytes:bytes.length,sha256});
}
for(const file of index.files){
  verify(/^assets\/(?:delivery\/[a-z0-9-]+\.(?:bin|json|ogg|webp|avif)|characters\/(?:akainu|luffy)\/(?:atlas|placeholder)\.(?:png|json)|audio\/music\/CREDITS\.txt)$/.test(file),'Unexpected runtime data '+file);
  verify(!/(?:labubu|twinkle|legend-1003|source-sheet|originals|capture|prompt)/.test(file),'Non-roster resource '+file);
  const expected=byPath.get(file)??prior.get(file);
  if(!expected){
    verify(/^assets\/delivery\/crew-menu-[0-9a-f]{20}\.bin$/.test(file),'Unknown content '+file);
    verify(file.includes(digest(readFileSync(resolve(source,file))).slice(0,20)),'Bad menu hash');
  }
  include(file,expected);
}
for(const item of portAssets(source,['assets/'+modules[1]],true))include(item.file,item);
include('index.html');include('delivery-build.json');
for(const file of modules)include('assets/'+file);
mkdirSync(release);
const files=[...records.values()].sort((a,b)=>a.file.localeCompare(b.file,'en'));
const save=(file,data)=>writeFileSync(resolve(release,file),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
save('copy-before.json',{input:relative(project,source),castId,files});
for(const row of files){
  const target=resolve(release,'site',row.file);
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,readFileSync(resolve(source,row.file)),{flag:'wx'});
  verify(digest(readFileSync(target))===row.sha256,'Copy mismatch');
}
const stats={kind:'local-pc-playtest',releaseName:'candidate'+version,castId,modules,fileCount:files.length,
 bytes:files.reduce((a,b)=>a+b.bytes,0),localVoicePack:index.localVoicePack,voicePack,characters:order.length,order,added:party,unvoiced,effectsPack,
 keyboard,wideStage:true,baseVoicePack,iceTime:true,localPort:4362+Number(version)};
save('package-report.json',{...stats,files});
console.log(JSON.stringify(stats));
