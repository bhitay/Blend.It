// Guards against unresolved git merge markers reaching main (they break the Vercel build).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOTS = ['src', 'api', 'test', 'scripts', '../supabase'];
const MARKER = /^(<{7}|={7}|>{7})( |$)/m;

function files(dir: string): string[] {
  let out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(files(p));
    else if (/\.(tsx?|mjs|js|sql|json)$/.test(name)) out.push(p);
  }
  return out;
}

test('no unresolved merge conflict markers', () => {
  const bad = ROOTS.flatMap((r) => { try { return files(r); } catch { return []; } }).filter((f) => MARKER.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
