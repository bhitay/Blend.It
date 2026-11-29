import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAutoPropertyName, propertyMetrics, propertyName, streetName, unlinkedMortgages } from '../src/lib/property';

test('residence: equity, LTV and appreciation from the linked mortgage', () => {
  const m = propertyMetrics(
    { balance: 2_400_000, details: { usage: 'residence', purchase_price: 1_800_000, mortgage_account_ids: ['m1'] } },
    [{ id: 'm1', balance: 905_000, monthlyPayment: 5200 }, { id: 'm2', balance: 300_000, monthlyPayment: 1500 }],
  );
  assert.equal(m.mortgageBalance, 905_000, 'only the linked mortgage');
  assert.equal(m.equity, 1_495_000);
  assert.equal(m.ltvPct, 37.7);
  assert.equal(m.appreciation, 600_000);
  assert.equal(m.appreciationPct, 33.3);
  assert.equal(m.grossYieldPct, null, 'no yield for a home');
  assert.equal(m.monthlyCashFlow, null);
});

test('investment: gross / net yield and monthly cash flow after the mortgage payment', () => {
  const m = propertyMetrics(
    { balance: 1_500_000, details: { usage: 'investment', monthly_rent: 5000, monthly_expenses: 600, mortgage_account_ids: ['m1'] } },
    [{ id: 'm1', balance: 900_000, monthlyPayment: 4800 }],
  );
  assert.equal(m.grossYieldPct, 4);
  assert.equal(m.netYieldPct, 3.5);
  assert.equal(m.monthlyCashFlow, -400, 'rent 5000 − 600 − 4800');
  assert.equal(m.equity, 600_000);
});

test('no value / no mortgage', () => {
  const m = propertyMetrics({ balance: null, details: null }, []);
  assert.equal(m.equity, null);
  assert.equal(m.ltvPct, null);
  assert.equal(propertyMetrics({ balance: 1_000_000, details: {} }, []).equity, 1_000_000);
});

test('mortgages without a property are found; archived ones are ignored', () => {
  const accounts = [
    { id: 'm1', kind: 'mortgage', archived: false, details: null },
    { id: 'm2', kind: 'mortgage', archived: false, details: null },
    { id: 'm3', kind: 'mortgage', archived: true, details: null },
    { id: 'p1', kind: 'real_estate', archived: false, details: { mortgage_account_ids: ['m1'] } },
  ] as const;
  assert.deepEqual(unlinkedMortgages(accounts as never), ['m2']);
});

test('property names: just the street name', () => {
  assert.equal(propertyName({ street: 'רחוב יואב 15', city: 'חיפה' }), 'דירה ברח׳ יואב');
  assert.equal(propertyName({ street: 'יואב 15', city: 'חיפה' }), 'דירה ברח׳ יואב');
  assert.equal(propertyName({ street: "רח' הרצל 12א" }), 'דירה ברח׳ הרצל');
  assert.equal(propertyName({ street: 'שדרות בן גוריון 3' }), 'דירה ברח׳ שדרות בן גוריון');
  assert.equal(propertyName({ street: '', city: 'חיפה' }), 'דירה בחיפה');
  assert.equal(propertyName({}), 'דירה');
  assert.equal(streetName('15'), null);
});

test('old automatic names are recognised (and replaced); names the user typed are kept', () => {
  const d = { street: 'הרצל 12', city: 'חיפה' };
  assert.equal(isAutoPropertyName('דירה להשקעה – הרצל 12, חיפה', d), true);
  assert.equal(isAutoPropertyName('דירת מגורים', d), true);
  assert.equal(isAutoPropertyName('דירה ברח׳ הרצל', d), true);
  assert.equal(isAutoPropertyName('הדירה של סבתא', d), false);
});

import { propertyOfMortgage } from '../src/lib/property';

test('the property a mortgage belongs to', () => {
  const accounts = [
    { id: 'p1', kind: 'real_estate', details: { mortgage_account_ids: ['m1', 'm2'] } },
    { id: 'm1', kind: 'mortgage', details: null },
    { id: 'm3', kind: 'mortgage', details: null },
  ];
  assert.equal(propertyOfMortgage(accounts as never, 'm2')?.id, 'p1');
  assert.equal(propertyOfMortgage(accounts as never, 'm3'), null);
});
