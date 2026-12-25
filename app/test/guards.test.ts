// Code rules that keep the app from freezing (see CLAUDE.md, "Things that froze the app").
// Plain text checks over src/: cheap, and they fail with the file name.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const SRC = join(__dirname, '..', 'src');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}
const all = files(SRC).map((p) => ({ p: p.slice(SRC.length + 1), s: readFileSync(p, 'utf8') }));

test('the checks see the source files', () => assert.ok(all.length > 50, `only ${all.length} files`));

test('popups use AppModal (no animated react-native Modal on the web)', () => {
  const bad = all.filter(({ p, s }) => p !== 'components/AppModal.tsx' && /import \{[^}]*\bModal\b[^}]*\} from 'react-native'/.test(s)).map((f) => f.p);
  assert.deepEqual(bad, []);
});

test('repeating checks use usePoll (no overlapping polls)', () => {
  // A 1-second clock tick (setNow) is fine; anything that loads data goes through usePoll.
  const bad = all
    .filter(({ p }) => p !== 'lib/usePoll.ts')
    .flatMap(({ p, s }) => [...s.matchAll(/setInterval\(([^\n]*)/g)].filter((m) => !/setNow\(Date\.now\(\)\)/.test(m[1])).map(() => p));
  assert.deepEqual(bad, []);
});

test('calls to our API have a time limit', () => {
  const bad = all.filter(({ s }) => /[^.\w]fetch\(`\$\{[^}]+\}\/api\//.test(s)).map((f) => f.p);
  assert.deepEqual(bad, []);
});

test('the database client has a time limit', () => {
  const s = all.find((f) => f.p === 'lib/supabase.ts')!.s;
  assert.match(s, /global: \{ fetch: withTimeout\(/);
});
