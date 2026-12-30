import { SUBPIXEL, firstActiveFrame, type FightSim, type PlayerIndex } from '@core/index';
import { actionCanReach } from '../../ai/attackRange';
import { keyLabel, type KeyBinding } from '@input/keymap';
import { comboFor } from '../ui/comboPractice';
import { ROLE_PLAYSTYLES, roleChoiceCommand } from '../ui/rolePlaystyles';

/** Show the follow-up only while the input is legal and its actual first active
 * frame can reach the frozen body before thaw. This is never an automatic hit. */
export function iceSaberReady(sim:FightSim,player:PlayerIndex):boolean {
  const self=sim.state.fighters[player],other=sim.state.fighters[1-player]!;
  if(other.iceTime?.caster!==player || !sim.iceTimeEnabled || self.def.id!=='aokiji')return false;
  const move=sim.skillMove(self,1);
  if(!move||move.id!=='sp_ice_blade'||other.stun<=firstActiveFrame(move)+1||!sim.skillAvailability(player,1).available)return false;
  return actionCanReach({kind:'special',motion:'214',button:'P'},self,other,[move],sim.limits);
}

/** Read visible states and the player's own moves. Never issue input or promise a hit. */
export function fightHint(sim: FightSim, bind: KeyBinding): string {
  const { fighters: [self, other], phase } = sim.state;
  const basic = `${keyLabel(bind.A)} / ${keyLabel(bind.B)} 轻击    ${keyLabel(bind.C)} / ${keyLabel(bind.D)} 重击`;
  if (phase !== 'fight') return basic;
  if (self.iceTime) return '已冻结，解冻后按住后方向防御';
  if (other.iceTime?.caster===self.player) {
    if(iceSaberReady(sim,self.player))return `冰冻命中    现在按 ${keyLabel(bind.Skill2)} 冰军刀破冰`;
    if(self.moveId==='sp_ice_blade')return '冰军刀已出手';
    return other.stun<=22?'冰层即将碎裂':'对手已冻结';
  }
  if (self.state === 'knockdown' || self.state === 'getup') return '起身后再出招，留意对手压上来';
  if (self.state === 'block_stand' || self.state === 'block_crouch') return '挡住了，等对手收招再反击';
  if (self.state === 'hit_air' || self.state === 'thrown') return '先等落地，起身时注意防守';
  // A launch can leave a stale stun counter on landing. Only the active reaction state locks input.
  if (self.state === 'hit_stand' || self.state === 'hit_crouch') return '正在受击，恢复后再行动';
  if (self.form || self.airborne) return basic;
  const drill = comboFor(self.def.id);
  const command = (id: string) => roleChoiceCommand(self.def, id, bind, 'simple', self.facing);
  if (!drill) return basic;
  if (self.def.id==='aokiji' && sim.iceTimeEnabled && !other.airborne && !other.justHit &&
      sim.state.frame >= (other.iceImmuneUntil??0) && Math.abs(other.x-self.x)<62*SUBPIXEL) {
    return `贴身按 ${command('sp_ice_mirror')} 冰冻时刻    冻住后接 ${command('sp_ice_blade')} 冰军刀`;
  }
  if (self.state === 'attack') {
    if (self.moveId === drill.moveId && self.hasHit && self.stateFrame < self.cancelUntil && other.comboHits > 0) {
      return `命中！现在接 ${command(drill.follow)}`;
    }
    return basic;
  }
  if (other.airborne && self.def.id === 'sanji') return `对手跳起    ${command('sp_rising_kick')} 升空踢迎击`;
  if (other.airborne && (self.def.id === 'aokiji' || self.def.id === 'shanks')) {
    const antiAir = ROLE_PLAYSTYLES[self.def.id]!.choices[2];
    return `对手跳起    ${command(antiAir.moveId)} ${antiAir.use}`;
  }
  if (other.airborne || other.state === 'knockdown') return basic;
  const button = drill.moveId === 'st_a' ? 'A' : drill.moveId === 'st_b' ? 'B' : 'C';
  if (actionCanReach({ kind: 'normal', stance: 'stand', button }, self, other,undefined,sim.limits)) {
    return `试试 ${command(drill.moveId)}   打中后接 ${command(drill.follow)}`;
  }
  if (self.def.id === 'akainu') return `远处用 ${command('sp_inugami')} 封路    靠近后用 ${command('sp_meigou')} 抓取`;
  if (self.def.id === 'luffy') return `距离较远    ${command('sp_rocket')} 火箭突进`;
  if (self.def.id === 'sanji') return Math.abs(other.x - self.x) > 110 * SUBPIXEL
    ? `双击 ${keyLabel(self.facing === 1 ? bind.Right : bind.Left)} 跑近    注意先防住远程攻击`
    : `试试 ${command('sp_slide_kick')} 低空滑踢，打空要小心`;
  const style = ROLE_PLAYSTYLES[self.def.id];
  if (self.def.id === 'labubu' && Math.abs(other.x - self.x) > 100 * SUBPIXEL) {
    return `双击 ${keyLabel(self.facing === 1 ? bind.Right : bind.Left)} 跑近    贴身后再出拳`;
  }
  return style ? `${command(style.choices[0].moveId)}    ${style.choices[0].use}    ·    ${style.win}` : basic;
}
