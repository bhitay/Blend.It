import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spendingDigest, toPoints, type MerchantCategory } from '../src/lib/quickInsights';

const cats: Record<string, MerchantCategory> = {
  'שופרסל דיל': { category: 'מזון וסופר', is_fixed: false, is_transfer: false },
  NETFLIX: { category: 'מנויים ודיגיטל', is_fixed: true, is_transfer: false },
  משכורת: { category: 'משכורת', is_fixed: false, is_transfer: false },
  'ישראכרט 1234567890': { category: 'תשלום כרטיס אשראי', is_fixed: false, is_transfer: true },
};

test('spending digest: income, spending by category, transfers apart, refunds reduce spending', () => {
  const d = spendingDigest(
    [
      { date: '2026-10-03', amount: -300, description: 'שופרסל דיל' },
      { date: '2026-10-20', amount: 50, description: 'שופרסל דיל' }, // refund
      { date: '2026-10-05', amount: -55, description: 'NETFLIX' },
      { date: '2026-11-05', amount: -55, description: 'NETFLIX' },
      { date: '2026-11-01', amount: 14000, description: 'משכורת' },
      { date: '2026-11-10', amount: -4000, description: 'ישראכרט 1234567890' },
      { date: '2026-11-12', amount: -80, description: 'חנות לא ידועה' },
    ],
    (desc) => cats[desc],
    'bank',
  );
  assert.equal(d.period_from, '2026-10-03');
  assert.equal(d.period_to, '2026-11-12');
  assert.equal(d.months, 2);
  assert.equal(d.income, 14000);
  assert.equal(d.transfers, 4000);
  assert.equal(d.expenses, 250 + 110 + 80);
  assert.equal(d.fixed, 110);
  assert.equal(d.net, 14000 - 440);
  assert.deepEqual(d.by_category.map((c) => [c.category, c.amount]), [['מזון וסופר', 250], ['מנויים ודיגיטל', 110], ['לא מסווג', 80]]);
  assert.deepEqual(d.recurring, [{ merchant: 'NETFLIX', months: 2, avg_amount: 55 }]);
  assert.equal(d.largest[0].merchant, 'שופרסל דיל');
  // Card bill with an account number: a transfer, and never listed among merchants.
  assert.ok(!JSON.stringify(d).includes('1234567890'));
});

test('spending digest masks long numbers in merchant names', () => {
  const d = spendingDigest([{ date: '2026-11-01', amount: -100, description: 'העברה לחשבון 123456789' }], () => undefined, 'bank');
  assert.equal(d.top_merchants[0].merchant, 'העברה לחשבון •••6789');
});

test('a paragraph becomes one bullet per sentence; decimals and percents stay intact', () => {
  assert.deepEqual(toPoints('יעד מקובל הוא לפחות 10%–20%. כדאי לבדוק את 0.5% מהצבירה.'), ['יעד מקובל הוא לפחות 10%–20%.', 'כדאי לבדוק את 0.5% מהצבירה.']);
  assert.deepEqual(toPoints('משפט אחד בלי נקודה'), ['משפט אחד בלי נקודה']);
});
