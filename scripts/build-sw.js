// Writes public/sw.js: src/sw.js with the site files to keep, the SHA-256 of each, and a version from them.
// Run after the other build steps, so days.json is in the list and in the version.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const SKIP = new Set(['sw.js', '_headers', 'openjames-newtab.zip']); // the zip is a download, not part of the page

const files = readdirSync(pub, { recursive: true })
  .filter((f) => !SKIP.has(f) && !f.split('/').some((part) => part.startsWith('.')) && statSync(new URL(f, pub)).isFile())
  .sort();

const hash = createHash('sha256'), sums = {};
for (const f of files) {
  const body = readFileSync(new URL(f, pub));
  hash.update(f).update(body);
  sums[f === 'index.html' ? '/' : `/${f}`] = createHash('sha256').update(body).digest('hex'); // the server sends index.html as /
}
const version = hash.digest('hex').slice(0, 12);

writeFileSync(new URL('sw.js', pub), `// Built by scripts/build-sw.js from src/sw.js. Do not edit.
const VERSION = ${JSON.stringify(version)};
const FILES = ${JSON.stringify(sums)};

${readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8')}`);
