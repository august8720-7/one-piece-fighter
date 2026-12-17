import { SUBPIXEL, type FightSim } from '@core/index';
import { actionCanReach } from '../../ai/attackRange';
import { keyLabel, type KeyBinding } from '@input/keymap';
import { comboFor } from '../ui/comboPractice';
import { roleChoiceCommand } from '../ui/rolePlaystyles';

/** Read visible states and the player's own moves. Never issue input or promise a hit. */
export function fightHint(sim: FightSim, bind: KeyBinding): string {
  const { fighters: [self, other], phase } = sim.state;
  const basic = `${keyLabel(bind.A)} / ${keyLabel(bind.B)} 轻击    ${keyLabel(bind.C)} / ${keyLabel(bind.D)} 重击`;
  if (phase !== 'fight') return basic;
  if (self.state === 'knockdown' || self.state === 'getup') return '起身后再出招，留意对手压上来';
  if (self.state === 'block_stand' || self.state === 'block_crouch') return '挡住了，等对手收招再反击';
  if (self.state === 'hit_air' || self.state === 'thrown') return '先等落地，起身时注意防守';
  // A launch can leave a stale stun counter on landing. Only the active reaction state locks input.
  if (self.state === 'hit_stand' || self.state === 'hit_crouch') return '正在受击，恢复后再行动';
  if (self.form || self.airborne) return basic;
  const drill = comboFor(self.def.id);
  if (!drill) return basic;
  const command = (id: string) => roleChoiceCommand(self.def, id, bind, 'simple', self.facing);
  if (self.state === 'attack') {
    if (self.moveId === drill.moveId && self.hasHit && self.stateFrame < self.cancelUntil && other.comboHits > 0) {
      return `命中！现在接 ${command(drill.follow)}`;
    }
    return basic;
  }
  if (other.airborne && self.def.id === 'sanji') return `对手跳起    ${command('sp_rising_kick')} 升空踢迎击`;
  if (other.airborne || other.state === 'knockdown') return basic;
  const button = drill.moveId === 'st_a' ? 'A' : drill.moveId === 'st_b' ? 'B' : 'C';
  if (actionCanReach({ kind: 'normal', stance: 'stand', button }, self, other)) {
    return `试试 ${command(drill.moveId)}   打中后接 ${command(drill.follow)}`;
  }
  if (self.def.id === 'akainu') return `远处用 ${command('sp_inugami')} 封路    靠近后用 ${command('sp_meigou')} 抓取`;
  if (self.def.id === 'luffy') return `距离较远    ${command('sp_rocket')} 火箭突进`;
  if (self.def.id === 'sanji') return Math.abs(other.x - self.x) > 110 * SUBPIXEL
    ? `双击 ${keyLabel(self.facing === 1 ? bind.Right : bind.Left)} 跑近    注意先防住远程攻击`
    : `试试 ${command('sp_slide_kick')} 低空滑踢，打空要小心`;
  return basic;
}
