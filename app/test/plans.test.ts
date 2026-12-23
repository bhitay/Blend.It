import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthsUntil, planProgress, type Plan } from '../src/lib/plans';

const plan = (o: Partial<Plan> = {}): Plan => ({
  id: 'p', household_id: 'h', title: 'דירה', icon: null, target_amount: 120000, target_date: '2027-12-01', saved_amount: 60000, account_id: null, monthly_contribution: 5000, notes: null, ...o,
});

test('months until a date', () => {
  assert.equal(monthsUntil('2027-12-01', '2026-12-23'), 12);
  assert.equal(monthsUntil('2026-11-01', '2026-12-23'), 0);
});

test('on track: the monthly amount covers what is left by the date', () => {
  const p = planProgress(plan(), null, '2026-12-23');
  assert.deepEqual([p.saved, p.remaining, p.ratio, p.monthsLeft, p.monthlyNeeded, p.status, p.reachedBy], [60000, 60000, 0.5, 12, 5000, 'on_track', '2027-12-01']);
});

test('behind: puts aside less than needed', () => {
  const p = planProgress(plan({ monthly_contribution: 3000 }), null, '2026-12-23');
  assert.equal(p.status, 'behind');
  assert.equal(p.reachedBy, '2028-08-01');
});

test('a linked account counts instead of the number; done when reached; no date', () => {
  assert.equal(planProgress(plan({ account_id: 'a' }), 130000, '2026-12-23').status, 'done');
  assert.equal(planProgress(plan({ account_id: 'a' }), 130000, '2026-12-23').ratio, 1);
  const n = planProgress(plan({ target_date: null, monthly_contribution: null }), null, '2026-12-23');
  assert.deepEqual([n.status, n.monthlyNeeded, n.reachedBy], ['no_date', null, null]);
});

test('a target month typed as 12/2027 or 1/12/2027', async () => {
  const { parseMonth } = await import('../src/lib/plans');
  assert.equal(parseMonth('12/2027'), '2027-12-01');
  assert.equal(parseMonth('1/3/2028'), '2028-03-01');
  assert.equal(parseMonth('13/2027'), null);
  assert.equal(parseMonth('soon'), null);
});
