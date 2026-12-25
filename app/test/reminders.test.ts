import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReminderEmail, planReminder } from '../src/lib/reminders';
import type { DueItem } from '../src/lib/reportDue';

const item = (accountId: string, label: string, status: DueItem['status'] = 'due'): DueItem => ({
  accountId,
  label,
  status,
  frequency: 'quarterly',
  leadDays: 3,
  availableFrom: '2026-11-14',
  lastPeriodEnd: '2026-06-30',
});

test('first email when a report becomes due; nothing for "soon"', () => {
  const p = planReminder([item('a', 'דוח רבעון 3/2026'), item('b', 'דוח נובמבר', 'soon')], [], '2026-12-06');
  assert.equal(p.send, true);
  assert.deepEqual(p.items.map((i) => [i.item.accountId, i.isNew]), [['a', true]]);
  assert.equal(planReminder([item('b', 'x', 'soon')], [], '2026-12-06').send, false);
});

test('no repeat within a week; a weekly reminder after that; a new report sends at once', () => {
  const log = [{ account_id: 'a', label: 'דוח רבעון 3/2026', last_sent_at: '2026-12-01T05:00:00Z' }];
  assert.equal(planReminder([item('a', 'דוח רבעון 3/2026')], log, '2026-12-06').send, false);
  assert.equal(planReminder([item('a', 'דוח רבעון 3/2026')], log, '2026-12-08').send, true);
  const withNew = planReminder([item('a', 'דוח רבעון 3/2026'), item('c', 'דוח נובמבר')], log, '2026-12-06');
  assert.equal(withNew.send, true);
  assert.deepEqual(withNew.items.map((i) => i.isNew), [false, true]);
  // The next quarter's report is a different label → new.
  assert.equal(planReminder([item('a', 'דוח רבעון 4/2026')], log, '2026-12-06').items[0].isNew, true);
});

test('email lists each report with its upload link, escapes names, has no amounts', () => {
  const e = buildReminderEmail(
    [
      { accountName: 'פנסיה <הראל>', label: 'דוח רבעון 3/2026', availableFrom: '2026-11-14', isNew: true, url: 'https://app.example/import?accountId=a' },
      { accountName: 'עו"ש מזרחי', label: 'דוח נובמבר', availableFrom: '2026-12-03', isNew: false, url: 'https://app.example/import?accountId=b' },
    ],
    'https://app.example/settings',
  );
  assert.equal(e.subject, 'BlendIt: 2 דוחות חדשים להעלאה');
  assert.ok(e.html.includes('href="https://app.example/import?accountId=a"'));
  assert.ok(e.html.includes('פנסיה &lt;הראל&gt;') && !e.html.includes('<הראל>'));
  assert.ok(e.html.includes('זמין מאז 14/11/2026'));
  assert.ok(e.text.includes('עו"ש מזרחי: דוח נובמבר'));
  assert.ok(!/₪/.test(e.html + e.text));
  assert.equal(buildReminderEmail([{ accountName: 'משכנתא', label: 'דוח שנתי 2025', availableFrom: '2026-03-01', isNew: true, url: 'u' }], 's').subject, 'BlendIt: דוח חדש להעלאה – משכנתא');
});

test('sample email: with nothing due it says so; with items the subject is marked', () => {
  const empty = buildReminderEmail([], 'https://app.example/settings', true);
  assert.equal(empty.subject, 'BlendIt: מייל לדוגמה');
  assert.ok(empty.html.includes('כרגע אין דוחות'));
  const one = buildReminderEmail([{ accountName: 'משכנתא', label: 'דוח שנתי 2025', availableFrom: '2026-03-01', isNew: true, url: 'u' }], 's', true);
  assert.ok(one.subject.startsWith('[לדוגמה] '));
});

test('each report comes with short steps and the company site when known', async () => {
  const { reportGuide } = await import('../src/lib/reportGuide');
  assert.equal(reportGuide('bank', 'mizrahi').site?.url, 'https://www.mizrahi-tefahot.co.il');
  assert.equal(reportGuide('pension', 'הראל').site?.label, 'הר הכסף');
  assert.equal(reportGuide('mortgage', null).site, null);
  const g = reportGuide('credit_card', 'max');
  const e = buildReminderEmail([{ accountName: 'מקס', label: 'דוח נובמבר', availableFrom: '2026-12-03', isNew: true, url: 'https://app/import?accountId=c', ...g }], 's');
  assert.ok(e.html.includes('איך מוציאים את הדוח') && e.html.includes('href="https://www.max.co.il"'));
  assert.ok(e.text.includes('1. נכנסים לאתר חברת האשראי'));
});

test('early email: once, only for a reminder a week or more ahead', () => {
  const soon = { ...item('p', 'דוח רבעון 4/2026', 'soon'), leadDays: 60, availableFrom: '2027-02-14' };
  const p = planReminder([soon], [], '2026-12-20');
  assert.equal(p.send, true);
  assert.deepEqual(p.items.map((i) => [i.item.accountId, i.early]), [['p', true]]);
  // Logged as early: no second early email; the due email still comes on the day.
  const log = [{ account_id: 'p', label: 'early:דוח רבעון 4/2026', last_sent_at: '2026-12-20T05:00:00Z' }];
  assert.equal(planReminder([soon], log, '2026-12-27').send, false);
  assert.equal(planReminder([{ ...soon, status: 'due' }], log, '2027-02-14').send, true);
  // A 3-day reminder stays in the app.
  assert.equal(planReminder([{ ...soon, leadDays: 3 }], [], '2027-02-12').send, false);
  const mail = buildReminderEmail([{ accountName: 'פנסיה', label: 'דוח רבעון 4/2026', availableFrom: '2027-02-14', isNew: true, early: true, url: 'https://x/upload' }], 'https://x/settings');
  assert.match(mail.subject, /בקרוב/);
  assert.match(mail.text, /יהיה זמין ב-14\/02\/2027/);
  assert.doesNotMatch(mail.text, /זמין מאז/);
});
