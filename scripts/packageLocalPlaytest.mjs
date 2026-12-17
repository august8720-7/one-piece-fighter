/** Local playtest. The only new static file is the reviewed, original harbor background. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const media = resolve(process.env.OPF_CROSSOVER_ROOT ?? resolve(project, '../one-piece-fighter-crossover-0922'));
const previous = resolve(media, 'roster-0929/six-game1014/candidate/sanji-delivery1022/package/2026-10-22T14-16-51-128Z');
const output = resolve(project, '.local-releases/duel-1213');
const [buildName, releaseName] = process.argv.slice(2);
if (!/^build-[a-z0-9-]+$/.test(buildName ?? '') || !/^(?:candidate-[a-z0-9-]+|playable)$/.test(releaseName ?? '')) {
  throw new Error('Expected a delivery build and a new local package name, e.g. build-a candidate-a');
}
const build = resolve(output, buildName);
const release = resolve(output, releaseName);
if (existsSync(release)) throw new Error('This local package already exists. Use a new name.');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = readFileSync(resolve(previous, 'package-report.json'));
if (digest(manifest) !== '402e953dc0adaa0a0c39b91b2998c3c5ae55596c61224fd5f87aca018f1b422c')
  throw new Error('The seven-character reference no longer matches the original verified inventory.');
const reference = JSON.parse(manifest);
const records = new Map();
function add(file, source, expected) {
  if (records.has(file)) throw new Error('Duplicate file: ' + file);
  const bytes = readFileSync(source);
  const sha256 = digest(bytes);
  if (expected && (expected.bytes !== bytes.length || expected.sha256 !== sha256)) throw new Error('Changed file: ' + file);
  records.set(file, { file, source, bytes: bytes.length, sha256 });
}

// Only the new HTML and its three Vite modules may change among inherited assets. Compare every other byte,
// including the delivery inventory, all player data, credits, audio and frozen versions.
for (const entry of reference.files) {
  const file = entry.file;
  const original = resolve(previous, 'site', file);
  if (digest(readFileSync(original)) !== entry.sha256) throw new Error('Damaged reference: ' + file);
  if (file === 'index.html' || /^assets\/(?:main|index|phaser)-[\w-]+\.js$/.test(file)) continue;
  const frozen = file.startsWith('v1/') || file.startsWith('v2/') || file.startsWith('.');
  add(file, frozen ? original : resolve(build, file), entry);
}
add('index.html', resolve(build, 'index.html'));
const scripts = readdirSync(resolve(build, 'assets')).filter(file => file.endsWith('.js'));
const modules = ['index', 'main', 'phaser'].map(name => {
  const file = scripts.find(file => file.startsWith(name + '-') && /^[a-z]+-[\w-]+\.js$/.test(file));
  if (!file) throw new Error('Missing build module: ' + name);
  add('assets/' + file, resolve(build, 'assets', file));
  return file;
});
const read = file => readFileSync(resolve(build, file), 'utf8');
const harbor = readdirSync(resolve(build, 'assets')).filter(file => /^harbor-dusk-1213-[\w-]+\.webp$/.test(file));
if (harbor.length !== 1 || !read('assets/' + modules[1]).includes(harbor[0])) throw new Error('Missing harbor art reference');
add('assets/' + harbor[0], resolve(build, 'assets', harbor[0]), {
  bytes: 181210, sha256: 'c241685e74b2ebd33c746929726f5f8d36c4a559a3c45f190a20e15eb4553f2b',
});
if (scripts.length !== 3 || !read('index.html').includes('./assets/' + modules[0]) ||
    !read('assets/' + modules[0]).includes('./' + modules[1]) || !read('assets/' + modules[1]).includes('./' + modules[2]) ||
    records.size !== reference.fileCount + 1) throw new Error('Inconsistent module graph or local inventory.');
const entries = [...records.values()].sort((a, b) => a.file < b.file ? -1 : 1);
mkdirSync(release, { recursive: true });
const save = (name, data) => writeFileSync(resolve(release, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
save('copy-before.json', { source: buildName, reference: digest(manifest), entries });
for (const item of entries) {
  const file = resolve(release, 'site', item.file);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, readFileSync(item.source), { flag: 'wx' });
  if (digest(readFileSync(file)) !== item.sha256) throw new Error('Copy changed: ' + item.file);
}
const summary = { kind: 'local-pc-playtest', releaseName, reference: digest(manifest), modules,
  fileCount: entries.length, bytes: entries.reduce((sum, file) => sum + file.bytes, 0) };
save('package-report.json', { ...summary, files: entries.map(({ file, bytes, sha256 }) => ({ file, bytes, sha256 })) });
console.log(JSON.stringify(summary));
