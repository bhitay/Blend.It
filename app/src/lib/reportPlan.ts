// What a PDF report contains and what to do with each product in it.
// Pure (unit-tested); the import screen renders the plan and lets the user change it.

import type { AccountKind } from './accountKinds';

export type DocumentReport = {
  report_type:
    | 'pension' | 'study_fund' | 'provident' | 'investment_provident' | 'managers_insurance' | 'child_savings'
    | 'mortgage' | 'loan' | 'investments' | 'insurance' | 'payslip' | 'bank_statement' | 'other';
  institution: string | null;
  product_name: string | null;
  owner_name: string | null;
  account_hint: string | null;
  as_of: string | null;
  balance: number | null;
  monthly_deposit: number | null;
  return_ytd_pct: number | null;
  return_12m_pct: number | null;
  fee_balance_pct: number | null;
  fee_deposit_pct: number | null;
  fund_avg_fee_balance_pct: number | null;
  liquidity_date: string | null;
  monthly_payment: number | null;
  end_date: string | null;
  tracks: { name: string; balance: number | null; interest_rate_pct: number | null; indexation: string | null; end_date: string | null }[];
  highlights: string[];
};

export const REPORT_LABELS: Record<DocumentReport['report_type'], string> = {
  pension: 'קרן פנסיה',
  study_fund: 'קרן השתלמות',
  provident: 'קופת גמל',
  investment_provident: 'גמל להשקעה',
  managers_insurance: 'ביטוח מנהלים',
  child_savings: 'חיסכון לכל ילד',
  mortgage: 'משכנתא',
  loan: 'הלוואה',
  investments: 'תיק השקעות',
  insurance: 'פוליסת חיסכון',
  payslip: 'תלוש שכר',
  bank_statement: 'דוח בנק',
  other: 'מסמך אחר',
};

/** Report types that represent an account with a balance. */
export const REPORT_ACCOUNT_KIND: Partial<Record<DocumentReport['report_type'], AccountKind>> = {
  pension: 'pension',
  study_fund: 'study_fund',
  provident: 'provident',
  investment_provident: 'investment_provident',
  managers_insurance: 'managers_insurance',
  child_savings: 'child_savings',
  insurance: 'insurance',
  mortgage: 'mortgage',
  loan: 'loan',
  investments: 'investment',
};

export type PlannedProduct = {
  report: DocumentReport;
  /** The account kind it updates, or null (payslip, other: kept as a record only). */
  kind: AccountKind | null;
  /** Uploaded from one product's heading, but this is a different product: ask before saving. */
  unexpected: boolean;
  /** Saved unless the user unticks it. Unexpected products start unticked. */
  include: boolean;
};

export function planReport(
  products: DocumentReport[],
  expected: AccountKind | null,
): { items: PlannedProduct[]; expectedFound: boolean } {
  const items = products.map((report) => {
    const kind = REPORT_ACCOUNT_KIND[report.report_type] ?? null;
    const unexpected = expected != null && kind !== expected;
    return { report, kind, unexpected, include: !unexpected };
  });
  return { items, expectedFound: expected == null || items.some((i) => i.kind === expected) };
}
