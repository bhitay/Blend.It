import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TIMEOUT_MESSAGE, withTimeout } from '../src/lib/net';

// A fetch that never answers unless aborted.
const hanging = (_: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));

test('a request with no answer is cancelled after the limit, with a clear message', async () => {
  const started = Date.now();
  await assert.rejects(withTimeout(hanging, 50)('https://x'), (e: Error) => e.message === TIMEOUT_MESSAGE);
  assert.ok(Date.now() - started < 1000);
});

test('a quick answer passes through; other errors are not called timeouts', async () => {
  const ok = await withTimeout(async () => new Response('hi'), 1000)('https://x');
  assert.equal(await ok.text(), 'hi');
  await assert.rejects(withTimeout(async () => { throw new Error('offline'); }, 1000)('https://x'), /offline/);
});

test("the caller's own cancel still works", async () => {
  const c = new AbortController();
  const p = withTimeout(hanging, 5000)('https://x', { signal: c.signal });
  c.abort();
  await assert.rejects(p, (e: Error) => e.message !== TIMEOUT_MESSAGE);
});
