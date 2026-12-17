import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { zoroDef } from '../../src/characters/zoro/def';
import { luffyDef } from '../../src/characters/luffy/def';
import { labubuDef } from '../../src/characters/labubu/def';
import { ZORO_FULL_FX_CONTRACT1023, zoroFullFxIssues1023 } from '../../src/render/fx/zoroFullFx1023';
import { evaluateAnimeEntry } from '../../src/render/anime/entryGate';
import type { AnimeRuntimeManifest } from '../../src/render/animations';

const runtime = (id: string) => JSON.parse(readFileSync(`public/assets/characters/${id}/anime/runtime.json`, 'utf8')) as AnimeRuntimeManifest;
const art = (id: string, value = runtime(id)) => ({ key: `${id}-actual-local`, runtime: value });
const full = { art: 'anime', scope: 'full', quality: 'high' } as const;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Zoro explicit full material contract1023', () => {
  it('accepts current nine real skills with measured projectile and weapon points', () => {
    const before = JSON.stringify(zoroDef);
    expect(ZORO_FULL_FX_CONTRACT1023.map(item => item.moveId)).toEqual(zoroDef.skillSlots);
    expect(zoroFullFxIssues1023(zoroDef, runtime('zoro'))).toEqual([]);
    const gate = evaluateAnimeEntry(full, [zoroDef, luffyDef], { zoro: art('zoro'), luffy: art('luffy') }, {}, 'cpu');
    expect(gate, JSON.stringify(gate)).toMatchObject({ ok: true, issues: [] });
    expect(JSON.stringify(zoroDef)).toBe(before);
  });

  it.each([
    ['sp_pound_slash', 'projectile_emit'],
    ['sp_dragon_twister', 'weapon_tip'],
    ['ult_asura_finale', 'weapon_tip'],
  ])('blocks full entry when %s loses its measured %s', (moveId, socket) => {
    const value = runtime('zoro');
    for (const [key, attachment] of Object.entries(value.attachments)) {
      if (key.startsWith(`zoro/${moveId}/`)) delete attachment.sockets[socket];
    }
    expect(zoroFullFxIssues1023(zoroDef, value).length).toBeGreaterThan(0);
    expect(evaluateAnimeEntry(full, [zoroDef, luffyDef], { zoro: art('zoro', value), luffy: art('luffy') }, {}, 'cpu').ok).toBe(false);
  });

  it('keeps missing bodies, new skills, unregistered projectiles and required held reactions blocking', () => {
    const value = runtime('zoro'); delete value.anims.sp_oni_giri;
    expect(zoroFullFxIssues1023(zoroDef, value).join(' ')).toContain('真实技能身体');
    expect(zoroFullFxIssues1023({ ...zoroDef, skillSlots: ['unregistered'] }, runtime('zoro')).join(' ')).toContain('合同');
    const projectile = zoroDef.moves.find(move => move.projectiles?.length)!.projectiles![0]!;
    const changed = { ...zoroDef, moves: zoroDef.moves.map(move => move.id === 'sp_oni_giri' ? { ...move, projectiles: [projectile] } : move) };
    expect(zoroFullFxIssues1023(changed, runtime('zoro')).join(' ')).toContain('未登记新增projectile');
    const missing = runtime('zoro'); delete missing.anims.held_leg_flip;
    const gate = evaluateAnimeEntry(full, [zoroDef, labubuDef], { zoro: art('zoro', missing), labubu: art('labubu') }, {}, 'cpu');
    expect(gate.ok).toBe(false); expect(gate.issues.join(' ')).toContain('held_leg_flip');
  });

  it('uses common FX in explicit DEV but does not release an incomplete role', async () => {
    vi.stubEnv('DEV', true); vi.stubGlobal('window', { location: { search: '?rosterPreview=0929' } }); vi.resetModules();
    const preview = await import('../../src/render/resourcePlan');
    const plan = preview.presentationResources('fight', ['zoro', 'luffy']);
    expect(plan.unknownCharacterIds).toEqual([]);
    expect(plan.resources.map(item => item.key)).toEqual(expect.arrayContaining(['fx-common', 'fx-luffy']));
    expect(plan.resources.some(item => item.key === 'fx-zoro')).toBe(false);
    vi.stubEnv('DEV', false); vi.resetModules();
    const release = await import('../../src/render/resourcePlan');
    expect(release.presentationResources('fight', ['zoro']).unknownCharacterIds).toEqual(['zoro']);
  });
});
