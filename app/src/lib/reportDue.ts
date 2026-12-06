// When is a new report expected for each account? Pure (unit-tested).
//
// Based on the period the last report covers (not the upload date): a report for the
// quarter ending 30/09 that was uploaded in January means the December report is
// already out. A new report counts as available a while after its period ends:
//   monthly   (bank, card)                 – 3 days after the month ends
//   quarterly (pension, study fund, gemel…) – 45 days after the quarter ends
//   yearly    (mortgage, loan)              – 60 days after the year ends
// 'soon' starts 10 days before that, 'due' on the day itself.

import type { AccountKind } from './accountKinds';

export type Frequency = 'monthly' | 'quarterly' | 'yearly' | 'none';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  monthly: 'חודשי',
  quarterly: 'רבעוני',
  yearly: 'שנתי',
  none: 'בלי תזכורת',
};

const DEFAULT: Partial<Record<AccountKind, Frequency>> = {
  bank: 'monthly',
  credit_card: 'monthly',
  pension: 'quarterly',
  managers_insurance: 'quarterly',
  insurance: 'quarterly',
  study_fund: 'quarterly',
  provident: 'quarterly',
  investment_provident: 'quarterly',
  child_savings: 'quarterly',
  investment: 'quarterly',
  mortgage: 'yearly',
  loan: 'yearly',
};

export function defaultFrequency(kind: AccountKind): Frequency {
  return DEFAULT[kind] ?? 'none';
}

const GRACE_DAYS: Record<Exclude<Frequency, 'none'>, number> = { monthly: 3, quarterly: 45, yearly: 60 };
export const SOON_DAYS = 10;

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
const addDays = (s: string, n: number) => iso(new Date(parse(s).getTime() + n * 86_400_000));
const endOfMonth = (y: number, m: number) => iso(new Date(Date.UTC(y, m + 1, 0))); // m: 0-11

/** The next report after one covering up to `lastPeriodEnd`. */
export function nextReport(lastPeriodEnd: string, freq: Frequency): { periodEnd: string; availableFrom: string; label: string } | null {
  if (freq === 'none') return null;
  // The period that contains the day after the last report: a partial month/quarter still counts.
  const d = parse(addDays(lastPeriodEnd, 1));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  let periodEnd: string;
  let label: string;
  if (freq === 'monthly') {
    periodEnd = endOfMonth(y, m);
    label = `דוח ${MONTHS[m]}`;
  } else if (freq === 'quarterly') {
    const q = Math.floor(m / 3);
    periodEnd = endOfMonth(y, q * 3 + 2);
    label = `דוח רבעון ${q + 1}/${y}`;
  } else {
    periodEnd = endOfMonth(y, 11);
    label = `דוח שנתי ${y}`;
  }
  return { periodEnd, availableFrom: addDays(periodEnd, GRACE_DAYS[freq]), label };
}

export type DueStatus = 'due' | 'soon' | 'ok';

export function dueStatus(availableFrom: string, today: string): DueStatus {
  if (today >= availableFrom) return 'due';
  if (today >= addDays(availableFrom, -SOON_DAYS)) return 'soon';
  return 'ok';
}

export type DueItem = {
  accountId: string;
  status: DueStatus;
  frequency: Frequency;
  label: string;
  availableFrom: string;
  lastPeriodEnd: string;
};

type AccountLike = { id: string; kind: AccountKind; archived?: boolean; details?: { report_frequency?: Frequency | null } | null };
type ImportLike = { account_id: string | null; period_end: string | null; created_at: string };

/**
 * One entry per account that has had at least one upload and has a reminder frequency,
 * most urgent first ('due', then 'soon', then 'ok'; earliest date first within each).
 */
export function reportsDue(accounts: AccountLike[], imports: ImportLike[], today: string): DueItem[] {
  const last = new Map<string, string>();
  for (const i of imports) {
    if (!i.account_id) continue;
    const end = (i.period_end ?? i.created_at).slice(0, 10);
    if (!last.has(i.account_id) || end > last.get(i.account_id)!) last.set(i.account_id, end);
  }
  const rank: Record<DueStatus, number> = { due: 0, soon: 1, ok: 2 };
  return accounts
    .filter((a) => !a.archived && last.has(a.id))
    .flatMap((a): DueItem[] => {
      const frequency = a.details?.report_frequency ?? defaultFrequency(a.kind);
      const next = nextReport(last.get(a.id)!, frequency);
      if (!next) return [];
      return [{ accountId: a.id, status: dueStatus(next.availableFrom, today), frequency, label: next.label, availableFrom: next.availableFrom, lastPeriodEnd: last.get(a.id)! }];
    })
    .sort((x, y) => rank[x.status] - rank[y.status] || x.availableFrom.localeCompare(y.availableFrom));
}
