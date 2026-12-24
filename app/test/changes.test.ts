import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merchantKey, monthChanges, type ChangeTransaction } from '../src/lib/changes';

const t = (date: string, amount: number, description: string, extra: Partial<ChangeTransaction> = {}): ChangeTransaction => ({ date, amount, description, ...extra });
const DEC = '2026-12-01';

test('merchantKey drops reference numbers and noise', () => {
  assert.equal(merchantKey('NETFLIX.COM 866-579'), merchantKey('Netflix.com  866-123'));
  assert.equal(merchantKey('ספוטיפיי *1234567'), 'ספוטיפיי');
});

test('a subscription that went up is flagged', () => {
  const r = monthChanges(
    [
      t('2026-11-05', -49.9, 'NETFLIX.COM 111', { category: 'מנויים ודיגיטל' }),
      t('2026-12-05', -59.9, 'NETFLIX.COM 222', { category: 'מנויים ודיגיטל' }),
    ],
    DEC,
  );
  assert.equal(r.up.length, 1);
  assert.equal(r.up[0].from, 49.9);
  assert.equal(r.up[0].to, 59.9);
  assert.equal(r.comparedTo, '2026-11-01');
});

test('a steady charge (same amount two months) that went up counts even without a category', () => {
  const r = monthChanges([t('2026-10-03', -100, 'GYM'), t('2026-11-03', -100, 'GYM'), t('2026-12-03', -120, 'GYM')], DEC);
  assert.deepEqual(r.up.map((x) => x.name), ['GYM']);
});

test('the supermarket going up is not a price change', () => {
  const r = monthChanges([t('2026-10-02', -800, 'שופרסל'), t('2026-11-02', -700, 'שופרסל'), t('2026-12-02', -900, 'שופרסל', { category: 'מזון וסופר' })], DEC);
  assert.equal(r.up.length, 0);
  assert.equal(r.added.length, 0);
});

test('a new subscription is flagged once, not when it was there before', () => {
  const r = monthChanges(
    [
      t('2026-11-01', -30, 'מקדונלדס'),
      t('2026-12-08', -29.9, 'DISNEY PLUS', { category: 'מנויים ודיגיטל' }),
      t('2026-09-10', -19.9, 'APPLE.COM/BILL', { category: 'מנויים ודיגיטל' }),
      t('2026-12-10', -19.9, 'APPLE.COM/BILL', { category: 'מנויים ודיגיטל' }),
      t('2026-12-12', -45, 'קפה גרג'),
    ],
    DEC,
  );
  assert.deepEqual(r.added.map((x) => x.name), ['DISNEY PLUS']);
});

test('nothing to compare without the month before; installments and refunds are ignored', () => {
  assert.deepEqual(monthChanges([t('2026-12-08', -29.9, 'DISNEY PLUS', { category: 'מנויים ודיגיטל' })], DEC), { up: [], added: [], comparedTo: null });
  const r = monthChanges(
    [
      t('2026-11-04', -300, 'מחשב תשלום 2 מתוך 12', { is_fixed: true }),
      t('2026-12-04', -320, 'מחשב תשלום 3 מתוך 12', { is_fixed: true }),
      t('2026-11-06', -40, 'SPOTIFY', { is_fixed: true }),
      t('2026-12-06', -40, 'SPOTIFY', { is_fixed: true }),
      t('2026-12-07', 40, 'SPOTIFY', { is_fixed: true }),
    ],
    DEC,
  );
  assert.equal(r.up.length, 0);
  assert.equal(r.added.length, 0);
});
