// Cheap check: `astro check` pulls in heavy dependencies, so this script only
// validates the catalogue data the build reads. `astro build` type-strips the rest.
import { readFileSync, existsSync } from 'node:fs';
const dir = process.env.CATALOGUE_DIR ?? new URL('../data/', import.meta.url).pathname;
const file = (n) => [`${dir}/catalogue/${n}`, `${dir}/${n}`].find(existsSync);
const cat = JSON.parse(readFileSync(file('v1.json')));
const stats = JSON.parse(readFileSync(file('stats.json')));
const ids = new Set();
const errors = [];
if (cat.schema !== 1) errors.push('schema must be 1');
for (const e of cat.extensions) {
  if (ids.has(e.id)) errors.push(`duplicate id ${e.id}`);
  ids.add(e.id);
  for (const k of ['id', 'name', 'description', 'category', 'author', 'readme', 'latest', 'versions'])
    if (!e[k]) errors.push(`${e.id}: missing ${k}`);
  if (!e.versions?.length) errors.push(`${e.id}: no versions`);
}
const compatPath = file('compat.json');
if (compatPath) {
  const compat = JSON.parse(readFileSync(compatPath));
  if (!compat.extensions || !compat.release?.tag) errors.push('compat.json: extensions or release.tag missing');
  for (const [id, c] of Object.entries(compat.extensions ?? {})) {
    if (!ids.has(id)) errors.push(`compat.json: unknown id ${id}`);
    // broken-main is an old state from before the check dropped main; it reads as works.
    if (!['works', 'broken-main', 'broken-release'].includes(c.state)) errors.push(`compat.json: ${id}: bad state ${c.state}`);
  }
}
if (!stats.extensions) errors.push('stats.extensions missing');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`catalogue ok: ${cat.extensions.length} extensions`);
