import { Btn, SKILL_BUTTONS, type ControlMode, type Facing, type FighterDef, type FightSim } from '@core/index';
import type { KeyBinding } from '@input/keymap';
import { CREW_EDITION, CREW_PLAYABLE } from '../../characters/crewEdition';
import crewAdvanced from './crewAdvanced1230.json';
import crewDrills from './crewDrills1230.json';
import { roleChoiceCommand } from './rolePlaystyles';
import { RolePracticeSession, practicesFor, type RolePracticeDef } from './rolePractice';

/** Optional live drills. IDs stay separate from the three persisted introductory objectives. */
export interface ComboDrill extends RolePracticeDef {
  follow: string;
  hits: number;
  tactic: string;
  /** Training-only opening meter, spent through the normal simulation. */
  meter?: 100 | 300;
  followProjectile?: boolean;
}

const combos: readonly ComboDrill[] = [
  ...(CREW_EDITION ? (crewDrills as ComboDrill[]).filter(d => CREW_PLAYABLE.includes(d.character)) : []),
  {
    id: 'luffy.combo', character: 'luffy', opponent: 'akainu', script: 'stand', distance: 100,
    title: '伸拳接连打', moveId: 'st_c', follow: 'sp_gatling', hits: 6,
    goal: '松开方向，伸拳打中就接机关枪。等到收拳再按就晚了。',
    failure: '收拳前就要接招。看到拳尖打中时，马上按第二招。',
    tactic: '中距离先伸拳，打中再追，落空就停手。',
  },
  {
    id: 'sanji.combo', character: 'sanji', opponent: 'luffy', script: 'stand', distance: 46,
    title: '脚尖接连踢', moveId: 'st_b', follow: 'sp_mutton_flurry', hits: 4,
    goal: '近身先踢一下，碰到对方就接羊肉连踢，第二招只按一次。',
    failure: '脚尖一碰到对手就接连踢，别等腿收回来。',
    tactic: '贴身用快踢起手，连踢结束后留意对手反击。',
  },
  {
    id: 'akainu.combo', character: 'akainu', opponent: 'luffy', script: 'stand', distance: 57,
    title: '轻拳接重拳', moveId: 'st_a', follow: 'st_c', hits: 2,
    goal: '贴近后松开方向，轻拳打中马上接熔岩拳。',
    failure: '别按前方向。轻拳碰到时立刻按重拳。',
    tactic: '贴身先用轻拳试探，确认打中再接重拳。',
  },
  {
    id: 'aokiji.combo', character: 'aokiji', opponent: 'luffy', script: 'stand', distance: 56,
    title: '轻脚接冰刀', moveId: 'st_b', follow: 'sp_ice_blade', hits: 2,
    goal: '轻脚试探，碰到对手就接冰刀横断。',
    failure: '轻脚命中后就挥刀，不要等腿收回。',
    tactic: '近身时用轻脚截住对手，再用冰刀拉开距离。',
  },
  {
    id: 'shanks.combo', character: 'shanks', opponent: 'luffy', script: 'stand', distance: 60,
    title: '轻拳接双斩', moveId: 'st_a', follow: 'sp_single_arm_cut', hits: 3,
    goal: '轻拳打中立刻接单臂疾斩，第二招只按一次。',
    failure: '拳头一碰到对手就按第二招，两刀会连续挥出。',
    tactic: '先用快拳抢到机会，确认命中后再挥刀。',
  },
  {
    id: 'labubu.combo', character: 'labubu', opponent: 'luffy', script: 'stand', distance: 40,
    title: '重拳接滑冲', moveId: 'st_c', follow: 'sp_low_slide', hits: 2,
    goal: '贴近后松开方向，打中重拳再接贴地滑冲。',
    failure: '按住方向会变成投技。松开方向再出重拳。',
    tactic: '先贴近，用重拳起手，再接下段攻势。',
  },
  {
    id: 'twinkle.combo', character: 'twinkle', opponent: 'luffy', script: 'stand', distance: 52,
    title: '轻拳接星光推推', moveId: 'st_a', follow: 'sp_starlight_push', hits: 2,
    goal: '看准轻拳碰到对手的瞬间，用星光推推把对手推远。',
    failure: '看到轻拳命中就接第二招，别再补一拳。',
    tactic: '用推击拉开距离，再找机会发星弹。',
  },
];

const activeDrills = CREW_EDITION
  ? [...combos.filter(d => CREW_PLAYABLE.includes(d.character)), ...crewAdvanced as ComboDrill[]]
  : combos;
export const comboFor = (id: string) => activeDrills.find(item => item.character === id);
export const drillById = (id: string) => activeDrills.find(item => item.id === id);
export function trainingChoices(id: string): readonly RolePracticeDef[] {
  if (CREW_EDITION && !CREW_PLAYABLE.includes(id)) return [];
  return [...practicesFor(id), ...activeDrills.filter(item => item.character === id)];
}

export function practiceCommand(def: FighterDef, practice: RolePracticeDef, bind: KeyBinding, mode: ControlMode, facing: Facing): string {
  const command = (id: string) => roleChoiceCommand(def, id, bind, mode, facing);
  const drill = drillById(practice.id);
  return drill ? `${command(drill.moveId)}  →  ${command(drill.follow)}` : command(practice.moveId);
}

export function createPractice(practice: RolePracticeDef): RolePracticeSession {
  const drill = drillById(practice.id);
  return drill ? new ComboPractice(drill) : new RolePracticeSession(practice);
}

/** Player inputs remain entirely manual. The dummy holds back from the tick after the opener hits. */
export class ComboPractice extends RolePracticeSession {
  hits = 0;
  damage = 0;
  private followInstance = -1;
  private openerSeen = false;
  private earlyFollow = false;

  constructor(readonly drill: ComboDrill) { super(drill); }

  override reset(sim: FightSim, mirrored = false): void {
    super.reset(sim, mirrored);
    if (CREW_EDITION && this.drill.meter) sim.state.fighters[0].meter = this.drill.meter;
    this.hits = this.damage = 0;
    this.followInstance = -1;
    this.openerSeen = false;
    this.earlyFollow = false;
  }

  override dummyInput(sim: FightSim): number {
    if (this.status !== 'running' || !this.hits) return 0;
    return sim.state.fighters[1].facing === 1 ? Btn.Left : Btn.Right;
  }

  private miss(message: string): void {
    this.status = 'failed';
    this.message = message;
  }

  override observe(sim: FightSim): void {
    if (this.status !== 'running') return;
    this.elapsed++;
    const { fighters: [p1, p2], phase } = sim.state;
    const { moveId, follow, hits, failure, tactic } = this.drill;
    const opener = p1.def.moves.find(move => move.id === moveId);
    const followMove = p1.def.moves.find(move => move.id === follow);
    const pressed = p1.bits & ~p1.prevBits;
    const slot = p1.def.skillSlots?.indexOf(follow) ?? -1;
    const nextButton = slot >= 0 ? SKILL_BUTTONS[slot] ?? 0 : followMove?.input.button ?? 0;
    const early = `第二招太早。先打中${opener?.name ?? '第一招'}，看到命中再接${followMove?.name ?? '第二招'}。`;
    if (!this.hits && (pressed & nextButton) && !(sim.hits.some(h => h.attacker === 0 && h.moveId === moveId))) {
      if (this.openerSeen || (pressed & (opener?.input.button ?? 0))) this.earlyFollow = true;
    }
    if (p1.state === 'attack' || p1.state === 'throw') {
      if (p1.moveId === moveId && !this.hits) this.openerSeen = true;
      else if (!this.hits) {
        if (this.earlyFollow) return this.miss(early);
        const actual = sim.move(p1)?.name ?? '其他招式';
        const stance = opener?.input.stance === 'crouch' ? '保持下蹲' : '松开方向';
        return this.miss(`刚才出了${actual}。${stance}，先用${opener?.name ?? '第一招'}起手。`);
      }
      else if (p1.moveId === follow && this.followInstance === -1) this.followInstance = p1.moveInstance;
      else if (p1.moveId !== moveId && p1.moveId !== follow) return this.miss('接错招了。第一击命中后，按提示的第二招。');
    }
    for (const hit of sim.hits) {
      if (hit.attacker !== 0 || hit.defender !== 1) continue;
      if (hit.kind === 'block') return this.miss('慢了一步，对手已经能防御了。' + failure);
      const projectile = CREW_EDITION && this.hits > 0 && this.drill.followProjectile === true;
      if (hit.kind !== 'hit' || hit.damage <= 0 || hit.projectile !== projectile || hit.moveId !== (this.hits ? follow : moveId)
        || hit.comboHits !== this.hits + 1 || (this.hits > 0 && p1.moveInstance !== this.followInstance)) {
        return this.miss('连段断了。' + failure);
      }
      this.hits = hit.comboHits;
      this.damage = hit.comboDamage;
      this.message = this.hits === 1 ? '打中了！现在接第二招' : `${this.hits} / ${hits} 段   让招式打完`;
      if (this.hits === hits) {
        this.status = 'passed';
        this.message = tactic;
        return;
      }
    }
    if (this.openerSeen && !this.hits && p1.state !== 'attack') return this.miss('第一招打空了。重试时保持开局距离。');
    if (this.hits && (p1.state !== 'attack' || (!p2.stun && !p2.hitstop && p2.state === 'idle'))) {
      return this.miss(this.earlyFollow && this.followInstance < 0 ? early : failure);
    }
    if (phase !== 'fight' || this.elapsed >= 600) this.miss(this.hits ? failure : '先按第一招，看到命中就接第二招。');
  }
}
