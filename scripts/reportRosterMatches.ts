import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { auditRoster, liveIds, readRoster, rosterDefs } from './rosterMatchAudit';

const version = process.argv[2];
if (!version || !/^[a-z0-9][a-z0-9-]+$/.test(version)) throw new Error('请为此次报告指定一个新名称');
const result = auditRoster(rosterDefs, liveIds, readRoster(process.cwd()));
const live = result.pairs.filter(p => p.released);
const count = (kind: string) => result.pairs.filter(p => p.kind === kind).length;
const summary = {
  roster: rosterDefs.length, released: liveIds.length, checks: result.pairs.length, liveChecks: live.length,
  failedLive: live.filter(p => p.kind !== 'ready').length,
  ready: count('ready'), missingArt: count('load-error'), incomplete: count('coverage-error'),
  fileCount: Object.keys(result.hashes).length,
};
const root = resolve('.local-releases', 'roster-matches');
mkdirSync(root, { recursive: true });
const out = resolve(root, version + '.json');
writeFileSync(out, JSON.stringify({ scope: 'local-base-form-preflight-only', summary, ...result }, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ out, ...summary }));
if (summary.failedLive || result.rows.some(r => r.failure && r.failure !== '尚无运行动作表')) process.exitCode = 1;
