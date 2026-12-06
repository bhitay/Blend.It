import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatShortDate } from '../src/lib/format';

test('short date: day/month this year, with a 2-digit year otherwise', () => {
  assert.equal(formatShortDate('2026-11-20', '2026-12-06'), '20/11');
  assert.equal(formatShortDate('2025-09-30', '2026-12-06'), '30/09/25');
  assert.equal(formatShortDate(null, '2026-12-06'), '—');
});
