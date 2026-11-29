// Property figures. Pure functions (unit-tested).

import type { Account } from './api';

export type MortgageInfo = { id: string; balance: number | null; monthlyPayment: number | null };

export type PropertyMetrics = {
  value: number | null;
  mortgageBalance: number;
  equity: number | null;
  /** Loan-to-value, % (mortgage balance / value). */
  ltvPct: number | null;
  appreciation: number | null;
  appreciationPct: number | null;
  /** Investment only. */
  grossYieldPct: number | null;
  netYieldPct: number | null;
  /** Rent − expenses − mortgage payments, per month. */
  monthlyCashFlow: number | null;
  mortgagePayment: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function propertyMetrics(property: Pick<Account, 'balance' | 'details'>, mortgages: MortgageInfo[]): PropertyMetrics {
  const d = property.details ?? {};
  const value = property.balance == null ? null : Math.abs(property.balance);
  const linked = mortgages.filter((m) => (d.mortgage_account_ids ?? []).includes(m.id));
  const mortgageBalance = linked.reduce((s, m) => s + Math.abs(m.balance ?? 0), 0);
  const mortgagePayment = linked.reduce((s, m) => s + Math.abs(m.monthlyPayment ?? 0), 0);
  const equity = value == null ? null : value - mortgageBalance;
  const ltvPct = value ? r1((mortgageBalance / value) * 100) : null;
  const appreciation = value != null && d.purchase_price ? value - d.purchase_price : null;
  const appreciationPct = appreciation != null && d.purchase_price ? r1((appreciation / d.purchase_price) * 100) : null;

  const investment = d.usage === 'investment';
  const rent = investment ? (d.monthly_rent ?? null) : null;
  const expenses = investment ? (d.monthly_expenses ?? 0) : 0;
  const grossYieldPct = rent != null && value ? r1(((rent * 12) / value) * 100) : null;
  const netYieldPct = rent != null && value ? r1((((rent - expenses) * 12) / value) * 100) : null;
  const monthlyCashFlow = rent != null ? Math.round(rent - expenses - mortgagePayment) : null;

  return { value, mortgageBalance, equity, ltvPct, appreciation, appreciationPct, grossYieldPct, netYieldPct, monthlyCashFlow, mortgagePayment };
}

/** Mortgages that no property points to (they need an "add property" prompt). */
export function unlinkedMortgages(accounts: Pick<Account, 'id' | 'kind' | 'archived' | 'details'>[]): string[] {
  const linked = new Set(accounts.filter((a) => a.kind === 'real_estate').flatMap((a) => a.details?.mortgage_account_ids ?? []));
  return accounts.filter((a) => a.kind === 'mortgage' && !a.archived && !linked.has(a.id)).map((a) => a.id);
}

/** "דירה – הרצל 12, תל אביב" */
export function propertyName(d: { street?: string | null; city?: string | null; usage?: string | null }): string {
  const place = [d.street?.trim(), d.city?.trim()].filter(Boolean).join(', ');
  const kind = d.usage === 'investment' ? 'דירה להשקעה' : 'דירת מגורים';
  return place ? `${kind} – ${place}` : kind;
}
