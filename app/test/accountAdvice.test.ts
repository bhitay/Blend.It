import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountSnapshot, canAdvise } from '../src/lib/accountAdvice';

test('account snapshot: report figures and monthly balances, never the account name', () => {
  const s = accountSnapshot(
    {
      kind: 'pension',
      institution: 'הראל',
      is_liability: false,
      balance: 90123.6,
      balance_as_of: '2026-11-20',
      details: { product_name: 'הראל פנסיה מקיפה', fee_balance_pct: 0.22, fee_deposit_pct: 1.5, tracks: [], highlights: ['לא נקבעו מוטבים'], as_of: '2026-09-30', report_frequency: 'quarterly' },
    },
    [
      { as_of: '2026-09-05', balance: 85000 },
      { as_of: '2026-09-30', balance: 86000 },
      { as_of: '2026-10-31', balance: 88000 },
      { as_of: '2026-11-20', balance: 90123.6 },
    ],
    '2026-12-07',
  );
  assert.equal(s.account_type, 'קרן פנסיה (pension)');
  assert.equal(s.balance, 90124);
  assert.deepEqual(s.balance_history, [
    { month: '2026-09', balance: 86000 },
    { month: '2026-10', balance: 88000 },
    { month: '2026-11', balance: 90124 },
  ]);
  assert.equal(s.report?.fee_balance_pct, 0.22);
  assert.ok(!('tracks' in (s.report ?? {})), 'empty lists are left out');
  assert.ok(!('report_frequency' in (s.report ?? {})), 'only report figures');
  assert.ok(!JSON.stringify(s).includes('"name"'));
  assert.equal(canAdvise(s, 0), true);
});

test('nothing saved yet: no insights button', () => {
  const s = accountSnapshot({ kind: 'bank', institution: null, is_liability: false, balance: null, balance_as_of: null, details: null }, [], '2026-12-07');
  assert.equal(canAdvise(s, 3), false);
  assert.equal(canAdvise(s, 40), true);
});
