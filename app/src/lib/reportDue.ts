// When is a new report expected for each account? Pure (unit-tested).
//
// Based on the period the last report covers (not the upload date): a report for the
// quarter ending 30/09 that was uploaded in January means the December report is
// already out. A new report counts as available a while after its period ends:
//   monthly   (bank, card)                 – 3 days after the month ends
//   quarterly (pension, study fund, gemel…) – 45 days after the quarter ends
//   yearly    (mortgage, loan)              – 60 days after the year ends
// 'soon' starts the household's "remind me before" days ahead (by default 3 days for monthly
// reports, a week for quarterly, a month for yearly), 'due' on the day itself.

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

/** The built-in frequency for a kind of account. */
export function builtInFrequency(kind: AccountKind): Frequency {
  return DEFAULT[kind] ?? 'none';
}

/** Kinds that get report reminders at all (the ones the household can tune in Settings). */
export const REMINDER_KINDS = Object.keys(DEFAULT) as AccountKind[];

/**
 * What a reminder is about: a kind of account, or 'policies' (re-importing the insurance list from
 * הר הביטוח, on the ביטוחים tab).
 */
export type ReminderKey = AccountKind | 'policies';
export const POLICIES = 'policies' as const;

/** The household's per-kind setting (households.report_frequencies), else the built-in one. */
export type KindFrequencies = Partial<Record<ReminderKey, Frequency>>;

const VALID: Frequency[] = ['monthly', 'quarterly', 'yearly', 'none'];

export function defaultFrequency(kind: ReminderKey, household: KindFrequencies | null | undefined = null): Frequency {
  const set = household?.[kind];
  return set && VALID.includes(set) ? set : kind === POLICIES ? 'yearly' : builtInFrequency(kind);
}

// --- how early to remind -----------------------------------------------------------------

/** Days before a report is out to start reminding (yellow card, red number, early email). */
export type KindLeadDays = Partial<Record<ReminderKey, number>>;
/** -1: no reminder at all. 0: on the day it's out. */
export const NO_REMINDER = -1;
export const LEAD_CHOICES = [0, 3, 7, 14, 30, 60, 90, NO_REMINDER] as const;

export function leadLabel(days: number): string {
  if (days === NO_REMINDER) return 'לא להזכיר';
  if (days === 0) return 'באותו יום';
  const named: Record<number, string> = { 7: 'שבוע', 14: 'שבועיים', 30: 'חודש', 60: 'חודשיים', 90: '3 חודשים' };
  return `${named[days] ?? `${days} ימים`} לפני`;
}

/** Built-in: insurance two months ahead; otherwise by how often the report comes out. */
export function builtInLead(kind: ReminderKey, frequency: Frequency): number {
  if (kind === POLICIES) return 60;
  return frequency === 'monthly' ? 3 : frequency === 'quarterly' ? 7 : 30;
}

export function leadDays(kind: ReminderKey, frequency: Frequency, household: KindLeadDays | null | undefined = null): number {
  const set = household?.[kind];
  return typeof set === 'number' && Number.isInteger(set) && set >= NO_REMINDER && set <= 365 ? set : builtInLead(kind, frequency);
}

/** Early emails go out only for a reminder a week or more ahead; shorter ones stay in the app. */
export const EARLY_EMAIL_MIN_DAYS = 7;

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

/**
 * A credit card with a billing day: the next file is due on the first billing day after the last
 * upload (or after the last charge in it, if that's later). "Soon" starts 3 days before.
 */
export function nextBilling(lastCovered: string, billingDay: number): { availableFrom: string; label: string } {
  const after = parse(lastCovered);
  for (let k = 0; k < 3; k++) {
    const y = after.getUTCFullYear();
    const m = after.getUTCMonth() + k;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const d = new Date(Date.UTC(y, m, Math.min(Math.max(1, billingDay), last)));
    if (iso(d) > lastCovered) return { availableFrom: iso(d), label: `חיוב ${MONTHS[d.getUTCMonth()]}` };
  }
  throw new Error('unreachable');
}

export type DueStatus = 'due' | 'soon' | 'ok';

export function dueStatus(availableFrom: string, today: string, soonDays = SOON_DAYS): DueStatus {
  if (today >= availableFrom) return 'due';
  if (today >= addDays(availableFrom, -soonDays)) return 'soon';
  return 'ok';
}

export type DueItem = {
  accountId: string;
  status: DueStatus;
  frequency: Frequency;
  /** Reminding starts this many days before availableFrom. */
  leadDays: number;
  label: string;
  availableFrom: string;
  lastPeriodEnd: string;
};

type AccountLike = { id: string; kind: AccountKind; archived?: boolean; details?: { report_frequency?: Frequency | null; billing_day?: number | null } | null };
type ImportLike = { account_id: string | null; period_end: string | null; created_at: string };

/**
 * One entry per account that has had at least one upload and has a reminder frequency
 * (the account's own setting, else the household's setting for its kind, else the built-in one),
 * most urgent first ('due', then 'soon', then 'ok'; earliest date first within each).
 */
export function reportsDue(
  accounts: AccountLike[],
  imports: ImportLike[],
  today: string,
  household: KindFrequencies | null = null,
  leads: KindLeadDays | null = null,
): DueItem[] {
  const last = new Map<string, string>();
  const uploaded = new Map<string, string>();
  for (const i of imports) {
    if (!i.account_id) continue;
    const end = (i.period_end ?? i.created_at).slice(0, 10);
    if (!last.has(i.account_id) || end > last.get(i.account_id)!) last.set(i.account_id, end);
    const at = i.created_at.slice(0, 10);
    if (!uploaded.has(i.account_id) || at > uploaded.get(i.account_id)!) uploaded.set(i.account_id, at);
  }
  const rank: Record<DueStatus, number> = { due: 0, soon: 1, ok: 2 };
  return accounts
    .filter((a) => !a.archived && last.has(a.id))
    .flatMap((a): DueItem[] => {
      const own = a.details?.report_frequency;
      const frequency = own && VALID.includes(own) ? own : defaultFrequency(a.kind, household);
      const lead = leadDays(a.kind, frequency, leads);
      if (lead === NO_REMINDER) return [];
      const billingDay = a.kind === 'credit_card' ? a.details?.billing_day : null;
      if (billingDay && frequency !== 'none') {
        const covered = [last.get(a.id)!, uploaded.get(a.id)!].sort().at(-1)!;
        const bill = nextBilling(covered, billingDay);
        return [{ accountId: a.id, status: dueStatus(bill.availableFrom, today, lead), frequency, leadDays: lead, label: bill.label, availableFrom: bill.availableFrom, lastPeriodEnd: last.get(a.id)! }];
      }
      const next = nextReport(last.get(a.id)!, frequency);
      if (!next) return [];
      return [{ accountId: a.id, status: dueStatus(next.availableFrom, today, lead), frequency, leadDays: lead, label: next.label, availableFrom: next.availableFrom, lastPeriodEnd: last.get(a.id)! }];
    })
    .sort((x, y) => rank[x.status] - rank[y.status] || x.availableFrom.localeCompare(y.availableFrom));
}

// --- insurance: re-import from הר הביטוח ---------------------------------------------------

type PolicyLike = { source?: string | null; created_at?: string | null; updated_at?: string | null };

const addMonths = (s: string, n: number) => {
  const d = parse(s);
  const day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(day, last))));
};

/**
 * One item when it's time to refresh the insurance list: a year (by default) after the last import
 * from הר הביטוח, or after the last change to any policy if none was imported. Nothing without policies.
 */
export function policiesDue(policies: PolicyLike[], today: string, household: KindFrequencies | null = null, leads: KindLeadDays | null = null): DueItem[] {
  const dated = policies.filter((p) => p.created_at || p.updated_at);
  if (!dated.length) return [];
  const frequency = defaultFrequency(POLICIES, household);
  if (frequency === 'none') return [];
  const lead = leadDays(POLICIES, frequency, leads);
  if (lead === NO_REMINDER) return [];
  const imported = dated.filter((p) => p.source === 'har_habituach' && p.created_at).map((p) => p.created_at!.slice(0, 10));
  const any = dated.map((p) => (p.updated_at ?? p.created_at)!.slice(0, 10));
  const last = (imported.length ? imported : any).sort().at(-1)!;
  const availableFrom = addMonths(last, frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12);
  return [{ accountId: POLICIES, status: dueStatus(availableFrom, today, lead), frequency, leadDays: lead, label: 'עדכון הביטוחים מהר הביטוח', availableFrom, lastPeriodEnd: last }];
}

// --- tab badges -----------------------------------------------------------------------

/** Bank and card reports are uploaded from the תזרים tab, insurance on ביטוחים, everything else on הון. */
export type BadgeTab = 'accounts' | 'cashflow' | 'insurance';
const CASHFLOW_KINDS: ReminderKey[] = ['bank', 'credit_card'];

export function tabOfKind(kind: ReminderKey | undefined): BadgeTab {
  if (kind === POLICIES) return 'insurance';
  return kind && CASHFLOW_KINDS.includes(kind) ? 'cashflow' : 'accounts';
}

/**
 * The red number on each tab: reports already out and those coming within days (the same ones
 * the home screen lists), counted on the tab where they're uploaded.
 */
export function tabBadges(items: DueItem[], kindOf: (accountId: string) => AccountKind | undefined): Record<BadgeTab, number> {
  const counts: Record<BadgeTab, number> = { accounts: 0, cashflow: 0, insurance: 0 };
  for (const i of items) {
    if (i.status === 'ok') continue;
    const kind = i.accountId === POLICIES ? POLICIES : kindOf(i.accountId);
    if (!kind) continue;
    counts[tabOfKind(kind)]++;
  }
  return counts;
}

/** "תזרים, דוח אחד לעדכון" for screen readers. */
export function badgeLabel(title: string, n: number): string {
  return n === 0 ? title : n === 1 ? `${title}, דוח אחד לעדכון` : `${title}, ${n} דוחות לעדכון`;
}
