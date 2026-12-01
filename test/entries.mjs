// Catch missing relative paths from the actual HTML entries, not only the headless imports.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const seen = new Set();
async function visit(url) {
  if (seen.has(url.href)) return;
  seen.add(url.href);
  const text = await readFile(url, 'utf8');
  const pattern = url.pathname.endsWith('.html') ? /(?:src|href)="(\.[^"#]+)"/g : /(?:from\s*|import\s*)["'](\.[^"']+)["']/g;
  for (const [, ref] of text.matchAll(pattern)) await visit(new URL(ref, url));
}
for (const path of ['../index.html','../demo/index.html','../examples/trail/index.html']) await visit(new URL(path, import.meta.url));
assert(seen.has(new URL('../engine/src/index.js', import.meta.url).href));
console.log(`All three HTML entries resolve (${seen.size} local resources).`);
