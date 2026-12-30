import type { ControlMode, Facing, FighterDef } from '@core/index';
import type { KeyBinding } from '@input/keymap';
import { roleChoiceCommand, ROLE_PLAYSTYLES } from './rolePlaystyles';
import { comboFor, practiceCommand } from './comboPractice';
import { CREW_EDITION, moveTitle } from '../../characters/crewEdition';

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
  zoro: {
    range: '中距离   /   三刀突袭',
    defend: ['留意迎面斩波', '防住鬼斩再出手', '贴近时少跳，防龙卷'],
  },
  kizaru: {
    range: '中远距离   /   光束快踢',
    defend: ['错开直射的光束', '防住闪光踢后反击', '逼近后提防扬光踢'],
  },
  fujitora: {
    range: '中距离   /   杖刀与重力',
    defend: ['别停在杖刀的刀尖', '看准落石位置再进身', '等返照结束再发射'],
  },
  garp: {
    range: '近距离   /   铁拳擒拿',
    defend: ['后撤让铁拳打空', '防完最后一拳再还手', '他贴身时防备抓取'],
  },
  sengoku: {
    range: '中距离   /   掌风压阵',
    defend: ['挡住掌风再靠近', '避过重掌再出快招', '从地面接近，防托天掌'],
  },
  ryokugyu: {
    range: '中距离   /   藤蔓封路',
    defend: ['防住藤刺再接近', '避开根柱升起的位置', '近身别一直原地防守'],
  },
  whitebeard: {
    range: '中远距离   /   震波长刀',
    defend: ['防住震波再靠近', '等长刀挥空再突进', '别迎着震空拳跳入'],
  },
  bigmom: {
    range: '中远距离   /   火雷控场',
    defend: ['避开火球的路线', '刀落后再抢近身', '看落雷位置再走位'],
  },
  kaido: {
    range: '中距离   /   重棒突击',
    defend: ['先挡住突进的狼牙棒', '防住金刚镝再接近', '少在升龙棒前起跳'],
  },
  rocks: {
    range: '中近距离   /   连斩破阵',
    defend: ['挡住第一刀后继续防', '看见举刀就后撤', '避开上挑，走地面反击'],
  },
  blackbeard: {
    range: '中近距离   /   暗潮震拳',
    uses: ['封住地面', '贴近再挥拳', '摔开防守者'],
    defend: ['越过暗潮再靠近', '让震拳挥空再接近', '贴身小心暗影擒摔'],
  },
  roger: {
    range: '中距离   /   霸气重剑',
    uses: ['抢进刀距', '迎头重斩', '迎击跳入'],
    defend: ['防住突刺再出手', '等落斩挥空再进攻', '别在重剑前跳入'],
  },
  shiki: {
    range: '中远距离   /   剑腿落石',
    uses: ['远处试探', '预判落点', '拦住跳入'],
    defend: ['防住剑波再上前', '走出落石覆盖的位置', '小心剑腿迎空剪斩'],
  },
  rayleigh: {
    range: '中近距离   /   快剑弹返',
    uses: ['刀尖试距', '贴身追击', '弹回飞行道具'],
    defend: ['避开直刺的刀尖', '挡完两刀再还手', '等剑面弹返结束再发射'],
  },
  gaban: {
    range: '近距离   /   双斧连打',
    uses: ['向前连砍两次', '贴身打三下', '钩住防守者'],
    defend: ['小心斧刃向前追击', '防完三斧再上前', '拉开一步躲开钩摔'],
  },
  beckman: {
    range: '远距离   /   步枪封线',
    uses: ['封锁正面', '推开近敌', '拦截跳入'],
    defend: ['防住平射再进身', '逼近后防枪托', '躲开斜射再跳跃'],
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
    const move = def.moves.find(m => m.id === moveId);
    const name = move ? moveTitle(move) : '';
    if (CREW_EDITION && def.id==='aokiji' && owner==='cpu' && i===0) return '贴身防冰冻，远处小心弹反';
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
