import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, arrivalDate, incomesFor, monthFlow, type RecurringIncome } from '../src/lib/cashflow';

const income = (o: Partial<RecurringIncome> = {}): RecurringIncome => ({
  id: 'i1', household_id: 'h', owner_user_id: 'u1', type: 'salary', label: 'משכורת', amount: 12000, day_of_month: 10, start_month: '2026-10-01', end_month: null, ...o,
});

test('months: add across years, the 31st in a short month', () => {
  assert.equal(addMonths('2026-12-01', 1), '2027-01-01');
  assert.equal(addMonths('2026-01-01', -1), '2025-12-01');
  assert.equal(arrivalDate({ day_of_month: 31 }, '2027-02-01'), '2027-02-28');
  assert.equal(arrivalDate({ day_of_month: 9 }, '2026-12-01'), '2026-12-09');
});

test('a recurring income counts every month from its start, by itself', () => {
  const list = [income()];
  assert.equal(incomesFor(list, [], '2026-09-01', '2026-12-23').length, 0, 'before it started');
  for (const m of ['2026-10-01', '2026-11-01', '2026-12-01', '2027-06-01']) assert.equal(incomesFor(list, [], m, '2026-12-23')[0].amount, 12000);
  assert.equal(incomesFor([income({ end_month: '2026-11-01' })], [], '2026-12-01', '2026-12-23').length, 0, 'ended');
});

test('a month that differed (or came from the payslip) replaces the usual amount', () => {
  const months = [{ income_id: 'i1', month: '2026-12-01', amount: 13500, gross: 18900, source: 'payslip' as const }];
  const [dec] = incomesFor([income()], months, '2026-12-01', '2026-12-23');
  assert.deepEqual([dec.amount, dec.gross, dec.changed, dec.fromPayslip, dec.arrived], [13500, 18900, true, true, true]);
  const [jan] = incomesFor([income()], months, '2027-01-01', '2026-12-23');
  assert.deepEqual([jan.amount, jan.changed, jan.arrived], [12000, false, false]);
});

const accounts = [
  { id: 'card1', kind: 'credit_card', name: 'מקס של איתי' },
  { id: 'mort', kind: 'mortgage', name: 'משכנתא', details: { monthly_payment: 3900 } },
  { id: 'flat', kind: 'real_estate', name: 'דירה בחיפה', details: { usage: 'investment', monthly_rent: 4500, monthly_expenses: 600 } },
  { id: 'home', kind: 'real_estate', name: 'הבית', details: { usage: 'residence' } },
  { id: 'bank', kind: 'bank', name: 'עו"ש' },
];
const cardTransactions = [
  { account_id: 'card1', date: '2026-12-03', amount: -1200, is_transfer: false },
  { account_id: 'card1', date: '2026-12-05', amount: 200, is_transfer: false }, // refund
  { account_id: 'card1', date: '2026-12-06', amount: -5000, is_transfer: true }, // not spending
  { account_id: 'card1', date: '2026-11-28', amount: -900, is_transfer: false }, // last month
];

test("the month's picture: incomes and rent in, fixed and cards out", () => {
  const f = monthFlow({
    month: '2026-12-01', today: '2026-12-23', incomes: [income()], incomeMonths: [], accounts,
    policies: [{ premium: 120, premium_period: 'monthly' }, { premium: 1200, premium_period: 'yearly' }], cardTransactions,
  });
  assert.deepEqual(f.rent.map((r) => r.amount), [4500]);
  assert.deepEqual(f.fixed.map((x) => [x.key, x.amount]), [['insurance', 220], ['mortgage-mort', 3900], ['property-flat', 600]]);
  assert.deepEqual(f.cards.map((c) => c.amount), [1000]);
  assert.equal(f.totalIn, 16500);
  assert.equal(f.totalOut, 5720);
  assert.equal(f.left, 10780);
});

test("rent entered as a recurring income isn't counted twice", () => {
  const f = monthFlow({
    month: '2026-12-01', today: '2026-12-23', incomes: [income(), income({ id: 'r', type: 'rent', label: 'שכירות', amount: 4400 })],
    incomeMonths: [], accounts, policies: [], cardTransactions: [],
  });
  assert.equal(f.rent.length, 0);
  assert.equal(f.totalIn, 16400);
});
