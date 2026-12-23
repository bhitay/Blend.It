import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRenewalEmail,
  classify,
  insuredPeople,
  isHarHabituach,
  monthlyTotal,
  nextRenewal,
  parseHarHabituach,
  parsePeriod,
  planImport,
  planRenewals,
  policyInsights,
  shortInsurer,
  type Policy,
} from '../src/lib/insurance';

// The layout of the "הר הביטוח" Excel export (a title row, then the header).
const HAR = [
  ['פירוט הביטוחים שלך'],
  [],
  ['תעודת זהות', 'ענף ראשי', 'ענף (משני)', 'סוג מוצר', 'חברה', 'תקופת ביטוח', 'פרטים נוספים', 'פרמיה בש"ח', 'סוג פרמיה', 'מספר פוליסה', 'סיווג תכנית'],
  ['012345678', 'ביטוח בריאות', 'ניתוחים בישראל', 'פוליסת בריאות', 'הראל חברה לביטוח בע"מ', '01/03/2020 - 28/02/2080', '', '125.40', 'חודשית', '99887766', 'פרט'],
  ['012345678', 'ביטוח בריאות', 'ניתוחים בישראל', 'פוליסת בריאות', 'מגדל חברה לביטוח בע"מ', '01/06/2022 - 31/05/2082', '', '98', 'חודשית', '55443322', 'פרט'],
  ['012345678', 'ביטוח חיים', 'ריסק', 'ביטוח חיים למשכנתא', 'הפניקס חברה לביטוח בע"מ', '01/01/2021 - 01/01/2046', '', '64.10', 'חודשית', '11223344', 'פרט'],
  ['087654321', 'ביטוח כללי', 'דירה', 'מבנה ותכולה', 'כלל חברה לביטוח בע"מ', '15/01/2027 - 14/01/2028', '', '1,320', 'שנתית', '77665544', 'פרט'],
  ['087654321', 'ביטוח סיעודי', 'סיעודי', 'סיעוד פרטי', 'הראל חברה לביטוח בע"מ', '01/01/2019 - 01/01/2079', '', '48.2', 'חודשית', '66554433', 'פרט'],
  ['סה"כ', '', '', '', '', '', '', '1,655.70', '', '', ''],
];

const policy = (over: Partial<Policy>): Policy => ({
  id: 'p1',
  household_id: 'h',
  owner_user_id: 'u1',
  insured_label: null,
  type: 'health',
  insurer: 'הראל',
  product: null,
  premium: 100,
  premium_period: 'monthly',
  previous_premium: null,
  premium_changed_at: null,
  coverage: null,
  start_date: null,
  renewal_date: null,
  notes: null,
  source: 'manual',
  ...over,
});

test('a "הר הביטוח" export is recognized, and a bank statement is not', () => {
  assert.equal(isHarHabituach(HAR), true);
  assert.equal(isHarHabituach([['תאריך', 'תיאור', 'סכום'], ['01/12/2026', 'שופרסל', '-120']]), false);
});

test('reads every policy row, skips the total, and keeps no ID or policy number', () => {
  const rows = parseHarHabituach(HAR);
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((r) => [r.type, r.insurer, r.premium, r.premium_period]),
    [
      ['health', 'הראל', 125.4, 'monthly'],
      ['health', 'מגדל', 98, 'monthly'],
      ['mortgage_life', 'הפניקס', 64.1, 'monthly'],
      ['home', 'כלל', 1320, 'yearly'],
      ['ltc', 'הראל', 48.2, 'monthly'],
    ],
  );
  const text = JSON.stringify(rows.map(({ insuredKey: _, ...rest }) => rest));
  assert.ok(!/012345678|087654321|99887766|77665544/.test(text), 'no identifiers in what is saved');
});

test('only one-year policies get a renewal date', () => {
  const rows = parseHarHabituach(HAR);
  assert.equal(rows[3].renewal_date, '2028-01-14', 'home insurance renews at the end of its year');
  assert.equal(rows[0].renewal_date, null, 'a lifelong health policy has no renewal');
  assert.equal(rows[0].start_date, '2020-03-01');
});

test('people are told apart by their ID, shown only as the last 3 digits', () => {
  const people = insuredPeople(parseHarHabituach(HAR));
  assert.deepEqual(people.map((p) => [p.hint, p.count]), [['…678', 3], ['…321', 2]]);
});

test('company names and types', () => {
  assert.equal(shortInsurer('הראל חברה לביטוח בע"מ'), 'הראל');
  assert.equal(shortInsurer('מנורה מבטחים ביטוח בע"מ'), 'מנורה מבטחים');
  assert.equal(shortInsurer('AIG'), 'AIG');
  assert.equal(classify('ביטוח כללי רכב מקיף'), 'car');
  assert.equal(classify('אובדן כושר עבודה'), 'disability');
  assert.equal(classify('ביטוח חיים ריסק'), 'life');
  assert.equal(classify('ביטוח נסיעות לחו"ל'), 'travel');
  assert.deepEqual(parsePeriod('01/03/2020 - 28/02/2080'), { start: '2020-03-01', end: '2080-02-28' });
});

test('monthly cost: yearly premiums count as a twelfth', () => {
  assert.equal(monthlyTotal([policy({ premium: 100 }), policy({ premium: 1200, premium_period: 'yearly' }), policy({ premium: null })]), 200);
});

test('next renewal is the soonest one from today on', () => {
  const list = [policy({ id: 'a', renewal_date: '2026-12-01' }), policy({ id: 'b', renewal_date: '2027-03-01' }), policy({ id: 'c', renewal_date: '2027-01-10' })];
  assert.equal(nextRenewal(list, '2026-12-22')?.id, 'c');
});

test('import: new policies are added, a known one with a new premium keeps the old one', () => {
  const parsed = parseHarHabituach(HAR);
  const people = { '012345678': { owner_user_id: 'u1', insured_label: null }, '087654321': { owner_user_id: 'u2', insured_label: null } };
  const first = planImport(parsed, people, [], '2026-12-22');
  assert.equal(first.inserts.length, 5);
  assert.equal(first.updates.length, 0);

  const saved: Policy[] = first.inserts.map((p, i) => ({ ...p, id: `p${i}`, household_id: 'h' }));
  saved[0] = { ...saved[0], premium: 110 }; // last year's premium
  const again = planImport(parsed, people, saved, '2026-12-22');
  assert.equal(again.inserts.length, 0, 'nothing is added twice');
  assert.equal(again.unchanged, 4);
  assert.deepEqual(again.updates, [{ id: 'p0', changes: { premium: 125.4, premium_period: 'monthly', previous_premium: 110, premium_changed_at: '2026-12-22' } }]);
});

test('insights: the same cover at two companies, a premium rise, a renewal soon, a mortgage without life insurance', () => {
  const nameOf = () => 'איתי';
  const list = [
    policy({ id: 'a', insurer: 'הראל' }),
    policy({ id: 'b', insurer: 'מגדל חברה לביטוח' }),
    policy({ id: 'c', type: 'car', premium: 240, previous_premium: 200, premium_changed_at: '2026-10-01', renewal_date: '2027-01-05' }),
    policy({ id: 'd', type: 'health', owner_user_id: 'u2', insurer: 'כלל' }),
  ];
  const out = policyInsights(list, { today: '2026-12-22', hasMortgage: true, nameOf });
  assert.deepEqual(
    out.map((i) => [i.tone, i.title]),
    [
      ['warn', 'ייתכן כפל בביטוח בריאות'],
      ['warn', 'הפרמיה בביטוח רכב עלתה ב-20%'],
      ['info', 'ביטוח רכב מתחדש בעוד 14 ימים'],
      ['info', 'לא נמצא ביטוח חיים למשכנתא'],
    ],
  );
  assert.deepEqual(out[0].policyIds, ['a', 'b'], "another person's policy at a third company is not part of it");
  assert.equal(policyInsights([policy({ id: 'a' }), policy({ id: 'b' })], { today: '2026-12-22', hasMortgage: false, nameOf }).length, 0, 'two rows at the same company are not a double');
});

test('renewal emails: a month before, then a week before, never twice', () => {
  const p = [policy({ id: 'a', renewal_date: '2027-01-15' })];
  assert.deepEqual(planRenewals(p, [], '2026-12-01'), [], 'more than a month away');
  assert.deepEqual(planRenewals(p, [], '2026-12-22').map((r) => [r.stage, r.days]), [['month', 24]]);
  const afterMonth = [{ policy_id: 'a', renewal_date: '2027-01-15', stage: 'month' as const }];
  assert.deepEqual(planRenewals(p, afterMonth, '2026-12-23'), []);
  assert.deepEqual(planRenewals(p, afterMonth, '2027-01-09').map((r) => r.stage), ['week']);
  assert.deepEqual(planRenewals(p, [...afterMonth, { policy_id: 'a', renewal_date: '2027-01-15', stage: 'week' }], '2027-01-12'), []);
  assert.deepEqual(planRenewals(p, [], '2027-01-16'), [], 'past renewals are not emailed');
});

test('the renewal email has the dates and a link, and no amounts', () => {
  const items = planRenewals([policy({ id: 'a', type: 'car', premium: 2400, renewal_date: '2027-01-05' })], [], '2026-12-22');
  const email = buildRenewalEmail(items, 'https://app.example/insurance', 'https://app.example/settings');
  assert.equal(email.subject, 'BlendIt: ביטוח רכב (הראל) מתחדש בקרוב');
  assert.match(email.text, /05\/01\/2027/);
  assert.match(email.html, /https:\/\/app\.example\/insurance/);
  assert.ok(!/2400|2,400/.test(email.html + email.text));
});
