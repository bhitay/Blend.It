import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highlightIcon, splitFigures } from '../src/lib/highlights';
import { accountInsights, buildInsights, previousMonths, summarizeMonth } from '../src/lib/insights';
import type { CategorizedTransaction, MonthlyCategoryTotal } from '../src/lib/imports';

const row = (month: string, category: string, net: number, is_fixed = false, transactions = 1): MonthlyCategoryTotal => ({
  month, category, is_fixed, net, income: net > 0 ? net : 0, expenses: net < 0 ? -net : 0, transactions,
});

test('previous months wrap the year', () => {
  assert.deepEqual(previousMonths('2026-02-01', 3), ['2026-01-01', '2025-12-01', '2025-11-01']);
});

test('month summary: income, fixed vs variable, refunds net out, uncategorized money-in counts as income', () => {
  const s = summarizeMonth([
    row('2026-11-01', 'משכורת', 20000),
    row('2026-11-01', 'לא מסווג', 3000), // e.g. a transfer in, not yet classified
    row('2026-11-01', 'משכנתא והלוואות', -5200, true),
    row('2026-11-01', 'מזון וסופר', -3100),
    row('2026-11-01', 'ביגוד והנעלה', 150), // refund larger than purchases
    row('2026-10-01', 'מזון וסופר', -9999),
  ], '2026-11-01');
  assert.equal(s.income, 23000);
  assert.equal(s.fixed, 5200);
  assert.equal(s.variable, 3100);
  assert.equal(s.net, 14700);
  assert.equal(s.categories[0].category, 'משכנתא והלוואות');
  assert.equal(s.uncategorized, 1);
});

const tx = (date: string, description: string, amount: number): CategorizedTransaction => ({
  id: date + description, date, description, amount, category: null, is_fixed: null, is_transfer: false,
});

test('insights: overspending, spike, recurring charges, bank fees, pension fees, study-fund liquidity', () => {
  const totals = [
    ...['2026-08-01', '2026-09-01', '2026-10-01'].flatMap((m) => [row(m, 'משכורת', 15000), row(m, 'מסעדות ובתי קפה', -800)]),
    row('2026-11-01', 'משכורת', 15000),
    row('2026-11-01', 'מסעדות ובתי קפה', -2000),
    row('2026-11-01', 'דיור ושכירות', -14000, true),
    row('2026-11-01', 'עמלות בנק', -45),
  ];
  const transactions = [
    tx('2026-11-05', 'נטפליקס', -54.9), tx('2026-10-05', 'נטפליקס', -54.9), tx('2026-09-05', 'נטפליקס', -54.9),
    tx('2026-11-07', 'שופרסל', -900), tx('2026-10-07', 'שופרסל', -400), tx('2026-09-07', 'שופרסל', -650), // varies: not "recurring"
  ];
  const ins = buildInsights({ month: '2026-11-01', totals, transactions });
  const titles = ins.map((i) => i.title).join(' | ');
  assert.match(titles, /יצא יותר ממה שנכנס/);
  assert.match(titles, /מסעדות ובתי קפה: עלייה של 150%/);
  assert.match(titles, /1 חיובים חוזרים/);
  assert.doesNotMatch(ins.find((i) => i.title.includes('חוזרים'))!.points.join(' '), /שופרסל/);
  assert.match(titles, /עמלות בנק/);
  // Cash flow only: nothing about pension / study fund fees here.
  assert.doesNotMatch(titles, /דמי ניהול|נזילה|תשואה/);
});

test('insights are short: a title, at most 2 points, each point short', () => {
  const totals = [row('2026-11-01', 'משכורת', 10000), row('2026-11-01', 'מזון וסופר', -9500), row('2026-11-01', 'עמלות בנק', -45)];
  const all = [
    ...buildInsights({ month: '2026-11-01', totals, transactions: [] }),
    ...accountInsights({ name: 'פנסיה', kind: 'pension', details: { fee_balance_pct: 0.4, fee_deposit_pct: 2, return_12m_pct: -2 } }, '2026-11-16'),
    ...accountInsights({ name: 'השתלמות', kind: 'study_fund', details: { fee_balance_pct: 0.3, liquidity_date: '2026-10-01' } }, '2026-11-16'),
  ];
  assert.ok(all.length >= 5);
  for (const i of all) {
    assert.ok(i.points.length <= 2, i.title);
    for (const p of [...i.points, i.action ?? '']) assert.ok(p.split(/\s+/).length <= 12, `too long: ${p}`);
  }
});

test('only known fee figures are shown (no "—%")', () => {
  const [i] = accountInsights({ name: 'פנסיה', kind: 'pension', details: { fee_balance_pct: 0.4 } }, '2026-11-16');
  assert.deepEqual(i.points[0], 'אצלכם: 0.4% מהצבירה');
});

test('account page: points to improve first, then exactly one good point', () => {
  const ins = accountInsights({ name: 'השתלמות', kind: 'study_fund', details: { fee_balance_pct: 0.3, return_12m_pct: 8, liquidity_date: '2027-03-01' } }, '2026-11-16');
  assert.deepEqual(ins.map((i) => i.level), ['info', 'good']);
  assert.equal(ins.at(-1)!.title, 'דמי ניהול סבירים');
  const bad = accountInsights({ name: 'פנסיה', kind: 'pension', details: { fee_balance_pct: 0.4, fee_deposit_pct: 2, return_12m_pct: 5 } }, '2026-11-16');
  assert.deepEqual(bad.map((i) => i.level), ['warn', 'good']);
  assert.match(bad[1].title, /תשואה של 5%/);
});

test('insights: good savings month, no spike without history', () => {
  const ins = buildInsights({
    month: '2026-11-01', transactions: [],
    totals: [row('2026-11-01', 'משכורת', 20000), row('2026-11-01', 'מזון וסופר', -4000)],
  });
  assert.equal(ins.length, 1);
  assert.equal(ins[0].level, 'good');
  assert.match(ins[0].title, /80%/);
});

test('account page: fee verdicts, negative return, missing report', () => {
  const t = (a: Parameters<typeof accountInsights>[0]) => accountInsights(a, '2026-11-16').map((i) => `${i.level}:${i.title}`);
  assert.deepEqual(t({ name: 'השתלמות הראל', kind: 'study_fund', details: { fee_balance_pct: 0.55, return_12m_pct: 9.1 } }), ['good:דמי ניהול סבירים'], 'one good point only');
  assert.match(t({ name: 'השתלמות הראל', kind: 'study_fund', details: { fee_balance_pct: 0.8 } })[0], /^warn:דמי ניהול גבוהים/);
  assert.match(t({ name: 'פנסיה', kind: 'pension', details: { fee_balance_pct: 0.1, fee_deposit_pct: 2 } })[0], /^warn/);
  assert.ok(t({ name: 'גמל', kind: 'provident', details: { fee_balance_pct: 0.4, return_12m_pct: -3 } }).some((x) => x.startsWith('info:תשואה שלילית')));
  assert.deepEqual(t({ name: 'פנסיה', kind: 'pension', details: null }), ['info:אין עדיין נתונים מדוח']);
  assert.deepEqual(t({ name: 'עו"ש', kind: 'bank', details: null }), []);
});

test('account page: paying more than the fund average (as stated in the report) is flagged', () => {
  const [i] = accountInsights({ name: 'השתלמות הראל', kind: 'study_fund', details: { fee_balance_pct: 0.6, fund_avg_fee_balance_pct: 0.55 } }, '2026-11-16');
  assert.equal(i.level, 'warn');
  assert.match(i.title, /מעל הממוצע בקופה/);
  const [ok] = accountInsights({ name: 'x', kind: 'study_fund', details: { fee_balance_pct: 0.5, fund_avg_fee_balance_pct: 0.55 } }, '2026-11-16');
  assert.equal(ok.level, 'good');
});

test('account page: a fee gap is shown in shekels a year', () => {
  // 100,000 at 0.5% vs 0.22% = 280; 1,500 a month at 6% vs 1.5% = 810.
  const [i] = accountInsights({ name: 'פנסיה', kind: 'pension', balance: 100000, details: { fee_balance_pct: 0.5, fee_deposit_pct: 6, monthly_deposit: 1500 } }, '2026-11-16');
  assert.equal(i.title, `דמי ניהול גבוהים: כ-₪${(1090).toLocaleString('he-IL')} בשנה מעל המקובל`);
  const [avg] = accountInsights({ name: 'x', kind: 'study_fund', balance: 200000, details: { fee_balance_pct: 0.58, fund_avg_fee_balance_pct: 0.5 } }, '2026-11-16');
  assert.equal(avg.title, 'מעל הממוצע בקופה: כ-₪160 בשנה');
  const [noBal] = accountInsights({ name: 'x', kind: 'pension', details: { fee_balance_pct: 0.5 } }, '2026-11-16');
  assert.equal(noBal.title, 'דמי ניהול גבוהים');
});

test('account page: an old report and a return since January', () => {
  const t = accountInsights({ name: 'x', kind: 'study_fund', details: { as_of: '2025-06-30', fee_balance_pct: 0.3, return_ytd_pct: 4 } }, '2026-11-16');
  assert.ok(t.some((i) => i.level === 'info' && i.title === 'הדוח מלפני 17 חודשים' && i.action === 'להעלות דוח עדכני'));
  assert.equal(t.filter((i) => i.level === 'good').length, 1);
  const fresh = accountInsights({ name: 'x', kind: 'study_fund', details: { as_of: '2026-09-30', fee_balance_pct: 0.7, return_ytd_pct: 4 } }, '2026-11-16');
  assert.ok(!fresh.some((i) => /הדוח מלפני/.test(i.title)));
  assert.equal(fresh.at(-1)!.title, 'תשואה של 4% מתחילת השנה');
});

test('report points: figures in bold, an icon by subject', () => {
  assert.deepEqual(splitFigures('דמי ניהול שנגבו השנה 2,683 ₪'), [
    { text: 'דמי ניהול שנגבו השנה ', figure: false },
    { text: '2,683 ₪', figure: true },
  ]);
  assert.deepEqual(
    splitFigures('דמי ניהול מהפקדה 6.00% לעומת ממוצע 1.51%').filter((p) => p.figure).map((p) => p.text),
    ['6.00%', '1.51%'],
  );
  assert.deepEqual(splitFigures('קצבה צפויה בגיל 67').filter((p) => p.figure), []);
  assert.equal(highlightIcon('דמי ניהול שנגבו השנה 2,683 ₪'), 'cash-outline');
  assert.equal(highlightIcon('עלות ביטוח נכות השנה 636 ₪'), 'shield-checkmark-outline');
  assert.equal(highlightIcon('קצבה חודשית צפויה בגיל 67: 8,305 ₪'), 'calendar-outline');
  assert.equal(highlightIcon('משהו אחר'), 'document-text-outline');
});
