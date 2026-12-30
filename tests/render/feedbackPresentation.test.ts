import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { Btn, FightSim, SUBPIXEL, px, type HitEvent } from '../../src/core';
import { akainuDef } from '../../src/characters/akainu/def';
import { luffyDef } from '../../src/characters/luffy/def';
import type { AnimTable, CharacterPresentation } from '../../src/render/animations';
import { ImpactFeel, PRIM_BUDGET } from '../../src/render/fx/impactFeel';

const prefs = vi.hoisted(() => ({ reduced: false }));
vi.mock('phaser', () => ({ default: { GameObjects: { Text: class {} }, Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } } } }));
vi.mock('../../src/render/motionPrefs', () => ({ reducedMotion: () => prefs.reduced }));
import { Afterimages } from '../../src/render/fx/Afterimages';
import { ImpactLayer, ownsSwing } from '../../src/render/fx/ImpactLayer';
import { FighterView } from '../../src/render/FighterView';
import { fitFightFraming, punchFraming } from '../../src/render/fightFraming';
import { comboBeat, comboTier } from '../../src/render/hud/comboBeat';
import { Hud } from '../../src/render/hud/Hud';

beforeEach(() => { prefs.reduced = false; });

class Ghost {
  x = 0; y = 0; originX = 0.5; originY = 1; scale = 1; flipX = false; visible = false; alpha = 1; tint: number | null = null;
  key = ''; name = '';
  frame = { customPivot: true, pivotX: 0.4, pivotY: 0.9 };
  setTexture(key: string, name: string) { this.key = key; this.name = name; return this; }
  setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; }
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  setFlipX(value: boolean) { this.flipX = value; return this; }
  setScale(value: number) { this.scale = value; return this; }
  setVisible(value: boolean) { this.visible = value; return this; }
  setAlpha(value: number) { this.alpha = value; return this; }
  setDepth() { return this; }
  clearTint() { this.tint = null; return this; }
  setTint(value: number) { this.tint = value; return this; }
}
function ghosts(missing: string[] = []) {
  const sprites: Ghost[] = [];
  const graphic: object = new Proxy({}, { get: () => () => graphic });
  const scene = {
    add: { graphics: () => graphic, sprite: () => { const sprite = new Ghost(); sprites.push(sprite); return sprite; } },
    textures: { exists: () => true, get: () => ({ has: (frame: string) => !missing.includes(frame) }) },
  } as unknown as Phaser.Scene;
  return { after: new Afterimages(scene), sprites };
}
const pose = (frame: string, x = 100) => ({ key: 'page', frame, x, y: 300.5, originX: 0.37, originY: 0.96, flipX: true, scale: 0.5 });

describe('afterimage budget', () => {
  it('never shows or creates more than eight ghost sprites, whatever mix of trails asks for them', () => {
    const { after, sprites } = ghosts();
    for (let i = 0; i < 30; i++) {
      if (i % 3 === 0) after.spawnPose(pose(`luffy/st_c/${i}`), 3, 0.26);
      else after.spawnSprite('page', `luffy/hit_air/${i}`, i, 200, false, 0xe63946, 1, i % 2 ? 8 : 5, 0.4);
      if (i % 4 === 0) after.tick();
      expect(after.active).toBeLessThanOrEqual(Afterimages.SPRITE_CAP);
      expect(sprites.filter(sprite => sprite.visible).length).toBeLessThanOrEqual(8);
    }
    expect(Afterimages.SPRITE_CAP).toBe(8);
    expect(sprites).toHaveLength(8);
  });

  it('reuses an expired ghost before creating one and recycles the one closest to gone when full', () => {
    const { after, sprites } = ghosts();
    after.spawnPose(pose('a'), 2, 0.26);
    after.tick(); after.tick();
    expect(sprites[0]!.visible).toBe(false);
    after.spawnPose(pose('b'), 3, 0.26);
    expect(sprites).toHaveLength(1);
    for (let i = 0; i < 7; i++) after.spawnPose(pose(`long${i}`), 8, 0.26);
    expect(sprites).toHaveLength(8);
    after.spawnPose(pose('newest'), 8, 0.26);
    // The 3-frame ghost was the nearest to expiry, so it is the one replaced.
    expect(sprites[0]!.name).toBe('newest');
    expect(sprites.slice(1).map(sprite => sprite.name)).toEqual([0, 1, 2, 3, 4, 5, 6].map(i => `long${i}`));
  });

  it('places a pose ghost exactly where the drawing was, unscaled and unrotated, and fades it on logic ticks only', () => {
    const { after, sprites } = ghosts();
    after.spawnPose(pose('luffy/st_c/0', 123.25), 3, 0.26);
    const ghost = sprites[0]!;
    expect(ghost).toMatchObject({ key: 'page', name: 'luffy/st_c/0', x: 123.25, y: 300.5, originX: 0.37, originY: 0.96, flipX: true, scale: 0.5, visible: true, alpha: 0.26, tint: null });
    for (let render = 0; render < 20; render++) after.draw();
    expect(ghost.alpha).toBe(0.26);
    after.tick();
    expect(ghost.alpha).toBeCloseTo(0.26 * 2 / 3);
    after.shiftCamera(-12);
    expect(ghost.x).toBe(111.25);
    after.tick(); after.tick();
    expect(ghost.visible).toBe(false); expect(after.active).toBe(0);
    // The older knockback trail keeps its own atlas pivot, rounding, life and tint.
    after.spawnSprite('page', 'luffy/hit_air/0', 400.4, 300.6, false, 0xe63946, 0.8);
    expect(ghost).toMatchObject({ x: 400, y: 301, originX: 0.4, originY: 0.9, scale: 0.8, alpha: 0.4, tint: 0xe63946 });
  });

  it('leaves no ghost for a missing frame, a zero life or reduced motion', () => {
    const { after, sprites } = ghosts(['gone']);
    after.spawnPose(pose('gone'), 3, 0.26);
    after.spawnSprite('page', 'gone', 0, 0, false);
    after.spawnPose(pose('ok'), 0, 0.26);
    prefs.reduced = true;
    after.spawnPose(pose('ok'), 3, 0.26);
    after.spawnSprite('page', 'ok', 0, 0, false);
    after.spawnBox(0, 0, 10, 10, 0xffffff);
    expect(sprites).toHaveLength(0); expect(after.active).toBe(0);
    expect((Reflect.get(after, 'boxes') as { alive: boolean }[]).some(box => box.alive)).toBe(false);
  });
});

class Body {
  x = 0; y = 0; scaleX = 1; scaleY = 1; flipX = false; visible = false; originX = 0.5; originY = 1; name = '';
  frame = { customPivot: false, pivotX: 0.5, pivotY: 1, name: '' };
  texture = { customData: { meta: { style: 'anime' } }, has: () => true, setFilter: () => undefined };
  setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; }
  setDepth() { return this; }
  setVisible(value: boolean) { this.visible = value; return this; }
  setFrame(name: string) { this.name = name; this.frame.name = name; return this; }
  setTexture() { return this; }
  setScale(value: number) { this.scaleX = value; this.scaleY = value; return this; }
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  setFlipX(value: boolean) { this.flipX = value; return this; }
  setAlpha() { return this; }
  clearTint() { return this; }
  setTint() { return this; }
}
function viewRig() {
  const anims: AnimTable = {
    idle: { frames: 1, fps: 60, loop: true, exposures: [{ frame: 0, ticks: 8 }] },
    st_a: { frames: 3, fps: 60, loop: false, exposures: [{ frame: 0, ticks: 4 }, { frame: 1, ticks: 3 }, { frame: 2, ticks: 7 }] },
  };
  const geometry = { size: { width: 100, height: 200 }, root: { x: 40, y: 190 }, sockets: { wrist: { x: 90, y: 60 } } };
  const art: CharacterPresentation = { style: 'anime', continuous: true,
    attachments: Object.fromEntries(['idle/0', 'st_a/0', 'st_a/1', 'st_a/2'].map(name => [`luffy/${name}`, geometry])) };
  const body = new Body();
  const view = new FighterView({ add: { sprite: () => body } } as unknown as Phaser.Scene, 'page', 'luffy', anims, art);
  const sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0, roundTime: -1 });
  return { view, body, sim, f: sim.state.fighters[0] };
}

describe('FighterView frame changes and display nudge', () => {
  it('reports the outgoing drawing once per frame change, with the pose it was really shown in', () => {
    const { view, sim, f } = viewRig();
    expect(view.update(sim, f, 200, 400, null, 1, undefined, 0.5)).toBe(true);
    expect(view.takeSwap()).toBeNull();
    view.update(sim, f, 201, 400, null, 1, undefined, 0.5);
    expect(view.takeSwap()).toBeNull();
    f.state = 'attack'; f.moveId = 'st_a'; f.stateFrame = 0;
    view.update(sim, f, 230, 399, null, 1, undefined, 0.5);
    expect(view.takeSwap()).toEqual({ key: 'page', frame: 'luffy/idle/0', x: 201, y: 400, originX: 0.4, originY: 0.95, flipX: false, scale: 0.5, from: 'idle', to: 'st_a', acting: true });
    expect(view.takeSwap()).toBeNull();
    f.stateFrame = 4;
    view.update(sim, f, 230, 399, null, 1, undefined, 0.5);
    expect(view.takeSwap()).toMatchObject({ frame: 'luffy/st_a/0', x: 230, from: 'st_a', to: 'st_a', acting: true });
    // Many rendered frames inside one drawing produce nothing further.
    for (let render = 0; render < 5; render++) view.update(sim, f, 230, 399, null, 1, undefined, 0.5);
    expect(view.takeSwap()).toBeNull();
    f.stateFrame = 7;
    view.update(sim, f, 230, 399, null, 1, undefined, 0.5);
    view.hide();
    expect(view.takeSwap()).toBeNull();
    view.update(sim, f, 230, 399, null, 1, undefined, 0.5);
    expect(view.takeSwap()).toBeNull();
  });

  it('shifts only the picture: the sprite and its sockets move, the framing bounds and the next ghost do not', () => {
    const { view, body, sim, f } = viewRig();
    view.update(sim, f, 200, 400, null, 1, undefined, 1);
    const steady = { bounds: view.cameraBounds(), socket: view.socket('wrist') };
    view.update(sim, f, 200, 400, null, 1, undefined, 1, 3);
    expect(body.x).toBe(203); expect(body.y).toBe(400);
    expect(body.scaleX).toBe(1); expect(body.originX).toBe(0.4);
    expect(view.cameraBounds()).toEqual(steady.bounds);
    expect(view.socket('wrist')).toEqual({ x: steady.socket!.x + 3, y: steady.socket!.y });
    f.state = 'attack'; f.moveId = 'st_a'; f.stateFrame = 0;
    view.update(sim, f, 200, 400, null, 1, undefined, 1, -3);
    expect(view.takeSwap()).toMatchObject({ frame: 'luffy/idle/0', x: 200 });
    expect(body.x).toBe(197);
    expect(JSON.stringify(sim.state.fighters[0].x)).toBe(JSON.stringify(new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0 }).state.fighters[0].x));
  });
});

describe('push-in framing', () => {
  const view = { width: 960, groundY: 460, top: 76, sideMargin: 24 };
  const centred = { left: 330, right: 630, top: 250, bottom: 460 };

  it('leans toward the contact, keeps the foot line and the contact point still, and returns the same framing at rest', () => {
    const framing = fitFightFraming(centred, view);
    expect(punchFraming(framing, 1, 480, view, centred)).toBe(framing);
    expect(punchFraming(framing, 0.9, 480, view, centred)).toBe(framing);
    const pushed = punchFraming(framing, 1.03, 520, view, centred);
    expect(pushed.zoom).toBeCloseTo(1.03);
    expect(view.groundY * pushed.zoom + pushed.offsetY).toBeCloseTo(view.groundY);
    expect(520 * pushed.zoom + pushed.offsetX).toBeCloseTo(520 * framing.zoom + framing.offsetX);
    expect(punchFraming(framing, 1.03, 520, view, null).zoom).toBeCloseTo(1.03);
    // The stored framing is untouched, so the ordinary easing continues from it.
    expect(framing).toEqual(fitFightFraming(centred, view));
  });

  it('gives way before fitted artwork would leave the screen or climb under the HUD', () => {
    const wide = { left: -120, right: 1110, top: 100, bottom: 460 }, fitted = fitFightFraming(wide, view);
    const pushed = punchFraming(fitted, 1.07, 480, view, wide);
    expect(pushed.zoom).toBeLessThan(fitted.zoom * 1.07);
    expect(wide.left * pushed.zoom + pushed.offsetX).toBeGreaterThanOrEqual(-1e-6);
    expect(wide.right * pushed.zoom + pushed.offsetX).toBeLessThanOrEqual(view.width + 1e-6);
    const edge = { left: 0, right: 300, top: 250, bottom: 460 }, atEdge = fitFightFraming(edge, view);
    for (const focus of [0, 150, 300, 900]) {
      const next = punchFraming(atEdge, 1.04, focus, view, edge);
      expect(edge.left * next.zoom + next.offsetX).toBeGreaterThanOrEqual(-1e-6);
      expect(next.zoom).toBeLessThanOrEqual(atEdge.zoom * 1.04 + 1e-9);
    }
    const tall = { left: 300, right: 660, top: -100, bottom: 460 }, high = fitFightFraming(tall, view);
    expect(punchFraming(high, 1.04, 480, view, tall)).toBe(high);
  });
});

describe('ground and foreground Graphics sharing one budget', () => {
  function layer() {
    const calls: string[] = [];
    const graphic: object = new Proxy({}, { get: (_, key) => (...args: unknown[]) => { calls.push(`${String(key)}:${args.length}`); return graphic; } });
    const world = { add: vi.fn() };
    const scene = { add: { graphics: () => graphic } } as unknown as Phaser.Scene;
    return { impact: new ImpactLayer(scene, world as unknown as Phaser.GameObjects.Container), calls, world };
  }
  const screen = (v: number) => v / SUBPIXEL * 2;
  const acting = (motion: number[], ticks: number) => {
    const sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0, roundTime: -1 });
    sim.state.fighters[0].x = px(-200); sim.state.fighters[1].x = px(200);
    for (let tick = 0; tick < ticks; tick++) sim.step({ p1: motion[tick] ?? 0, p2: 0 });
    return sim;
  };
  const shapes = (calls: string[]) => calls.filter(call => /^(fillCircle|strokeCircle|lineBetween|fillTriangle|strokePath):/.test(call)).length;

  it('paints contact marks and a generic swing trail with a separate floor layer, one draw call per primitive, inside the budget', () => {
    const { impact, calls, world } = layer(), feel = new ImpactFeel();
    expect(world.add).toHaveBeenCalledTimes(2);
    const sim = acting([Btn.C], 10);
    expect(sim.currentFrame(sim.state.fighters[0])?.hitboxes).toBeTruthy();
    impact.draw(feel, sim, screen, screen, false);
    const trailOnly = impact.painted;
    expect(trailOnly).toBeGreaterThan(0);
    expect(shapes(calls)).toBe(trailOnly);
    for (let i = 0; i < 12; i++) feel.ko(px(i * 8), px(-60), 1, 0xff8f7d, i, false);
    calls.length = 0;
    impact.draw(feel, sim, screen, screen, false);
    expect(impact.painted).toBe(PRIM_BUDGET);
    expect(shapes(calls)).toBe(PRIM_BUDGET);
    expect(calls.filter(call => call.startsWith('clear')).length).toBe(2);
  });

  it('leaves moves with their own authored effect alone, and drops trails entirely in reduced motion', () => {
    expect(ownsSwing('luffy', 'sp_gatling')).toBe(true);
    expect(ownsSwing('akainu', 'sp_daifunka')).toBe(true);
    expect(ownsSwing('sanji', 'sp_diable_combo')).toBe(true);
    expect(ownsSwing('sanji', 'ult_ifrit_finale')).toBe(true);
    for (const [id, move] of [['luffy', 'st_c'], ['luffy', 'cd'], ['sanji', 'st_d'], ['sanji', 'sp_neck_kick'], ['akainu', 'cr_c']] as const) expect(ownsSwing(id, move)).toBe(false);
    const gatling = acting([Btn.Down, Btn.Down | Btn.Right, Btn.Right | Btn.A], 12);
    expect(gatling.state.fighters[0].moveId).toBe('sp_gatling');
    expect(gatling.currentFrame(gatling.state.fighters[0])?.hitboxes).toBeTruthy();
    const { impact } = layer(), feel = new ImpactFeel();
    impact.draw(feel, gatling, screen, screen, false);
    expect(impact.painted).toBe(0);
    const normal = acting([Btn.C], 10);
    impact.draw(feel, normal, screen, screen, true);
    expect(impact.painted).toBe(0);
    impact.draw(feel, normal, screen, screen, false);
    expect(impact.painted).toBeGreaterThan(0);
  });
});

describe('combo counter rhythm', () => {
  it('steps up at 3, 6 and 10 hits, with a larger resting size and a different colour each time', () => {
    expect([1, 2, 3, 5, 6, 9, 10, 25].map(comboTier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const resting = [2, 3, 6, 10].map(hits => comboBeat(hits, 99, false));
    for (let i = 1; i < resting.length; i++) expect(resting[i]!.scale).toBeGreaterThan(resting[i - 1]!.scale);
    expect(new Set(resting.map(beat => beat.color)).size).toBe(4);
    expect(resting.map(beat => beat.mark)).toEqual(['', '', '！', '！']);
  });

  it('jumps on the beat, settles within nine logic frames, and holds still in reduced motion', () => {
    for (const hits of [2, 4, 7, 12]) {
      const rest = comboBeat(hits, 99, false).scale;
      const sizes = Array.from({ length: 12 }, (_, age) => comboBeat(hits, age, false).scale);
      expect(sizes[0]).toBeGreaterThan(rest * 1.2);
      expect(sizes[0]).toBeLessThan(1.8);
      for (let age = 1; age < sizes.length; age++) expect(sizes[age]!).toBeLessThanOrEqual(sizes[age - 1]!);
      expect(sizes[9]).toBe(rest);
      expect(comboBeat(hits, 0, true).scale).toBe(rest);
      expect(comboBeat(hits, 0, true).color).toBe(comboBeat(hits, 0, false).color);
    }
    expect(comboBeat(12, 0, false).scale - comboBeat(12, 99, false).scale).toBeGreaterThan(comboBeat(2, 0, false).scale - comboBeat(2, 99, false).scale);
  });

  it('the HUD pulses only when the count rises, on logic frames, and restarts after the display expires', () => {
    const texts: Record<string, unknown>[] = [], children: object[] = [];
    const node = (kind: string, label = '') => {
      const record: Record<string, unknown> = { kind, text: label, width: 50, height: 20, depth: 0, scale: 1, visible: true, style: { color: '' } };
      const proxy: object = new Proxy(record, { get: (target, key) => {
        if (typeof key === 'string' && key in target) return target[key];
        return (...args: unknown[]) => {
          if (key === 'setText') target.text = args[0];
          if (key === 'setScale') target.scale = args[0];
          if (key === 'setVisible') target.visible = args[0];
          if (key === 'setColor') (target.style as { color: unknown }).color = args[0];
          return proxy;
        };
      } });
      children.push(proxy);
      if (kind === 'text') texts.push(record);
      return proxy;
    };
    const scene = { children: { list: children }, add: { graphics: () => node('graphics'), text: (_x: number, _y: number, label: string) => node('text', label),
      rectangle: () => node('rectangle'), image: () => node('image'), container: () => node('container') } } as unknown as Phaser.Scene;
    const hud = new Hud(scene, ['路飞', '赤犬']), sim = new FightSim({ p1: luffyDef, p2: akainuDef, introFrames: 0, roundTime: -1 });
    const combo = () => texts.find(text => String(text.text).includes('连击') && text.visible === true);
    const hit = (comboHits: number): HitEvent => ({ frame: 0, kind: 'hit', attacker: 0, defender: 1, moveId: 'st_a', damage: 30, counter: false,
      comboHits, comboDamage: comboHits * 30, projectile: false, x: 0, y: 0 });
    const step = (events: HitEvent[] = []) => { hud.onEvents(events, 1); hud.draw(sim.state); };
    step([hit(1)]);
    expect(combo()).toBeUndefined();
    step([hit(2)]);
    const first = combo()!;
    expect(first.text).toBe('2 连击\n60 伤害');
    const peak = Number(first.scale);
    expect(peak).toBeGreaterThan(1.2);
    for (let render = 0; render < 10; render++) hud.draw(sim.state);
    expect(Number(first.scale)).toBe(peak);
    step(); step();
    expect(Number(first.scale)).toBeLessThan(peak);
    // A blocked or repeated count does not restart the pulse.
    step([{ ...hit(2), kind: 'block' }]);
    const settling = Number(first.scale);
    expect(settling).toBeLessThan(peak);
    step([hit(3)]);
    expect(Number(first.scale)).toBeGreaterThan(peak);
    expect(first.text).toBe('3 连击\n90 伤害');
    const builtColor = (first.style as { color: string }).color;
    step([hit(4)]);
    expect(Number(first.scale)).toBeCloseTo(comboBeat(4, 0, false, true).scale);
    expect(Number(first.scale)).toBeLessThan(comboBeat(4, 0, false).scale);
    for (let hits = 5; hits <= 10; hits++) step([hit(hits)]);
    expect(Number(first.scale)).toBeCloseTo(comboBeat(10, 0, false).scale);
    expect(Number(first.scale)).toBeLessThan(1.65);
    expect(comboBeat(0, 0, false).scale).toBe(1);
    expect(first.text).toBe('10 连击！\n300 伤害');
    expect((first.style as { color: string }).color).not.toBe(builtColor);
    for (let tick = 0; tick < 95; tick++) step();
    expect(combo()).toBeUndefined();
    step([hit(1)]); step([hit(2)]);
    expect(Number(combo()!.scale)).toBeCloseTo(peak);
    hud.reset();
    step();
    expect(combo()).toBeUndefined();
  });
});
