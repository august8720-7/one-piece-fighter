import type { ArenaId } from './arenaJourney';

/** Display names only. The order of play is defined by ARENA_IDS. */
export const ARENA_NAMES: Readonly<Record<ArenaId, string>> = {
  jetty: '南风栈桥',
  belfry: '云海钟庭',
  maple: '红叶山寺',
  aurora: '极光冰港',
  forge: '烬火船坞',
  tempest: '风暴灯塔',
  marineford: '海军本部',
};
