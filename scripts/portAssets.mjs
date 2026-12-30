import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Original WebP sizes and hashes from the verified local release. File names are assigned by Vite.
const art = {
  'harbor-dusk-1213': { bytes: 181210, sha256: 'c241685e74b2ebd33c746929726f5f8d36c4a559a3c45f190a20e15eb4553f2b' },
  jetty: { bytes: 147292, sha256: 'ddb3702b2a244ac8c8be168ee31fac0b78b3cae18eccb92e569f2126748eca53' },
  belfry: { bytes: 167360, sha256: 'ee3a5772c81ef985c4f4da5b5209e3fb018775a704b1c6df1cf34e3bf117f46c' },
  maple: { bytes: 252366, sha256: '1462ae923a46d95bd7ed012ae107f63af7d54ab96fec4b1cd29a9119d2519d3d' },
  aurora: { bytes: 107026, sha256: '3e8bbfb21a2203ae39f72ef1b240e622a7e898c0323c941e0d281451f7107ea4' },
  forge: { bytes: 119998, sha256: '2de257386615eca0fb0f417b732482c132e4481c600675e8032878c8513d538f' },
  tempest: { bytes: 113910, sha256: 'fef2e081ad20d53594d5d1be996d6916d07731582bf8e903678ad43bb3f55cbc' },
};
export function portAssets(build, modules, required = false) {
  const names = Object.keys(art);
  const observed = new Set();
  for (const module of modules) {
    const source = readFileSync(resolve(build, module), 'utf8');
    for (const hit of source.matchAll(/["'](?:\.\/)?([\w-]+\.webp)["']/g)) {
      if (names.some(name => hit[1].startsWith(name + '-'))) observed.add(hit[1]);
    }
  }
  if (!required && !observed.size) return [];
  const emitted = readdirSync(resolve(build, 'assets'));
  const result = [];
  for (const [name, expected] of Object.entries(art)) {
    const found = emitted.filter(file => file.startsWith(name + '-') && /^[\w-]+\.webp$/.test(file));
    if (found.length !== 1 || !observed.has(found[0])) throw new Error('Missing or ambiguous port art reference: ' + name);
    const file = 'assets/' + found[0];
    const data = readFileSync(resolve(build, file));
    if (data.length !== expected.bytes || createHash('sha256').update(data).digest('hex') !== expected.sha256)
      throw new Error('Changed port art: ' + file);
    result.push({ file, ...expected });
  }
  if (observed.size !== result.length) throw new Error('Unexpected port art dependency');
  return result;
}
