import { describe, expect, it } from 'vitest';
import type { AudioCue, CueCatalog } from '../../src/audio/audioTypes';
import { auditionOrder } from '../../src/audio/voicePreview';
import { crewMovementCues } from '../../scripts/crewMovement';
import samples from '../../src/audio/sampleManifest.json';
import lineup from '../../src/characters/crewLineup.json';
import sheet from '../../scripts/crewVoiceSheet.json';
import { checkCrewTake } from '../../scripts/crew1230_build';
import { eventCues } from '../../src/audio/audioCues';
import { crewReleaseCues } from '../../src/audio/rosterSfx1004';
import { DailyAudio } from '../../src/audio/DailyAudio';

const line = (actor: string, file: string): AudioCue => ({
  files: [`assets/audio/voice/${actor}/${file}.wav`], group: 'voice', characterId: actor,
});

describe('local voice integration with the actual script keys and in-memory test metadata', () => {
  it('covers the entire third row in selection order', () => {
    expect(Object.keys(sheet)).toEqual(lineup.order.slice(14));
  });

  it.each(Object.entries(sheet))('checks all dialogue and reaction slots for %s', (actor, spec) => {
    const lines: Record<string, string[]> = spec.lines;
    const events = Object.keys(lines);
    const moves = events.filter(e => /^(sp_|ult_)/.test(e));
    expect(moves).toHaveLength(9);
    expect(events).toEqual(['select', 'intro', ...moves, 'win', 'idle']);
    const bank: CueCatalog = {};
    const captions = new Set<string>();
    for (const event of [...events, 'move', 'effort', 'attack', 'hurt', 'ko']) {
      const cue = line(actor, event), file = cue.files[0]!;
      bank[`voice.${actor}.${event}`] = cue;
      const [ja = '', zh = ''] = lines[event] ?? [];
      const caption = { file, original: ja || null, translation: zh, transcriptVerified: !!ja };
      const review = { owner: actor, event, original: ja, translation: zh,
        input: { actor, event, ja, zh, transcriptChecked: !!ja } };
      checkCrewTake(actor, event, caption, review);
      expect(() => checkCrewTake(actor, event, caption, { ...review, event: 'wrong' })).toThrow('event');
      expect(() => checkCrewTake(actor, event, caption, { ...review, input: { ...review.input, actor: 'wrong' } })).toThrow('event');
      if (ja) {
        captions.add(file);
        const blank = { ...review, original: '', translation: '', input: { ...review.input, ja: '', zh: '' } };
        expect(() => checkCrewTake(actor, event,
          { file, original: null, translation: '', transcriptVerified: false }, blank)).toThrow('caption');
        expect(() => checkCrewTake(actor, event, { ...caption, translation: '' }, review)).toThrow('caption');
        expect(() => checkCrewTake(actor, event, caption, { ...review, input: { ...review.input, transcriptChecked: false } })).toThrow('caption');
      }
    }
    expect(Object.keys(bank)).toHaveLength(18);
    expect(captions.size).toBe(13);
    expect(auditionOrder(actor, bank, file => captions.has(file)).sort()).toEqual(['intro', ...moves, 'win'].sort());

    const has = (id: string) => Object.hasOwn(bank, id);
    for (const player of [0, 1] as const) {
      const who = { characterId: actor, player };
      const request = (event: string) => ({ id: `voice.${actor}.${event}`, player });
      for (const moveId of moves) {
        const start = { ...who, phase: 'start' as const, moveId };
        const withEffect = (id: string) => has(id) || id === `sfx.crew.${actor}.${moveId}.swing`;
        expect(crewReleaseCues(start, eventCues(start, withEffect), withEffect)).toEqual([request(moveId)]);
        const missing = (id: string) => has(id) && id !== request(moveId).id;
        expect(eventCues(start, missing).filter(c => c.id.startsWith('voice.'))).toEqual([request('attack')]);
      }
      for (const phase of ['intro', 'win', 'ko'] as const) {
        expect(eventCues({ ...who, phase }, has).filter(c => c.id.startsWith('voice.'))).toEqual([request(phase)]);
      }
      expect(eventCues({ ...who, phase: 'start', moveId: 'st_a' }, has)).toEqual([request('effort')]);
      const hit = { phase: 'hit', player: player === 0 ? 1 : 0, characterId: 'opponent',
        defenderPlayer: player, defenderId: actor } as const;
      expect(eventCues(hit, has)).toContainEqual(request('hurt'));
      expect(eventCues({ ...hit, finalContact: true }, has)).not.toContainEqual(request('hurt'));
      const daily = new DailyAudio(has);
      const fighter = { ...who, state: 'idle', airborne: false, x: 0, hitstop: 0, animationFrame: 0, animationFrames: 4 };
      const early = Array.from({ length: 239 }, () => daily.step([fighter], true, false, false, true));
      expect(early.flat()).toEqual([]);
      expect(daily.step([fighter], true, false, false, true)).toEqual([request('idle')]);
      daily.reset();
      expect(daily.step([{ ...fighter, state: 'dash' }], true, false, false, true)).toContainEqual(request('move'));
    }
  });
});

describe('voice preview follows the reviewed inventory', () => {
  it.each(lineup.order.slice(14))('needs no hand-written showcase for %s', actor => {
    const bank: CueCatalog = {};
    const events = ['intro', 'sp_opening', 'ult_finisher', 'win'];
    for (const event of ['select', 'move', ...events, 'hurt', 'ko']) bank[`voice.${actor}.${event}`] = line(actor,event);
    expect(auditionOrder(actor,bank,() => true)).toEqual(events);
    expect(auditionOrder(actor,{},() => true)).toEqual([]);
  });
  it('preserves highlights, then reveals additional distinct captioned attacks', () => {
    const bank: CueCatalog = {
      'voice.luffy.intro': line('luffy','a'),
      'voice.luffy.sp_rocket': line('luffy','b'),
      'voice.luffy.sp_gatling': line('luffy','c'),
      'voice.luffy.g5_awakening': line('luffy','d'),
      'voice.luffy.sp_second': line('luffy','b'),
      'voice.luffy.win': line('luffy','e'),
    };
    const highlights = ['intro','sp_gatling','g5_awakening','win'];
    expect(auditionOrder('luffy',bank,() => true,highlights)).toEqual([...highlights,'sp_rocket']);
  });
  it('keeps the win event when a skill shares its recording and skips the auto-played select line', () => {
    const bank: CueCatalog = {
      'voice.ryokugyu.select': line('ryokugyu','00'),
      'voice.ryokugyu.intro': line('ryokugyu','01'),
      'voice.ryokugyu.sp_root_pillar': line('ryokugyu','09'),
      'voice.ryokugyu.sp_thicket_rush': line('ryokugyu','00'),
      'voice.ryokugyu.ult_forest_crush': line('ryokugyu','11'),
      'voice.ryokugyu.win': line('ryokugyu','09'),
    };
    expect(auditionOrder('ryokugyu',bank,() => true)).toEqual(['intro','ult_forest_crush','win']);
  });
  it('cannot expose effects, other speakers, generic grunts or a single unreviewed variant', () => {
    const bank: CueCatalog = {
      'voice.gaban.sp_axe_hook': line('roger','a'),
      'voice.gaban.intro': { ...line('shiki','a'), characterId:'gaban' },
      'voice.gaban.sp_four_axes': { ...line('gaban','a'), group:'sfx' },
      'voice.gaban.sp_axe_barrage': { ...line('gaban','a'), fallback:'whoosh' },
      'voice.gaban.win': { ...line('gaban','a'), files:['a','b'].flatMap(k=>line('gaban',k).files) },
      'voice.roger.win': line('roger','a'),
    };
    expect(auditionOrder('gaban',bank,file => file.endsWith('a.wav'))).toEqual([]);
  });
});

describe('movement in the local crew edition', () => {
  const original = samples.cues as CueCatalog;
  it('retains the two original mixes and gives each other fighter a separate pair of effects', () => {
    const added = crewMovementCues(original,lineup.order);
    expect(Object.keys(added)).toHaveLength(38);
    const full = { ...original, ...added };
    for (const id of lineup.order) {
      for (const event of ['footstep','movement']) {
        const cue = full[`sfx.${id}.${event}`]!;
        expect(cue.group).toBe('sfx');
        expect(cue.files.every(k => k.startsWith('assets/audio/sfx/'))).toBe(true);
        expect(cue.files).toHaveLength(event === 'movement' ? 1 : 3);
      }
    }
    expect(added['sfx.gaban.footstep']!.characterId).toBe('gaban');
    expect(added['sfx.rockstar.movement']).toBeUndefined();
    expect(crewMovementCues(full,lineup.order)).toEqual({});
  });
  it('rejects a mislabeled recording as an effect', () => {
    expect(() => crewMovementCues({ ...original, 'sfx.luffy.movement': { ...line('luffy','a'), group: 'sfx' } },
      ['gaban'])).toThrow('Invalid movement sample');
  });
});
