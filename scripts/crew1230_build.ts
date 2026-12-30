import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AudioCue } from '../src/audio/audioTypes';
import type { DeliveryDefinition } from '../src/render/deliveryFormats';
import { CREW_ADDITIONS, CREW_PLAYABLE } from '../src/characters/crewEdition';
import lineup from '../src/characters/crewLineup.json';
import { crewMovementCues } from './crewMovement';
import { auditionOrder } from '../src/audio/voicePreview';
import dialogue from './crewVoiceSheet.json';

type BankMap = Record<string, DeliveryDefinition>;
type Checks = Record<string, { bytes: number; sha256: string }>;
type Caption = { file: string; transcriptVerified: boolean; translation: string; original: string | null };
type Speech = { cues: Record<string, AudioCue>; lines: Caption[]; fileChecks: Checks; records: BankMap };
type Art = { ui: Record<string, { image: string; width: number; height: number; sha256: string; pcRosterAccepted: boolean }>; records: BankMap };
const hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const isCollab = (s: string) => /(?:^|[./])(labubu|twinkle)(?:[./-]|$)/.test(s);
const assert = (flag: unknown, msg: string) => { if (!flag) throw Error(msg); };

type ClipReview = {
  owner: string; event: string; original: string; translation: string;
  input: { actor: string; event: string; ja: string; zh: string; transcriptChecked?: boolean };
};

/** Match a new entry to the reviewed take. The script is a list of positions, not a transcript. */
export function checkCrewTake(role: string, event: string, caption: Caption | undefined, review: ClipReview | undefined) {
  if (!Object.hasOwn(dialogue, role)) return; // Older local packs have different recording ledgers.
  const draft = dialogue[role as keyof typeof dialogue];
  const spoken = Object.hasOwn(draft.lines, event);
  const input = review?.input;
  const id = role + '.' + event;
  if (!caption || !review || !input || review.owner !== role || review.event !== event ||
      input.actor !== role || input.event !== event) throw Error('Mismatched voice event ' + id);
  if (typeof input.ja !== 'string' || typeof input.zh !== 'string') throw Error('Missing voice caption ' + id);
  const ja = input.ja.trim(), zh = input.zh.trim();
  if (!spoken && !['move', 'effort', 'attack', 'hurt', 'ko'].includes(event)) throw Error('Unexpected voice event ' + id);
  if ((spoken && !ja) || !!ja !== !!zh || (ja && input.transcriptChecked !== true) ||
      review.original !== ja || review.translation !== zh || caption.transcriptVerified !== !!ja ||
      caption.original !== (ja || null) || caption.translation !== zh) throw Error('Mismatched voice caption ' + id);
}

export function addLocalCrew(project: string, cast: string, records: BankMap, files: Map<string, Buffer>,
  general: Record<string, AudioCue>, speech: Record<string, AudioCue>, prior: { lines: Caption[]; fileChecks: Checks }) {
  if (!/^cast[0-9]{2}$/.test(cast)) throw Error('Invalid cast directory');
  const root = resolve(project, '.local-releases/roster-1230');
  const read = (p: string) => readFileSync(resolve(root, p));
  const art: Art = JSON.parse(read(cast + '/rosterAssets.json').toString());
  const { voicePack, unvoiced } = lineup;
  const pending = new Set<string>(unvoiced);
  const awaitingRecordings = new Set(Object.keys(dialogue));
  assert(pending.size===unvoiced.length && unvoiced.every(id=>awaitingRecordings.has(id) && CREW_ADDITIONS.includes(id)),
    'Unexpected deferred voice');
  assert(/^voices[0-9]{2}$/.test(voicePack), 'Invalid local voice directory');
  const audio: Speech = JSON.parse(read(voicePack + '/voice.json').toString());
  const receipts = JSON.parse(read(voicePack + '/provenance.json').toString());
  const defs = JSON.parse(read('roster.json').toString()).characters;
  const ui = JSON.parse(readFileSync(resolve(project, 'src/render/anime/uiArtManifest.json'), 'utf8'));
  const original: string[] = JSON.parse(readFileSync(resolve(project, 'src/audio/nonvoicePolicy1020.json'), 'utf8')).rosterCharacterIds;
  const allowed = new Set<string>(CREW_ADDITIONS);
  const inherited = Object.keys(ui.characters).filter(c => !isCollab(c));
  assert(new Set(CREW_PLAYABLE).size === CREW_PLAYABLE.length &&
    CREW_PLAYABLE.every(c => original.includes(c) && !isCollab(c)) &&
    inherited.length === lineup.inherited.length && inherited.every(c => lineup.inherited.includes(c) && CREW_PLAYABLE.includes(c)),
    'Invalid roster, duplicate or guest substitution');
  assert(Object.keys(art.ui).length === allowed.size && Object.keys(art.ui).every(c => allowed.has(c)), 'Unexpected roster');
  // Do not include crossover audio in a combined character-select download.
  const previews: [string, DeliveryDefinition, Buffer][] = [];
  for (const [key,v] of Object.entries(records)) {
    if (isCollab(key)) { delete records[key]; continue; }
    if (v.file.startsWith('assets/delivery/audio-menu-')) {
      const member = v.slice!;
      const bank = files.get(v.file)!;
      previews.push([key,v,bank.subarray(member.offset,member.offset + member.length)]);
    }
  }
  const menu = Buffer.concat(previews.map(x => x[2]));
  const menuSha = hash(menu), menuFile = 'assets/delivery/crew-menu-' + menuSha.slice(0,20) + '.bin';
  let pos = 0;
  for (const [key,v,buf] of previews) {
    records[key] = { ...v, file: menuFile, bytes: menu.length, sha256: menuSha, slice: { offset: pos, length: buf.length } };
    pos += buf.length;
  }
  files.set(menuFile, menu);
  for (const pool of [general, speech]) for (const [id, cue] of Object.entries(pool)) {
    if (isCollab(id) || isCollab(cue.characterId ?? '') || cue.files.some(isCollab)) delete pool[id];
  }
  prior.lines = prior.lines.filter(line => !isCollab(line.file));
  for (const key of Object.keys(prior.fileChecks)) if (isCollab(key)) delete prior.fileChecks[key];
  for (const k of Object.keys(ui.characters)) if (isCollab(k)) delete ui.characters[k];
  Object.assign(ui.characters,art.ui);
  for (const [folder, specs] of [[cast, art.records], [voicePack,audio.records]] as const) {
    for (const [key,v] of Object.entries(specs)) {
      const char = key.startsWith('assets/audio/voice/') ? key.split('/')[3] : key.split('/')[2];
      if (!char || !allowed.has(char) || records[key] || !/^assets\/delivery\/crew-[a-z0-9-]+\.(?:webp|json|bin)$/.test(v.file)
        || !/^[a-f0-9]{64}$/.test(v.sourceSha256) || !v.file.endsWith(v.sha256.slice(0,20) + '.' + v.file.split('.').pop())) {
        throw Error('Bad roster file ' + key);
      }
      const buf = files.get(v.file) ?? read(folder + '/' + v.file);
      assert(v.bytes === buf.length && hash(buf) === v.sha256,'Changed file '+key);
      if (folder === voicePack) {
        const origin = receipts[key], check = audio.fileChecks[key], sl = v.slice;
        if (origin?.owner !== char || !/^line-\d+\.wav$/.test(origin.file) || !check || !sl || sl.offset < 0 ||
          sl.length < 50 || sl.offset + sl.length > buf.length || hash(buf.subarray(sl.offset,sl.offset + sl.length)) !== origin.encodedSha256) throw Error('Bad clip '+key);
        const wav = read(voicePack + '/' + char + '/' + origin.file);
        assert(wav.length === check.bytes && hash(wav) === check.sha256 && check.sha256 === v.sourceSha256,'Clip source mismatch '+key);
      }
      files.set(v.file,buf);
      records[key]=v;
    }
  }
  // Fixed sound-effect bank. No recording is allowed through this path as character dialogue.
  assert(/^foley[0-9]{2}$/.test(lineup.effectsPack), 'Unexpected material directory');
  const fxRead=(name:string)=>read(lineup.effectsPack+'/'+name);
  const fx:Pick<Speech,'cues'|'records'>=JSON.parse(fxRead('effects.json').toString());
  const effectFiles=new Set<string>();
  for(const role of allowed){
    for(const move of defs[role].moves) {
      if(!defs[role].skillSlots.includes(move.id))continue;
      const stage=move.projectiles?.length?'projectile_spawn':move.throwData?'throw':'swing';
      const key=['sfx','crew',role,move.id,stage].join('.');
      const cue=fx.cues[key];
      if(!cue || cue.group!=='sfx'||cue.characterId!==role||cue.files.length!==2||cue.loop
        ||cue.fallback!=='whoosh'||general[key]||speech[key]) throw Error('Bad skill release '+key);
      for(const path of cue.files) {
        if(!fx.records[path])throw Error('Missing effect '+path);
        effectFiles.add(path);
      }
      general[key]=cue;
    }
  }
  assert(Object.keys(fx.cues).length===9*allowed.size,'Unexpected sound effect');
  for(const [key,v] of Object.entries(fx.records)){
    if(!effectFiles.has(key)||records[key]||v.source!==key||!/^assets\/audio\/sfx\/crew\/[a-z]+-[12]\.wav$/.test(key)||
        !/^assets\/delivery\/crew-foley-[a-f0-9]{20}\.bin$/.test(v.file)||!v.slice||v.contentType!=='audio/ogg')
      throw Error('Unexpected material '+key);
    const bank=files.get(v.file)??fxRead(v.file);
    const {offset,length}=v.slice;
    const clip=bank.subarray(offset,offset+length);
    const wav=key.split('/').at(-1)!;
    assert(offset>=0 && length>64 && clip.length===length && clip.subarray(0,4).toString()==='OggS'
      && bank.length===v.bytes && hash(bank)===v.sha256 && v.file.endsWith(v.sha256.slice(0,20)+'.bin')
      && hash(fxRead(wav))===v.sourceSha256 && clip.equals(fxRead(wav.replace('.wav','.ogg'))),'Changed effect '+key);
    files.set(v.file,bank);
    records[key]=v;
  }
  const movement = crewMovementCues(general, CREW_PLAYABLE);
  for (const [id,cue] of Object.entries(movement)) {
    assert(!speech[id] && cue.files.every(file => records[file]), 'Missing movement recording ' + id);
    general[id] = cue;
  }
  const captions = new Map(audio.lines.map(line => [line.file,line]));
  assert(captions.size === audio.lines.length && [audio.records, audio.fileChecks, receipts].every(group =>
    Object.keys(group).length === captions.size && Object.keys(group).every(file => captions.has(file))),
    'Orphaned or duplicate voice entry');
  for (const [id,cue] of Object.entries(audio.cues)) {
    const role=id.split('.')[1]!;
    assert(/^voice\.[a-z]+\.[a-z0-9_]+$/.test(id) && !cue.loop && !cue.fallback &&
      allowed.has(role) && cue.characterId===role && cue.group==='voice' && cue.files.length &&
      cue.files.every(k => k.startsWith('assets/audio/voice/'+role+'/') && audio.fileChecks[k] && captions.has(k)),'Wrong owner '+id);
    const event = id.split('.')[2]!;
    for (const file of cue.files) checkCrewTake(role, event, captions.get(file), receipts[file]);
    const spoken=cue.files.every(k=>captions.get(k)?.transcriptVerified && captions.get(k)?.original?.trim() && captions.get(k)?.translation.trim());
    if (/\.(select|intro|win)$/.test(id) && !spoken) throw Error('No caption '+id);
    if (id.endsWith('.win')) for (const file of cue.files) {
      const duration = receipts[file].duration;
      assert(duration > 0 && duration <= 1.825, 'Win line would be cut off ' + id);
    }
    (spoken?speech:general)[id]=cue;
  }
  prior.lines.push(...audio.lines);
  Object.assign(prior.fileChecks,audio.fileChecks);
  const bodyStates: string[]=JSON.parse(read('roster.json').toString()).states;
  for (const id of allowed) {
    const entry=art.ui[id]!;
    const prefix='assets/characters/'+id+'/anime/';
    assert(entry.pcRosterAccepted && records[entry.image]?.sourceSha256===entry.sha256,'Missing selection art '+id);
    const rt=JSON.parse(files.get(records[prefix+'runtime.json']!.file)!.toString());
    assert(rt.characterId===id && rt.style==='anime' && rt.continuous && rt.pages.length>0,'Invalid character '+id);
    const skills:string[]=defs[id].skillSlots;
    assert(skills.length===9 && new Set(skills).size===9,'Missing or duplicate skills '+id);
    if (pending.has(id)) {
      assert(!Object.keys(audio.cues).some(c=>c.startsWith('voice.'+id+'.')) &&
        !Object.keys(records).some(path=>path.startsWith('assets/audio/voice/'+id+'/')), 'No stand-in voice allowed '+id);
    } else {
      assert([...skills,'select','intro','win','ko','hurt','effort','move','idle','attack'].every(k=>
        audio.cues['voice.'+id+'.'+k]),'Unvoiced skill or reaction '+id);
      const preview = auditionOrder(id, speech, file => captions.get(file)?.transcriptVerified === true);
      const required = awaitingRecordings.has(id) ? skills.every(k=>preview.includes(k)) : preview.some(k=>skills.includes(k));
      assert(preview.includes('intro') && preview.includes('win') && required,
        'Missing audition ' + id);
    }
    for (const key of [...bodyStates,'held_leg_flip',...defs[id].moves.map((m:{id:string})=>m.id)]) {
      assert(rt.anims[key]?.exposures?.length,'Missing action '+id+'/'+key);
    }
    for (const pg of rt.pages) {
      const image=records[prefix+pg.image], json=records[prefix+pg.data];
      if (!image || !json || image.contentType!=='image/webp') throw Error('Missing page '+id+'/'+pg.id);
      const frames=JSON.parse(files.get(json.file)!.toString()).frames;
      for(const [key,p] of Object.entries(rt.framePages)) if(p===pg.id) {
        const box=frames[key].frame, bounds=rt.attachments[key].size;
        assert(box.w===bounds.width && box.h===bounds.height && box.x>=0 && box.y>=0 &&
          box.x+box.w<=pg.width && box.y+box.h<=pg.height,'Invalid frame '+key);
      }
    }
  }
  const active = new Set(CREW_PLAYABLE);
  assert(Object.keys(ui.characters).length===active.size && Object.keys(ui.characters).every(id=>active.has(id)),
    'Wrong playable roster');
  const voiced = new Set(Object.values({ ...general,...speech }).filter(c=>c.group==='voice').flatMap(c=>c.files));
  for (const line of prior.lines) {
    assert(voiceOwnerAllowed(line.file) && voiced.has(line.file) && prior.fileChecks[line.file] && records[line.file],
      'Orphaned line, unexpected character, or missing audio '+line.file);
  }
  for (const key of Object.keys(records)) {
    assert(!isCollab(key) && !isCollab(records[key]!.file),'Guest asset in isolated package '+key);
    if (key.startsWith('assets/audio/voice/')) assert(voiceOwnerAllowed(key) && voiced.has(key),'Unexpected line '+key);
  }
  function voiceOwnerAllowed(path: string): boolean {
    const parts = path.split('/');
    return parts.length===5 && parts[2]==='voice' && active.has(parts[3]!) && !pending.has(parts[3]!);
  }
  const used=new Set(Object.values(records).map(v=>v.file));
  for (const k of files.keys()) if (!used.has(k)) files.delete(k);
  return { ui, digest:hash(JSON.stringify({ui,records:art.records,audio,fx,movement})) };
}
