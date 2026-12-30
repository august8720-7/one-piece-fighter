import { describe, expect, it } from 'vitest';
import { crewReleaseCues } from '../../src/audio/rosterSfx1004';
import type { FightAudioEvent } from '../../src/audio/audioTypes';

describe('crew weapon and power effects', () => {
  const sounds = new Set(['sfx.crew.gaban.sp_axe_hook.throw', 'sfx.crew.gaban.sp_four_axes.swing',
    'sfx.crew.beckman.ult_covering_fire.projectile_spawn']);
  const has = (id: string) => sounds.has(id);
  const axe: FightAudioEvent = { characterId: 'gaban', moveId: 'sp_four_axes', phase: 'swing', player: 0 };
  it('keeps actual dialogue separate from the action sound', () => {
    const line = { id: 'voice.gaban.sp_four_axes', player: 0 as const };
    expect(crewReleaseCues({...axe, phase: 'start'}, [{id:'special'},line],has)).toEqual([line]);
    expect(crewReleaseCues(axe,[{id:'whoosh'}],has)).toEqual([{id:'sfx.crew.gaban.sp_four_axes.swing',player:0}]);
    expect(crewReleaseCues(axe,[{id:'whoosh'}],()=>false)).toEqual([{id:'whoosh'}]);
  });
  it('plays a hook sound only on an actual connected grappling event', () => {
    const hook = {...axe,moveId:'sp_axe_hook'};
    expect(crewReleaseCues(hook,[],has)).toEqual([]);
    expect(crewReleaseCues({...hook,phase:'throw'},[{id:'throw'}],has)).toEqual([
      {id:'throw'}, {id:'sfx.crew.gaban.sp_axe_hook.throw',player:0},
    ]);
  });
  it('waits for actual projectiles, retaining their material independently of the owner', () => {
    const shot = {...axe,characterId:'beckman',moveId:'ult_covering_fire'};
    expect(crewReleaseCues(shot,[{id:'whoosh'}],has)).toEqual([]);
    expect(crewReleaseCues({...shot,phase:'projectile_spawn',player:1,characterId:'rayleigh',materialCharacterId:'beckman'},
      [{id:'whoosh'}],has)).toEqual([{id:'sfx.crew.beckman.ult_covering_fire.projectile_spawn',player:1}]);
    expect(crewReleaseCues({...shot,phase:'projectile_end'},[],has)).toEqual([]);
    expect(crewReleaseCues({...shot,phase:'hit'},[{id:'hit_heavy'}],has)).toEqual([{id:'hit_heavy'}]);
  });
});
