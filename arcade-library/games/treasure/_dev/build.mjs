// Bundles src/index.html + src/style.css + src/game.js into one standalone HTML file.
// Run with: node _dev/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(resolve(root, 'src/index.html'), 'utf8');
const css = readFileSync(resolve(root, 'src/style.css'), 'utf8');
const js = readFileSync(resolve(root, 'src/game.js'), 'utf8');

if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) {
  throw new Error('Template markers not found in src/index.html');
}
const out = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
writeFileSync(resolve(root, '校园摸金.html'), out, 'utf8');
console.log(`Built 校园摸金.html (${(Buffer.byteLength(out, 'utf8') / 1024).toFixed(1)} KB)`);
