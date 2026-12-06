import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planReport, type DocumentReport } from '../src/lib/reportPlan';

const r = (report_type: DocumentReport['report_type']) => ({ report_type }) as DocumentReport;

test('no heading: everything is saved', () => {
  const { items, expectedFound } = planReport([r('pension'), r('study_fund')], null);
  assert.deepEqual(items.map((i) => [i.kind, i.include, i.unexpected]), [['pension', true, false], ['study_fund', true, false]]);
  assert.equal(expectedFound, true);
});

test('uploaded as pension, report also has a provident fund: ask about the provident fund', () => {
  const { items, expectedFound } = planReport([r('pension'), r('provident')], 'pension');
  assert.deepEqual(items.map((i) => [i.kind, i.include, i.unexpected]), [['pension', true, false], ['provident', false, true]]);
  assert.equal(expectedFound, true);
});

test('uploaded as pension, report is only a study fund: not found, and the study fund waits for a yes', () => {
  const { items, expectedFound } = planReport([r('study_fund')], 'pension');
  assert.equal(expectedFound, false);
  assert.deepEqual(items.map((i) => [i.include, i.unexpected]), [[false, true]]);
});

test('new kinds map to their own accounts', () => {
  const kinds = planReport([r('investment_provident'), r('managers_insurance'), r('child_savings'), r('insurance'), r('payslip')], null)
    .items.map((i) => i.kind);
  assert.deepEqual(kinds, ['investment_provident', 'managers_insurance', 'child_savings', 'insurance', null]);
});
