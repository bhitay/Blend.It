// Future plans ("תכניות לעתיד"): a goal with a target amount and date, what's saved so far,
// and whether the monthly amount the family puts aside gets them there in time. Pure (unit-tested).

export type Plan = {
  id: string;
  household_id: string;
  title: string;
  icon: string | null;
  target_amount: number;
  target_date: string | null;
  /** Saved so far, when no account is linked. */
  saved_amount: number;
  /** An account whose balance counts as saved (e.g. a deposit or a קופת גמל להשקעה). */
  account_id: string | null;
  monthly_contribution: number | null;
  notes: string | null;
};

export type PlanInput = Omit<Plan, 'id' | 'household_id'>;

export const PLAN_ICONS: { id: string; label: string }[] = [
  { id: 'home-outline', label: 'דירה' },
  { id: 'car-outline', label: 'רכב' },
  { id: 'school-outline', label: 'לימודים' },
  { id: 'airplane-outline', label: 'חופשה' },
  { id: 'heart-outline', label: 'חתונה / אירוע' },
  { id: 'happy-outline', label: 'ילדים' },
  { id: 'umbrella-outline', label: 'קרן חירום' },
  { id: 'flag-outline', label: 'אחר' },
];

/** Whole months from `today` to `date` (0 when it's this month or past). */
export function monthsUntil(date: string, today: string): number {
  const [y1, m1] = today.split('-').map(Number);
  const [y2, m2] = date.split('-').map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1));
}

export type PlanStatus = 'done' | 'on_track' | 'behind' | 'no_date';

export type PlanProgress = {
  saved: number;
  remaining: number;
  /** 0–1. */
  ratio: number;
  monthsLeft: number | null;
  /** What has to be put aside each month to make it by the date (null without a date). */
  monthlyNeeded: number | null;
  status: PlanStatus;
  /** With the current monthly amount: when it's reached (YYYY-MM-01), if it ever is. */
  reachedBy: string | null;
};

const addMonths = (today: string, n: number) => {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};

export function planProgress(plan: Plan, accountBalance: number | null, today: string): PlanProgress {
  const saved = Math.max(0, plan.account_id && accountBalance != null ? accountBalance : plan.saved_amount);
  const remaining = Math.max(0, plan.target_amount - saved);
  const ratio = plan.target_amount > 0 ? Math.min(1, saved / plan.target_amount) : 0;
  const monthsLeft = plan.target_date ? monthsUntil(plan.target_date, today) : null;
  const monthlyNeeded = monthsLeft == null ? null : remaining === 0 ? 0 : Math.ceil(remaining / Math.max(1, monthsLeft));
  const monthly = plan.monthly_contribution ?? 0;
  const reachedBy = remaining === 0 ? today.slice(0, 8) + '01' : monthly > 0 ? addMonths(today, Math.ceil(remaining / monthly)) : null;
  const status: PlanStatus =
    remaining === 0 ? 'done' : monthlyNeeded == null ? 'no_date' : monthly >= monthlyNeeded ? 'on_track' : 'behind';
  return { saved, remaining, ratio, monthsLeft, monthlyNeeded, status, reachedBy };
}

/** "12/2027" or "1/12/2027" → "2027-12-01" (null if it isn't a date). */
export function parseMonth(s: string): string | null {
  const m = s.trim().match(/^(?:\d{1,2}[/.-])?(\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  return `${m[2]}-${String(month).padStart(2, '0')}-01`;
}
