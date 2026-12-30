import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Btn, FightSim, px, type HitEvent } from '../../src/core';
import { luffyDef, akainuDef, characters } from '../../src/characters';
import contact from '../../src/render/anime/contactAtlas.json';
import { contactPage } from '../../src/render/anime/contactPages';
import { prioritizeSilhouette } from '../../src/render/fightFraming';
import delivery from '../../src/render/deliveryManifest.json';
import { PunchReach } from '../../src/render/anime/punchReach';
import { currentAnimation } from '../../src/render/animations';
import { armContact, kickContact } from '../../src/render/fx/strikeContact';
import { heelLift } from '../../src/render/anime/groundContact';
import type { AnimeRuntimeManifest, CharacterPresentation } from '../../src/render/animations';

const base = delivery.records['assets/characters/luffy/anime/runtime.json'];
const bytes = readFileSync('public/' + base.file);
const runtime = JSON.parse(bytes.toString()) as AnimeRuntimeManifest;
const art: CharacterPresentation = { ...runtime, attachments: { ...runtime.attachments, ...contact.attachments } };
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

describe('distance-specific drawings on the verified local roster', () => {
  it('keeps an actual grounded foot planted over the complete mirrored recoil envelope', () => {
    for (let width = 4; width <= 96; width += 4) {
      const feet = [{ x: -92, y: 0, width }, { x: 99, y: -4, width: width * 0.8 }];
      for (let i = -68; i <= 68; i++) {
        const angle = i / 1000;
        const raise = heelLift(feet, angle, 1);
        expect(heelLift(feet, -angle, -1)).toBeCloseTo(raise);
        const bottom = Math.max(...feet.flatMap(p => [-1, 1].map(end =>
          (p.x + end * p.width / 2) * Math.sin(angle) + p.y * Math.cos(angle) - raise)));
        expect(bottom).toBeCloseTo(0);
      }
    }
  });

  it.each([1, -1] as const)('clamps the spark to the pre-hit region for every volley hit in the pier sequence, facing %i', facing => {
    const sim = new FightSim({ p1: luffyDef, p2: akainuDef, seed: 1, controlModes: ['simple', 'simple'], introFrames: 0, roundTime: -1 });
    const reach = new PunchReach(), f = sim.state.fighters[0];
    for (const a of sim.state.fighters) { a.x *= facing; a.facing = a.facing * facing as 1 | -1; }
    const forward = facing === 1 ? Btn.Right : Btn.Left;
    const hits: number[] = [];
    for (let i = 0; i < 135; i++) {
      sim.step({ p1: i === 4 || (i >= 7 && i < 27) ? forward : i === 29 ? Btn.C : i === 43 ? Btn.Skill1 : 0, p2: 0 });
      for (const evt of sim.hits) {
        const hit = Object.freeze(evt);
        const box = hit.overlap!;
        expect(box).toBeDefined();
        expect(box.x + (box.w >> 1)).toBe(hit.x);
        expect(box.y + (box.h >> 1)).toBe(hit.y);
        const fd = sim.currentFrame(f)!, step = fd.hitId ?? 1;
        reach.observe(hit, f, step);
        const selected = reach.select('luffy', f, currentAnimation(sim, f, runtime.anims), art, step);
        const pose = art.attachments[`luffy/${selected.anim}/${selected.index}`]!;
        const rendered = armContact(hit, f, pose, 2, fd.hitboxes);
        const hand = pose.sockets.palm ?? pose.sockets.fist!;
        expect(Math.abs(rendered.x - f.x - facing * px((hand.x - pose.root.x) / 4))).toBeLessThanOrEqual(px(1));
        expect(rendered.x).toBeGreaterThanOrEqual(box.x); expect(rendered.x).toBeLessThanOrEqual(box.x + box.w);
        expect(rendered.y).toBeGreaterThanOrEqual(box.y); expect(rendered.y).toBeLessThanOrEqual(box.y + box.h);
        hits.push(i);
      }
    }
    expect(hits).toEqual([38, 58, 71, 84, 97, 110]);
  });

  it('keeps five real kicks inside the original collision after a side switch, with no guessed point', () => {
    const raw = readFileSync('public/' + delivery.records['assets/characters/sanji/anime/runtime.json'].file);
    const hero = JSON.parse(raw.toString()) as AnimeRuntimeManifest;
    const sim = new FightSim({ p1: characters.sanji!, p2: characters.shanks!, seed: 1,
      controlModes: ['simple', 'simple'], introFrames: 0, roundTime: -1 });
    sim.training = { infiniteHp: true, infiniteMeter: true };
    const f = sim.state.fighters[0];
    const hits: number[] = [];
    for (let i = 0; i < 166; i++) {
      const key = i === 3 || (i >= 6 && i < 29) ? Btn.Right : i === 31 ? Btn.A | Btn.B : i === 59 ? Btn.Skill9 : 0;
      sim.step({ p1: key, p2: 0 });
      for (const hit of sim.hits) {
        if (hit.kind !== 'hit') continue;
        const { anim, index } = currentAnimation(sim, f, hero.anims);
        const pose = hero.attachments[`sanji/${anim}/${index}`]!;
        const box = hit.overlap!;
        const spark = kickContact(Object.freeze(hit), f, pose, hero.textureDensity ?? 1);
        expect(f.facing).toBe(-1);
        expect(spark.x).toBeGreaterThanOrEqual(box.x); expect(spark.x).toBeLessThanOrEqual(box.x + box.w);
        expect(spark.y).toBeGreaterThanOrEqual(box.y); expect(spark.y).toBeLessThanOrEqual(box.y + box.h);
        expect(spark.x).toBeLessThan(hit.x);
        if (i === 120) expect(spark.y).toBeLessThanOrEqual(px(-51));
        expect(kickContact(hit, f, undefined, 2)).toBe(hit);
        expect(kickContact(hit, f, { ...pose, sockets: {} }, 2)).toBe(hit);
        expect(kickContact(hit, f, pose, NaN)).toBe(hit);
        hits.push(i);
      }
    }
    expect(hits).toEqual([72, 88, 104, 120, 137]);
  });
  it('keeps independent runtime identities and the original shoulder and foot root on the medium magma fist', () => {
    const page = contactPage('akainu')!;
    const runtime = readFileSync('public/' + delivery.records['assets/characters/akainu/anime/runtime.json'].file);
    expect(hash(runtime)).toBe(page.runtime);
    const original = JSON.parse(runtime.toString()) as AnimeRuntimeManifest;
    expect(contactPage('constructor')).toBeUndefined();
    expect(contactPage('sanji')).toBeUndefined();
    expect(contactPage('luffy')).toBe(contact);
    const bytes = readFileSync('public/' + page.file);
    expect(hash(bytes)).toBe(page.sha256);
    expect(bytes.length).toBe(page.bytes);
    expect(Object.keys(page.attachments)).toEqual(['akainu/sp_daifunka/6']);
    const pose = page.attachments['akainu/sp_daifunka/6']!, long = original.attachments['akainu/sp_daifunka/3']!;
    expect(original.attachments['akainu/sp_daifunka/6']).toBeUndefined();
    expect(pose.root).toEqual(long.root);
    expect(pose.sockets.shoulder).toEqual(long.sockets.shoulder);
    expect((pose.sockets.fist_tip!.x - pose.root.x) / 4).toBeCloseTo(131, 0);
    const rect = page.frames['akainu/sp_daifunka/6']!.frame;
    expect(rect).toEqual({ x: 2, y: 2, w: pose.size.width, h: pose.size.height });
    expect(page.width).toBe(rect.w + 4);
    expect(page.height).toBe(rect.h + 4);
  });

  it.each([1, -1] as const)('keeps a block in front of distant magma and never substitutes art for a miss, direction %i', facing => {
    const raw = readFileSync('public/' + delivery.records['assets/characters/akainu/anime/runtime.json'].file);
    const table = JSON.parse(raw.toString()) as AnimeRuntimeManifest;
    const art = { ...table, attachments: { ...table.attachments, ...contactPage('akainu')!.attachments } };
    const sim = new FightSim({ p1: akainuDef, p2: luffyDef, introFrames: 0 });
    const [f, guard] = sim.state.fighters;
    f.facing = facing;
    f.state = 'attack';
    guard.x = f.x + facing * px(105);
    guard.state = 'block_stand';
    for (const [id, index, segment] of [['st_c', 1, 1], ['sp_daifunka', 3, 1], ['sp_daifunka_ren', 3, 1],
      ['sp_daifunka_ren', 4, 2], ['sp_daifunka_ren', 7, 3]] as const) {
      const reach = new PunchReach(), pose = { anim: id, index };
      f.moveId = id; f.hitMask = 0;
      const draw = () => reach.select('akainu', f, pose, art, segment);
      expect(draw()).toBe(pose);
      expect(prioritizeSilhouette(guard, f)).toBe(false);
      for (const kind of ['block', 'hit', 'armor'] as const) for (let distance = 20; distance <= 197; distance++) {
        f.moveInstance++;
        expect(draw()).toBe(pose);
        const hit: HitEvent = { frame: 14, attacker: 0, defender: 1, moveId: id, kind,
          x: f.x + facing * px(distance), y: px(-70), projectile: false, damage: 100, comboHits: 1,
          comboDamage: 100, counter: false };
        f.hitMask = 1 << segment;
        reach.observe(hit, f, segment);
        expect(prioritizeSilhouette(guard, f)).toBe(true);
        expect(reach.select('akainu', f, pose, art, segment + 1)).toBe(pose);
        const actual = draw();
        if (distance <= 96) expect(actual.index).toBe(distance > 51 ? 2 : id === 'st_c' ? 3 : id === 'sp_daifunka' ? 4 : 5);
        if (distance > 96 && distance <= 138) expect(actual).toEqual({ anim: 'sp_daifunka', index: 6 });
        if (distance > 138) expect(actual).toBe(pose);
        expect(art.attachments['akainu/' + actual.anim + '/' + actual.index]).toBeDefined();
        reach.clear();
        expect(draw()).toBe(pose);
      }
    }
  });
  it('has one additive page with immutable roots and no replacement of a source pose', () => {
    expect(hash(bytes)).toBe(contact.runtime);
    const wire = readFileSync('public/' + contact.file);
    expect(hash(wire)).toBe(contact.sha256);
    expect(wire.length).toBe(contact.bytes);
    expect(Object.keys(contact.frames).sort()).toEqual(Object.keys(contact.attachments).sort());
    expect(Object.keys(contact.frames)).toHaveLength(18);
    for (const [name, { frame }] of Object.entries(contact.frames)) {
      expect(runtime.attachments[name]).toBeUndefined();
      const pose = art.attachments[name]!;
      const source = name.startsWith('luffy/sp_gatling/') ? 'luffy/sp_gatling/' + (Number(name.split('/')[2]) < 12 ? 1 : 3)
        : Object.keys(contact.anchors).find(n => n.split('/')[1] === name.split('/')[1])!;
      const original = runtime.attachments[source]!;
      expect(pose.root).toEqual(original.root);
      expect(pose.sockets.shoulder).toEqual(original.sockets.shoulder);
      expect(pose.sockets.sole_back).toEqual(original.sockets.sole_back);
      expect(pose.sockets.palm!.x).toBeLessThan(original.sockets.palm!.x);
      expect(pose.size).toEqual({ width: frame.w, height: frame.h });
      expect(frame.x).toBeGreaterThanOrEqual(2); expect(frame.y).toBeGreaterThanOrEqual(2);
      expect(frame.x + frame.w + 2).toBeLessThanOrEqual(contact.width);
      expect(frame.y + frame.h + 2).toBeLessThanOrEqual(contact.height);
    }
  });

  const ranges = [
    ['sp_gigant_pistol', 1, 1, 2, [110, 4], [180, 5], 245],
    ['sp_bazooka', 1, 1, 2, [98, 4], [128, 5], 160],
    ['ult_red_hawk', 2, 2, 1, [110, 4], [160, 5], 202],
    ['sp_rifle', 1, 1, 3, [96, 5], [128, 6], 158],
  ] as const;
  it('keeps the volley hand within ten pixels from 61 through 148, without affecting recovery or misses', () => {
    const sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0 });
    const f = sim.state.fighters[0];
    f.facing = 1; f.state = 'attack'; f.hitMask = 2; f.moveInstance = 7;
    for (const anim of ['sp_gatling', 'sp_storm']) for (const index of [1, 3, 4]) {
      const reach = new PunchReach(), original = { anim, index };
      f.moveId = anim;
      for (let d = 61; d <= 148; d++) {
        const contact: HitEvent = { frame: 18, attacker: 0, defender: 1, moveId: anim, kind: 'hit',
          x: f.x + px(d), y: px(-62), projectile: false, damage: 27, comboHits: 1, comboDamage: 27, counter: false };
        reach.observe(contact, f, 1);
        const next = reach.select('luffy', f, original, art, 1);
        const shape = art.attachments[`luffy/${next.anim}/${next.index}`]!;
        const point = shape.sockets.palm ?? shape.sockets.fist!;
        expect(Math.abs((point.x - shape.root.x) / 4 - d)).toBeLessThan(10);
        expect(reach.select('luffy', f, original, art, 2)).toBe(original);
        expect(reach.select('luffy', f, original, art, null)).toBe(original);
        reach.clear();
        expect(reach.select('luffy', f, original, art, 1)).toBe(original);
      }
    }
  });
  for (const [id, index, segment, near, short, medium, far] of ranges) {
    it.each([1, -1] as const)(id + ' preserves misses and picks mirrored authored contact bands, facing %i', facing => {
      const sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0 });
      const f = sim.state.fighters[0];
      f.facing = facing; f.state = 'attack'; f.moveId = id; f.hitMask = 1 << segment; f.moveInstance = 7;
      const reach = new PunchReach(), original = { anim: id, index };
      const draw = () => reach.select('luffy', f, original, art, segment);
      expect(draw()).toBe(original);
      for (const [distance, expected] of [[34, near], short, medium, [far, index]] as const) {
        const hit: HitEvent = { frame: 10, attacker: 0, defender: 1, moveId: id, kind: 'hit', x: f.x + facing * px(distance),
          y: px(-60), projectile: false, damage: 100, comboHits: 1, comboDamage: 100, counter: false };
        reach.observe(hit, f, segment);
        expect(draw().index).toBe(expected);
        expect(reach.select('luffy', f, original, art, segment + 1)).toBe(original);
        expect(reach.select('luffy', f, original, art, null)).toBe(original);
        f.moveInstance++;
        expect(draw()).toBe(original);
      }
    });
  }
});
