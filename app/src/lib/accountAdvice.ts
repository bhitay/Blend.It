// "AI insights" on an account the family already saved. The original file is never stored, so
// the AI gets what the app kept: the figures from the latest report, the balance over time and,
// for a bank account or card, a spending digest of the saved transactions. Pure (unit-tested).
//
// Not sent: the account's name (it may contain a person's name), owner, account numbers.

import { institutionLabel, KINDS, type AccountKind } from './accountKinds';
import type { AccountDetails } from './api';

type AccountLike = {
  kind: AccountKind;
  institution: string | null;
  is_liability: boolean;
  balance: number | null;
  balance_as_of: string | null;
  details: AccountDetails | null;
};

export type AccountSnapshot = {
  account_type: string;
  institution: string | null;
  is_debt: boolean;
  balance: number | null;
  balance_as_of: string | null;
  /** Figures from the latest uploaded report (already scrubbed of personal details when saved). */
  report: Partial<AccountDetails> | null;
  /** Last balance of each month, oldest first, up to 24 months. */
  balance_history: { month: string; balance: number }[];
  today: string;
};

const REPORT_FIELDS = [
  'product_name',
  'monthly_deposit',
  'return_ytd_pct',
  'return_12m_pct',
  'fee_balance_pct',
  'fee_deposit_pct',
  'fund_avg_fee_balance_pct',
  'liquidity_date',
  'monthly_payment',
  'end_date',
  'tracks',
  'highlights',
  'as_of',
] as const;

export function accountSnapshot(account: AccountLike, history: { as_of: string; balance: number }[], today: string): AccountSnapshot {
  const report: Partial<AccountDetails> = {};
  for (const k of REPORT_FIELDS) {
    const v = account.details?.[k];
    if (v != null && !(Array.isArray(v) && v.length === 0)) (report as Record<string, unknown>)[k] = v;
  }
  const byMonth = new Map<string, { as_of: string; balance: number }>();
  for (const h of history) {
    const m = h.as_of.slice(0, 7);
    const cur = byMonth.get(m);
    if (!cur || h.as_of > cur.as_of) byMonth.set(m, h);
  }
  const balance_history = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24)
    .map(([month, h]) => ({ month, balance: Math.round(Number(h.balance)) }));
  return {
    account_type: `${KINDS[account.kind].label} (${account.kind})`,
    institution: institutionLabel(account.institution),
    is_debt: account.is_liability,
    balance: account.balance == null ? null : Math.round(Number(account.balance)),
    balance_as_of: account.balance_as_of,
    report: Object.keys(report).length ? report : null,
    balance_history,
    today,
  };
}

/** Whether there's enough saved to say something useful. */
export function canAdvise(snapshot: AccountSnapshot, transactions: number): boolean {
  return transactions >= 10 || snapshot.report != null || snapshot.balance_history.length >= 3;
}
