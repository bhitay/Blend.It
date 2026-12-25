import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultFrequency, dueStatus, nextReport, reportsDue } from '../src/lib/reportDue';

test('quarterly: next quarter, available 45 days after it ends', () => {
  assert.deepEqual(nextReport('2026-09-30', 'quarterly'), { periodEnd: '2026-12-31', availableFrom: '2027-02-14', label: 'דוח רבעון 4/2026' });
  assert.equal(nextReport('2026-08-15', 'quarterly')!.periodEnd, '2026-09-30', 'a mid-quarter report: the rest of that quarter');
  assert.equal(nextReport('2026-12-31', 'quarterly')!.label, 'דוח רבעון 1/2027');
});

test('monthly: the rest of the month (or the next month), 3 days after it ends', () => {
  assert.deepEqual(nextReport('2026-11-20', 'monthly'), { periodEnd: '2026-11-30', availableFrom: '2026-12-03', label: 'דוח נובמבר' });
  assert.deepEqual(nextReport('2026-11-30', 'monthly'), { periodEnd: '2026-12-31', availableFrom: '2027-01-03', label: 'דוח דצמבר' });
  assert.equal(nextReport('2027-01-31', 'monthly')!.periodEnd, '2027-02-28');
});

test('yearly: next year, 60 days after it ends; none: no reminder', () => {
  assert.deepEqual(nextReport('2025-12-31', 'yearly'), { periodEnd: '2026-12-31', availableFrom: '2027-03-01', label: 'דוח שנתי 2026' });
  assert.equal(nextReport('2026-06-30', 'none'), null);
});

test('status: soon 10 days before, due from the day', () => {
  assert.equal(dueStatus('2027-02-14', '2027-02-03'), 'ok');
  assert.equal(dueStatus('2027-02-14', '2027-02-04'), 'soon');
  assert.equal(dueStatus('2027-02-14', '2027-02-13'), 'soon');
  assert.equal(dueStatus('2027-02-14', '2027-02-14'), 'due');
  assert.equal(dueStatus('2027-02-14', '2027-05-01'), 'due');
});

test('the period of the last report counts, not the upload date', () => {
  // Uploaded in January, but the report is for the quarter ending September: December's is already out.
  const items = reportsDue(
    [{ id: 's', kind: 'study_fund' }],
    [{ account_id: 's', period_end: '2026-09-30', created_at: '2027-01-10T08:00:00Z' }],
    '2027-02-20',
  );
  assert.deepEqual(items.map((i) => [i.status, i.label]), [['due', 'דוח רבעון 4/2026']]);
});

test('accounts: only uploaded ones, latest upload wins, override frequency, most urgent first', () => {
  const accounts = [
    { id: 'bank', kind: 'bank' as const },
    { id: 'pen', kind: 'pension' as const },
    { id: 'manual', kind: 'study_fund' as const }, // never uploaded
    { id: 'pol', kind: 'insurance' as const, details: { report_frequency: 'yearly' as const } },
    { id: 'off', kind: 'provident' as const, details: { report_frequency: 'none' as const } },
    { id: 'old', kind: 'pension' as const, archived: true },
  ];
  const imports = [
    { account_id: 'bank', period_end: '2026-10-31', created_at: '2026-11-02' },
    { account_id: 'bank', period_end: '2026-11-30', created_at: '2026-12-02' },
    { account_id: 'pen', period_end: '2026-09-30', created_at: '2026-11-10' },
    { account_id: 'pol', period_end: '2026-09-30', created_at: '2026-11-10' },
    { account_id: 'off', period_end: '2025-03-31', created_at: '2025-05-10' },
    { account_id: 'old', period_end: '2024-03-31', created_at: '2024-05-10' },
    { account_id: null, period_end: '2026-01-01', created_at: '2026-01-01' },
  ];
  const items = reportsDue(accounts, imports, '2027-02-08');
  assert.deepEqual(
    items.map((i) => [i.accountId, i.status, i.frequency]),
    [
      ['bank', 'due', 'monthly'], // December's statement, available 03/01
      ['pen', 'soon', 'quarterly'], // Q4 available 14/02
      ['pol', 'soon', 'yearly'], // 2026 report available 01/03/2027: yearly reminds a month ahead
    ],
  );
});

test('household frequency per kind; an account setting still wins; bad values ignored', () => {
  const accounts = [
    { id: 'p', kind: 'pension' as const },
    { id: 'm', kind: 'mortgage' as const },
    { id: 'm2', kind: 'mortgage' as const, details: { report_frequency: 'quarterly' as const } },
    { id: 'b', kind: 'bank' as const },
  ];
  const imports = ['p', 'm', 'm2', 'b'].map((id) => ({ account_id: id, period_end: '2026-06-30', created_at: '2026-07-01' }));
  const items = reportsDue(accounts, imports, '2026-08-20', { pension: 'yearly', mortgage: 'monthly', bank: 'bogus' as never });
  const freq = Object.fromEntries(items.map((i) => [i.accountId, i.frequency]));
  assert.deepEqual(freq, { p: 'yearly', m: 'monthly', m2: 'quarterly', b: 'monthly' });
  assert.equal(defaultFrequency('pension', { pension: 'none' }), 'none');
  assert.equal(defaultFrequency('pension', null), 'quarterly');
});

test('credit card with a billing day: due on the first billing day after the last upload', async () => {
  const { nextBilling } = await import('../src/lib/reportDue');
  assert.deepEqual(nextBilling('2026-12-08', 10), { availableFrom: '2026-12-10', label: 'חיוב דצמבר' });
  assert.equal(nextBilling('2026-12-10', 10).availableFrom, '2027-01-10');
  assert.equal(nextBilling('2027-01-15', 31).availableFrom, '2027-01-31');
  assert.equal(nextBilling('2027-01-31', 31).availableFrom, '2027-02-28');
  const card = { id: 'c', kind: 'credit_card' as const, details: { billing_day: 10 } };
  // Uploaded on the 11th (the charges in it end on the 8th): next one on 10/01, soon from 07/01.
  const imports = [{ account_id: 'c', period_end: '2026-12-08', created_at: '2026-12-11T09:00:00Z' }];
  assert.deepEqual(reportsDue([card], imports, '2027-01-06').map((i) => [i.status, i.availableFrom, i.label]), [['ok', '2027-01-10', 'חיוב ינואר']]);
  assert.equal(reportsDue([card], imports, '2027-01-07')[0].status, 'soon');
  assert.equal(reportsDue([card], imports, '2027-01-10')[0].status, 'due');
});

test('remind-before days: built-in by frequency, household setting, on the day, never', async () => {
  const { leadDays, leadLabel, policiesDue } = await import('../src/lib/reportDue');
  assert.equal(leadDays('bank', 'monthly'), 3);
  assert.equal(leadDays('pension', 'quarterly'), 7);
  assert.equal(leadDays('mortgage', 'yearly'), 30);
  assert.equal(leadDays('policies', 'yearly'), 60);
  assert.equal(leadDays('pension', 'quarterly', { pension: 0 }), 0);
  assert.equal(leadDays('pension', 'quarterly', { pension: 'x' as never }), 7);
  assert.equal(leadLabel(60), 'חודשיים לפני');
  assert.equal(leadLabel(0), 'באותו יום');
  const pen = [{ id: 'p', kind: 'pension' as const }];
  const imp = [{ account_id: 'p', period_end: '2026-09-30', created_at: '2026-11-10' }];
  // Q4 is out on 14/02/2027. A week ahead: soon on 07/02 but not 06/02. On the day: nothing before.
  assert.equal(reportsDue(pen, imp, '2027-02-07')[0].status, 'soon');
  assert.equal(reportsDue(pen, imp, '2027-02-06')[0].status, 'ok');
  assert.equal(reportsDue(pen, imp, '2027-02-13', null, { pension: 0 })[0].status, 'ok');
  assert.equal(reportsDue(pen, imp, '2027-02-14', null, { pension: 0 })[0].status, 'due');
  assert.deepEqual(reportsDue(pen, imp, '2027-03-01', null, { pension: -1 }), []);

  // Insurance: a year after the last import from הר הביטוח, two months ahead.
  const pol = [
    { source: 'har_habituach', created_at: '2026-03-15T10:00:00Z', updated_at: '2026-06-01T10:00:00Z' },
    { source: 'manual', created_at: '2026-08-01T10:00:00Z' },
  ];
  assert.equal(policiesDue(pol, '2027-01-13')[0].status, 'ok');
  assert.deepEqual(policiesDue(pol, '2027-01-14').map((i) => [i.accountId, i.status, i.availableFrom]), [['policies', 'soon', '2027-03-15']]);
  assert.equal(policiesDue(pol, '2027-03-15')[0].status, 'due');
  assert.deepEqual(policiesDue(pol, '2027-03-15', { policies: 'none' }), []);
  assert.deepEqual(policiesDue([], '2027-03-15'), []);
  // Never imported: a year after the last change.
  assert.equal(policiesDue([{ source: 'manual', created_at: '2026-01-01', updated_at: '2026-05-31' }], '2027-01-01')[0].availableFrom, '2027-05-31');
});
