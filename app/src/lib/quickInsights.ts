// "Analyze only": insights on a file the family does NOT save. Pure functions (unit-tested).
//
// For a bank / card export, the transactions stay on the device. Only this digest goes to the
// AI: totals by category, the top merchants (names masked), the largest charges and the
// recurring ones. No dates of single purchases beyond the largest few, no account numbers.

import { isIncomeCategory } from './categories';
import { maskIdentifiers } from './mask';

type Txn = { date: string; amount: number; description: string };
export type MerchantCategory = { category: string; is_fixed: boolean; is_transfer: boolean };

export type SpendingDigest = {
  source: 'bank' | 'credit_card';
  period_from: string;
  period_to: string;
  months: number;
  transactions: number;
  income: number;
  expenses: number;
  net: number;
  /** Transfers (card bills paid from the bank, savings deposits): not spending, shown apart. */
  transfers: number;
  fixed: number;
  variable: number;
  by_category: { category: string; amount: number; share: number; is_fixed: boolean }[];
  top_merchants: { merchant: string; amount: number; count: number }[];
  largest: { date: string; merchant: string; amount: number }[];
  /** Same merchant charged in 2+ different months: subscriptions, standing orders. */
  recurring: { merchant: string; months: number; avg_amount: number }[];
};

const r0 = (n: number) => Math.round(n);

export function spendingDigest(
  txns: Txn[],
  categoryOf: (description: string) => MerchantCategory | undefined,
  source: 'bank' | 'credit_card',
): SpendingDigest {
  const dates = txns.map((t) => t.date.slice(0, 10)).sort();
  const from = dates[0] ?? '';
  const to = dates[dates.length - 1] ?? '';
  const monthsSet = new Set(dates.map((d) => d.slice(0, 7)));

  let income = 0;
  let transfers = 0;
  let fixed = 0;
  let variable = 0;
  const cats = new Map<string, { amount: number; is_fixed: boolean }>();
  const merchants = new Map<string, { amount: number; count: number; months: Set<string> }>();
  const spendLines: { date: string; merchant: string; amount: number }[] = [];

  for (const t of txns) {
    const c = categoryOf(t.description);
    const name = maskIdentifiers(t.description.trim());
    if (c?.is_transfer) {
      transfers += Math.abs(t.amount);
      continue;
    }
    if (t.amount > 0 && (isIncomeCategory(c?.category) || !c)) {
      income += t.amount;
      continue;
    }
    // Spending; a refund (positive, in a spending category) reduces its category.
    const spent = -t.amount;
    const category = c?.category ?? 'לא מסווג';
    const isFixed = c?.is_fixed ?? false;
    const cur = cats.get(category) ?? { amount: 0, is_fixed: isFixed };
    cur.amount += spent;
    cats.set(category, cur);
    if (isFixed) fixed += spent;
    else variable += spent;
    if (spent > 0) {
      const m = merchants.get(name) ?? { amount: 0, count: 0, months: new Set<string>() };
      m.amount += spent;
      m.count += 1;
      m.months.add(t.date.slice(0, 7));
      merchants.set(name, m);
      spendLines.push({ date: t.date.slice(0, 10), merchant: name, amount: spent });
    }
  }

  const expenses = fixed + variable;
  const by_category = [...cats]
    .filter(([, v]) => v.amount > 0)
    .map(([category, v]) => ({ category, amount: r0(v.amount), share: expenses ? Math.round((v.amount / expenses) * 1000) / 1000 : 0, is_fixed: v.is_fixed }))
    .sort((a, b) => b.amount - a.amount);

  return {
    source,
    period_from: from,
    period_to: to,
    months: monthsSet.size,
    transactions: txns.length,
    income: r0(income),
    expenses: r0(expenses),
    net: r0(income - expenses),
    transfers: r0(transfers),
    fixed: r0(fixed),
    variable: r0(variable),
    by_category,
    top_merchants: [...merchants]
      .map(([merchant, m]) => ({ merchant, amount: r0(m.amount), count: m.count }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 12),
    largest: spendLines
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((l) => ({ ...l, amount: r0(l.amount) })),
    recurring: [...merchants]
      .filter(([, m]) => m.months.size >= 2)
      .map(([merchant, m]) => ({ merchant, months: m.months.size, avg_amount: r0(m.amount / m.count) }))
      .sort((a, b) => b.avg_amount - a.avg_amount)
      .slice(0, 15),
  };
}

export type Advice = {
  title: string;
  summary: string;
  figures: { label: string; value: string }[];
  findings: { level: 'good' | 'warn' | 'info'; title: string; points: string[]; action: string | null }[];
};

/** A paragraph → short bullets, one per sentence (for the rule-based insights). */
export function toPoints(body: string): string[] {
  return body
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
