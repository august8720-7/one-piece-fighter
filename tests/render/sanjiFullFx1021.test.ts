import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { sanjiDef } from '../../src/characters/sanji/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { labubuDef } from '../../src/characters/labubu/def';
import { zoroDef } from '../../src/characters/zoro/def';
import { sanjiFullFxIssues1021, SANJI_FULL_FX_CONTRACT1021 } from '../../src/render/fx/sanjiFullFx1021';
import { evaluateAnimeEntry } from '../../src/render/anime/entryGate';
import type { AnimeRuntimeManifest } from '../../src/render/animations';

const runtime = (id: string) => JSON.parse(readFileSync(`public/assets/characters/${id}/anime/runtime.json`, 'utf8')) as AnimeRuntimeManifest;
const art = (id: string, value = runtime(id)) => ({ key: `${id}-actual-local`, runtime: value });
const full = { art: 'anime', scope: 'full', quality: 'high' } as const;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('explicit Sanji DEV full program-material contract1021', () => {
  it('checks all nine actual moves and every real V/X/C active shoe frame using the current local runtime', () => {
    expect(SANJI_FULL_FX_CONTRACT1021.map(item => item.moveId)).toEqual(sanjiDef.skillSlots);
    expect(sanjiFullFxIssues1021(sanjiDef, runtime('sanji'))).toEqual([]);
    const gate = evaluateAnimeEntry(full, [sanjiDef, luffyDef], { sanji: art('sanji'), luffy: art('luffy') }, {}, 'cpu');
    expect(gate, JSON.stringify(gate)).toMatchObject({ ok: true, scope: 'full', issues: [] });
  });

  it('keeps missing actual foot points, missing bodies and new undeclared skills/projectiles blocking', () => {
    const feet = runtime('sanji');
    delete feet.attachments['sanji/sp_hell_spin/1']!.sockets.attack_foot_tip;
    expect(sanjiFullFxIssues1021(sanjiDef, feet).join(' ')).toContain('真实脚点');
    expect(evaluateAnimeEntry(full, [sanjiDef, luffyDef], { sanji: art('sanji', feet), luffy: art('luffy') }, {}, 'cpu').ok).toBe(false);
    const body = runtime('sanji'); delete body.anims.sp_neck_kick;
    expect(sanjiFullFxIssues1021(sanjiDef, body).join(' ')).toContain('真实技能身体');
    expect(sanjiFullFxIssues1021({ ...sanjiDef, skillSlots: [...sanjiDef.skillSlots!.slice(0, 8), 'not_registered'] }, runtime('sanji')).join(' ')).toContain('合同');
    const projectile = zoroDef.moves.find(move => move.projectiles?.length)!.projectiles![0]!;
    const changed = { ...sanjiDef, moves: sanjiDef.moves.map(move => move.id === 'sp_neck_kick' ? { ...move, projectiles: [projectile] } : move) };
    expect(sanjiFullFxIssues1021(changed, runtime('sanji')).join(' ')).toContain('未登记新增projectile');
  });

  it('still blocks required conditional held reactions for the selected opponent', () => {
    const missing = runtime('sanji'); delete missing.anims.held_leg_flip;
    const gate = evaluateAnimeEntry(full, [sanjiDef, labubuDef], { sanji: art('sanji', missing), labubu: art('labubu') }, {}, 'cpu');
    expect(gate.ok).toBe(false); expect(gate.issues.join(' ')).toContain('held_leg_flip');
  });

  it('declares accepted Sanji program assets and still requires the actual common pack and opponent assets', async () => {
    vi.stubEnv('DEV', true); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929&p1=sanji&p2=luffy' } }); vi.resetModules();
    const { presentationResources, CHARACTER_RESOURCE_PLANS } = await import('../../src/render/resourcePlan');
    const { releasedPcRosterIds } = await import('../../src/characters/rosterAvailability1004');
    const plan = presentationResources('fight', ['sanji', 'luffy']);
    expect(plan.unknownCharacterIds).toEqual([]);
    expect(CHARACTER_RESOURCE_PLANS.sanji?.presentation).toEqual([]);
    expect(plan.resources.map(item => item.key)).toEqual(expect.arrayContaining(['marineford-backdrop', 'marineford-floor', 'fx-common', 'fx-luffy']));
    expect(plan.resources.find(item => item.key === 'fx-common')?.frames).toEqual(expect.arrayContaining(['impact', 'rebound', 'smoke']));
    expect(plan.resources.some(item => item.key === 'fx-sanji')).toBe(false);
    // Zoro has its own explicit full material contract from1023; Kizaru remains incomplete.
    expect(presentationResources('fight', ['zoro', 'kizaru']).unknownCharacterIds).toEqual(['kizaru']);
    expect(releasedPcRosterIds()).toContain('sanji');
  });

  it('keeps accepted Sanji available in release while incomplete Zoro remains unavailable', async () => {
    vi.stubEnv('DEV', false); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929&p1=sanji' } }); vi.resetModules();
    const { presentationResources, CHARACTER_RESOURCE_PLANS } = await import('../../src/render/resourcePlan');
    expect(CHARACTER_RESOURCE_PLANS.sanji?.presentation).toEqual([]);
    expect(presentationResources('fight', ['sanji']).unknownCharacterIds).toEqual([]);
    expect(presentationResources('fight', ['zoro']).unknownCharacterIds).toEqual(['zoro']);
  });
});
