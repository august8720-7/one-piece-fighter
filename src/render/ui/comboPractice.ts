import { Btn, type ControlMode, type Facing, type FighterDef, type FightSim } from '@core/index';
import type { KeyBinding } from '@input/keymap';
import { roleChoiceCommand } from './rolePlaystyles';
import { RolePracticeSession, practicesFor, type RolePracticeDef } from './rolePractice';

/** Optional live drills. IDs stay separate from the three persisted introductory objectives. */
export interface ComboDrill extends RolePracticeDef {
  follow: string;
  hits: number;
  tactic: string;
}

const combos: readonly ComboDrill[] = [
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
    id: 'akainu.combo', character: 'akainu', opponent: 'luffy', script: 'stand', distance: 46,
    title: '轻拳接重拳', moveId: 'st_a', follow: 'st_c', hits: 2,
    goal: '贴近后松开方向，轻拳打中马上接熔岩拳。',
    failure: '别按前方向。轻拳碰到时立刻按重拳。',
    tactic: '贴身先用轻拳试探，确认打中再接重拳。',
  },
];

export const comboFor = (id: string) => combos.find(item => item.character === id);
export const drillById = (id: string) => combos.find(item => item.id === id);
export function trainingChoices(id: string): readonly RolePracticeDef[] {
  const drill = comboFor(id);
  return drill ? [...practicesFor(id), drill] : practicesFor(id);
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

  constructor(readonly drill: ComboDrill) { super(drill); }

  override reset(sim: FightSim, mirrored = false): void {
    super.reset(sim, mirrored);
    this.hits = this.damage = 0;
    this.followInstance = -1;
    this.openerSeen = false;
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
    if (p1.state === 'attack' || p1.state === 'throw') {
      if (p1.moveId === moveId && !this.hits) this.openerSeen = true;
      else if (!this.hits) return this.miss('起手招式不对。先松开方向，按提示的第一个键。');
      else if (p1.moveId === follow && this.followInstance === -1) this.followInstance = p1.moveInstance;
      else if (p1.moveId !== moveId && p1.moveId !== follow) return this.miss('接错招了。第一击命中后，按提示的第二招。');
    }
    for (const hit of sim.hits) {
      if (hit.attacker !== 0 || hit.defender !== 1) continue;
      if (hit.kind === 'block') return this.miss('慢了一步，对手已经能防御了。' + failure);
      if (hit.kind !== 'hit' || hit.damage <= 0 || hit.projectile || hit.moveId !== (this.hits ? follow : moveId)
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
    if (this.hits && (p1.state !== 'attack' || (!p2.stun && !p2.hitstop && p2.state === 'idle'))) return this.miss(failure);
    if (phase !== 'fight' || this.elapsed >= 600) this.miss(this.hits ? failure : '先按第一招，看到命中就接第二招。');
  }
}
