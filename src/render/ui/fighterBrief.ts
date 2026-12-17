import type { ControlMode, Facing, FighterDef } from '@core/index';
import type { KeyBinding } from '@input/keymap';
import { roleChoiceCommand, ROLE_PLAYSTYLES } from './rolePlaystyles';
import { comboFor, practiceCommand } from './comboPractice';

interface Brief {
  range: string;
  uses?: readonly [string, string, string];
  defend: readonly [string, string, string];
}

/** Tactics refer to the existing three training moves in their displayed order. */
const briefs: Record<string, Brief> = {
  luffy: {
    range: '中距离   /   长拳突进',
    uses: ['伸拳试探', '冲到身前', '反弹飞行道具'],
    defend: ['留在拳尖外，等他打空', '火箭冲来时向后防御', '气球收起再发远程招'],
  },
  sanji: {
    range: '近距离   /   快踢压制',
    uses: ['贴身抢先', '连续追击', '迎击跳入'],
    defend: ['拉开距离，别让快踢起手', '连踢没结束，别急着还手', '留在地面诱他升空'],
  },
  akainu: {
    range: '中远距离   /   封路抓取',
    uses: ['封住地面', '正面压制', '抓住防守者'],
    defend: ['留意地面飞来的犬弹', '大喷火打空后再靠近', '他走近时防备抓取'],
  },
  labubu: {
    range: '近距离   /   短扑抓取',
    defend: ['后撤躲开短扑', '连拍结束再反击', '别一直贴着地面防守'],
  },
  twinkle: {
    range: '中远距离   /   星弹控场',
    defend: ['挡住小星弹再靠近', '绕开落星的位置', '被推开后别急着跳入'],
  },
  aokiji: {
    range: '远距离   /   冰矛拦截',
    defend: ['先防住远处的冰矛', '避开定点升起的冰脊', '从地面接近，提防上挑'],
  },
  shanks: {
    range: '中距离   /   抓住收招',
    defend: ['保持距离，等他挥空', '不要用慢招试探突刺', '少跳入，提防迎击'],
  },
};

export function fighterBrief(def: FighterDef, binding: KeyBinding, mode: ControlMode, facing: Facing,
  owner: 'player' | 'cpu' | 'dummy') {
  const style = ROLE_PLAYSTYLES[def.id];
  const brief = briefs[def.id];
  const combo = comboFor(def.id);
  const lines = (style?.choices ?? []).map(({ moveId, use }, i) => {
    const name = def.moves.find(move => move.id === moveId)?.name ?? '';
    if (owner === 'cpu' && brief) return brief.defend[i]!;
    const command = owner === 'player' ? roleChoiceCommand(def, moveId, binding, mode, facing) : '';
    return [command, name, brief?.uses?.[i] ?? use].filter(Boolean).join('   ');
  });
  const footer = owner === 'cpu' ? '对策   /   ' + (style?.weakness ?? '')
    : owner === 'dummy' ? 'F5 可切换训练对手的行为'
      : combo ? `连招   ${practiceCommand(def, combo, binding, mode, facing)}     ${combo.hits} 段`
        : style?.weakness ?? '';
  return { title: brief?.range ?? style?.win ?? def.tagline ?? '', lines, footer };
}
