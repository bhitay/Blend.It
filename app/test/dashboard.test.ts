import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assetAllocation, assetsByOwner, changesBetween, equityProgress, inkOn, netWorthByMonth, recentActivity } from '../src/lib/dashboard';
import { inNetWorth, KINDS, type AccountKind } from '../src/lib/accountKinds';

const acc = (id: string, kind: AccountKind, signed: number, opts: Partial<{ owner: string | null; liability: boolean; asOf: string }> = {}) => ({
  id,
  kind,
  name: id,
  owner_user_id: opts.owner ?? null,
  is_liability: opts.liability ?? false,
  signed_balance: signed,
  balance: Math.abs(signed),
  balance_as_of: opts.asOf ?? '2026-11-30',
});

test('net worth by month carries the latest balance forward; liabilities negative', () => {
  const accounts = [acc('bank', 'bank', 12000), acc('mort', 'mortgage', -500000, { liability: true })];
  const snaps = [
    { account_id: 'bank', as_of: '2026-09-15', balance: 10000 },
    { account_id: 'bank', as_of: '2026-11-02', balance: 12000 },
    { account_id: 'mort', as_of: '2026-10-01', balance: 505000 },
    { account_id: 'mort', as_of: '2026-12-01', balance: 500000 },
  ];
  const pts = netWorthByMonth(accounts, snaps, '2026-12-06', 6);
  // July and August have no data at all → dropped.
  assert.deepEqual(pts.map((p) => p.month), ['2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(pts.map((p) => p.value), [10000, 10000 - 505000, 12000 - 505000, 12000 - 500000]);
  assert.equal(pts[3].endDate, '2026-12-06');
  assert.equal(pts[0].endDate, '2026-09-30');
  assert.equal(pts[0].label, 'ספט׳');
});

test('net worth by month: no data → empty; crosses the year', () => {
  assert.deepEqual(netWorthByMonth([], [], '2026-12-06'), []);
  const pts = netWorthByMonth([acc('b', 'bank', 5)], [{ account_id: 'b', as_of: '2025-12-31', balance: 5 }], '2026-02-10', 4);
  assert.deepEqual(pts.map((p) => p.month), ['2025-12', '2026-01', '2026-02']);
});

test('net worth by month falls back to the current balance for accounts without snapshots', () => {
  const pts = netWorthByMonth([acc('b', 'bank', 700, { asOf: '2026-11-20' })], [], '2026-12-06', 3);
  assert.deepEqual(pts.map((p) => [p.month, p.value]), [['2026-11', 700], ['2026-12', 700]]);
});

test('asset allocation: assets only, fixed color per group, largest first', () => {
  const parts = assetAllocation([
    acc('bank', 'bank', 20000),
    acc('pen', 'pension', 300000),
    acc('home', 'real_estate', 1500000),
    acc('mort', 'mortgage', -900000, { liability: true }),
    acc('over', 'bank', -500),
  ]);
  assert.deepEqual(parts.map((p) => p.id), ['property', 'pension', 'cash']);
  assert.equal(parts.find((p) => p.id === 'cash')!.color, '#257DE0');
  assert.equal(parts.find((p) => p.id === 'pension')!.color, '#F47230');
  assert.ok(Math.abs(parts.reduce((s, p) => s + p.share, 0) - 1) < 1e-9);
  assert.deepEqual(assetAllocation([acc('m', 'mortgage', -1, { liability: true })]), []);
  assert.equal(assetAllocation([acc('bank', 'bank', 1)], true)[0].color, '#338CED');
});

test('assets by owner: members in their colors, joint and former members as shared', () => {
  const members = [{ user_id: 'u1', display_name: 'איתי' }, { user_id: 'u2', display_name: 'חלי' }];
  const parts = assetsByOwner(
    [acc('a', 'pension', 300, { owner: 'u1' }), acc('b', 'pension', 100, { owner: 'u2' }), acc('c', 'bank', 50), acc('d', 'bank', 50, { owner: 'gone' })],
    members,
    (id) => (id === 'u1' ? '#2563EB' : '#DB2777'),
    'u1',
  );
  assert.deepEqual(parts.map((p) => [p.id, p.value, p.color]), [['u1', 300, '#2563EB'], ['u2', 100, '#DB2777'], ['shared', 100, '#98A2B3']]);
  assert.equal(parts[0].label, 'איתי (את/ה)');
});

test('recent activity merges transactions and balance updates, newest first', () => {
  const items = recentActivity(
    [
      { id: '1', date: '2026-12-03', amount: -120, description: 'סופר', account_name: 'עו"ש' },
      { id: '2', date: '2026-11-01', amount: 9000, description: 'משכורת' },
    ],
    [acc('פנסיה', 'pension', 300000, { asOf: '2026-12-01' })],
    2,
  );
  assert.deepEqual(items.map((i) => [i.key, i.kind]), [['t:1', 'transaction'], ['b:פנסיה', 'balance']]);
});

test('ink inside bars: white on dark colors, near-black on light ones', () => {
  assert.equal(inkOn('#008A17'), '#FFFFFF');
  assert.equal(inkOn('#F2A600'), '#14181F');
  assert.equal(inkOn('#98A2B3'), '#14181F');
});

test('equity progress: share now, and the gain split into paying down and value', () => {
  const property = { id: 'p', balance: 1250000, details: { mortgage_account_ids: ['m1', 'm2'] } };
  const mortgages = [
    { id: 'm1', balance: 400000, details: { end_date: '2046-05-01' } },
    { id: 'm2', balance: 100000, details: { end_date: '2040-01-01' } },
    { id: 'other', balance: 999999, details: null },
  ];
  const snaps = [
    { account_id: 'p', as_of: '2025-06-01', balance: 1100000 }, // outside the window
    { account_id: 'p', as_of: '2026-01-31', balance: 1200000 },
    { account_id: 'm1', as_of: '2026-01-31', balance: 420000 },
    { account_id: 'm2', as_of: '2026-02-28', balance: 104000 }, // m2 starts later → first full date is 02-28
    { account_id: 'p', as_of: '2026-11-20', balance: 1250000 },
  ];
  const e = equityProgress(property, mortgages, snaps, '2026-12-06')!;
  assert.equal(e.mortgage, 500000);
  assert.equal(e.equity, 750000);
  assert.equal(e.share, 0.6);
  assert.equal(e.since, '2026-02-28');
  assert.equal(e.paidDown, 24000);
  assert.equal(e.valueChange, 50000);
  assert.equal(e.equityGain, 74000);
  assert.equal(e.mortgageEnd, '2046-05-01');
});

test('equity progress: no history → no gain; no value → null; mortgage capped at value', () => {
  const e = equityProgress({ id: 'p', balance: 100, details: { mortgage_account_ids: ['m'] } }, [{ id: 'm', balance: 150, details: null }], [], '2026-12-06')!;
  assert.deepEqual([e.equity, e.share, e.since, e.equityGain], [0, 0, null, null]);
  assert.equal(equityProgress({ id: 'p', balance: null, details: null }, [], [], '2026-12-06'), null);
});

test('changes between two month ends: per account, biggest first; debt paid down counts positive', () => {
  const accounts = [acc('bank', 'bank', 0), acc('mort', 'mortgage', 0, { liability: true }), acc('pen', 'pension', 0), acc('new', 'bank', 0), acc('flat', 'bank', 0)];
  const snaps = [
    { account_id: 'bank', as_of: '2026-10-15', balance: 10000 },
    { account_id: 'bank', as_of: '2026-11-10', balance: 8000 },
    { account_id: 'mort', as_of: '2026-10-01', balance: 505000 },
    { account_id: 'mort', as_of: '2026-11-01', balance: 502000 },
    { account_id: 'pen', as_of: '2026-09-30', balance: 100000 },
    { account_id: 'pen', as_of: '2026-11-30', balance: 104000 },
    { account_id: 'new', as_of: '2026-11-20', balance: 500 },
    { account_id: 'flat', as_of: '2026-10-01', balance: 700 },
  ];
  const ch = changesBetween(accounts, snaps, '2026-10-31', '2026-11-30');
  assert.deepEqual(ch.map((c) => [c.id, c.change, c.pct, c.isNew]), [
    ['pen', 4000, 4, false],
    ['mort', 3000, -0.6, false],
    ['bank', -2000, -20, false],
    ['new', 500, null, true],
  ]);
});

test('a credit card is cash flow: not in התחייבויות, the net worth trend or its changes', () => {
  const accounts = [acc('bank', 'bank', 12000), acc('card', 'credit_card', -574, { liability: true }), acc('loan', 'loan', -20000, { liability: true })];
  assert.equal(KINDS.credit_card.group, 'cards');
  assert.equal(KINDS.loan.group, 'debts');
  assert.deepEqual(accounts.filter(inNetWorth).map((a) => a.id), ['bank', 'loan']);
  const snaps = [
    { account_id: 'bank', as_of: '2026-11-02', balance: 12000 },
    { account_id: 'card', as_of: '2026-11-10', balance: 574 },
    { account_id: 'loan', as_of: '2026-11-01', balance: 20000 },
  ];
  assert.deepEqual(netWorthByMonth(accounts, snaps, '2026-11-30', 1).map((p) => p.value), [12000 - 20000]);
  assert.ok(!changesBetween(accounts, snaps, '2026-10-31', '2026-11-30').some((c) => c.id === 'card'));
});
