// Cash flow ("תזרים"): the money that moves each month, separate from the net worth.
// Pure (unit-tested): the screen loads the data and this works out one month's picture.
//
//   In   – recurring incomes (entered once: salary, ביטוח לאומי …), counted in every month
//          from their start, by themselves. A month that differed is stored on its own
//          (income_months), e.g. from the payslip. Rent from an investment property counts
//          too, unless the family entered rent as a recurring income (so it isn't counted twice).
//   Out  – fixed: insurance premiums, mortgage payments, a rented property's expenses.
//          cards: what was charged on the credit cards that month (from the card files).
//   Left – in minus out.
//
// Bank (עו"ש) transactions aren't counted: the salary and the card payments go through the bank
// account, so they would be counted twice.

export type IncomeType = 'salary' | 'bituach_leumi' | 'rent' | 'pension' | 'other';

export const INCOME_TYPES: { id: IncomeType; label: string; icon: string }[] = [
  { id: 'salary', label: 'משכורת', icon: 'briefcase-outline' },
  { id: 'bituach_leumi', label: 'ביטוח לאומי', icon: 'shield-half-outline' },
  { id: 'rent', label: 'שכירות', icon: 'key-outline' },
  { id: 'pension', label: 'קצבה', icon: 'leaf-outline' },
  { id: 'other', label: 'אחר', icon: 'add-circle-outline' },
];

export const incomeTypeLabel = (t: IncomeType) => INCOME_TYPES.find((x) => x.id === t)?.label ?? 'הכנסה';

export type RecurringIncome = {
  id: string;
  household_id: string;
  owner_user_id: string | null;
  type: IncomeType;
  label: string;
  amount: number;
  day_of_month: number;
  /** First month it counts (YYYY-MM-01). */
  start_month: string;
  /** Last month it counts; null = ongoing. */
  end_month: string | null;
};

export type IncomeInput = Omit<RecurringIncome, 'id' | 'household_id'>;

/** A month where an income came in differently (or was entered from the payslip). */
export type IncomeMonth = { income_id: string; month: string; amount: number; gross: number | null; source: 'manual' | 'payslip' };

/** "2026-12-17" → "2026-12-01". */
export const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Days in the month (28–31). */
const lastDay = (month: string) => new Date(Date.parse(`${addMonths(month, 1)}T00:00:00Z`) - 86_400_000).getUTCDate();

/** The day it arrives in that month (the 31st in a 30-day month is the 30th). */
export function arrivalDate(income: Pick<RecurringIncome, 'day_of_month'>, month: string): string {
  const day = Math.min(Math.max(1, income.day_of_month), lastDay(month));
  return `${month.slice(0, 8)}${String(day).padStart(2, '0')}`;
}

export const activeIn = (income: Pick<RecurringIncome, 'start_month' | 'end_month'>, month: string) =>
  monthOf(income.start_month) <= month && (!income.end_month || monthOf(income.end_month) >= month);

export type IncomeLine = {
  income: RecurringIncome;
  date: string;
  /** What counts this month: the month's own amount if there is one, else the usual amount. */
  amount: number;
  gross: number | null;
  /** This month differed from the usual amount (or came from the payslip). */
  changed: boolean;
  fromPayslip: boolean;
  /** Arrived already (the date is today or before). */
  arrived: boolean;
};

export function incomesFor(incomes: RecurringIncome[], months: IncomeMonth[], month: string, today: string): IncomeLine[] {
  return incomes
    .filter((i) => activeIn(i, month))
    .map((income) => {
      const own = months.find((m) => m.income_id === income.id && monthOf(m.month) === month);
      const date = arrivalDate(income, month);
      return {
        income,
        date,
        amount: own ? own.amount : income.amount,
        gross: own?.gross ?? null,
        changed: !!own && (own.amount !== income.amount || own.source === 'payslip'),
        fromPayslip: own?.source === 'payslip',
        arrived: date <= today,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.income.label.localeCompare(b.income.label));
}

// --- the month's picture ---------------------------------------------------------------

type AccountLike = {
  id: string;
  kind: string;
  name: string;
  archived?: boolean;
  details?: { monthly_payment?: number | null; usage?: string | null; monthly_rent?: number | null; monthly_expenses?: number | null } | null;
};
type PolicyLike = { premium: number | null; premium_period: 'monthly' | 'yearly' };
type CardTransaction = { account_id: string; date: string; amount: number; is_transfer: boolean };

export type FlowLine = { key: string; label: string; amount: number; note?: string };

export type MonthFlow = {
  month: string;
  incomes: IncomeLine[];
  /** Rent from investment properties (when rent isn't entered as a recurring income). */
  rent: FlowLine[];
  fixed: FlowLine[];
  cards: FlowLine[];
  totalIn: number;
  totalOut: number;
  left: number;
};

const round = (n: number) => Math.round(n);

export function monthFlow(input: {
  month: string;
  today: string;
  incomes: RecurringIncome[];
  incomeMonths: IncomeMonth[];
  accounts: AccountLike[];
  policies: PolicyLike[];
  cardTransactions: CardTransaction[];
}): MonthFlow {
  const { month, today } = input;
  const accounts = input.accounts.filter((a) => !a.archived);
  const incomes = incomesFor(input.incomes, input.incomeMonths, month, today);

  const rentEntered = input.incomes.some((i) => i.type === 'rent' && activeIn(i, month));
  const rent: FlowLine[] = rentEntered
    ? []
    : accounts
        .filter((a) => a.kind === 'real_estate' && a.details?.usage === 'investment' && (a.details.monthly_rent ?? 0) > 0)
        .map((a) => ({ key: `rent-${a.id}`, label: `שכירות: ${a.name}`, amount: round(a.details!.monthly_rent!) }));

  const fixed: FlowLine[] = [];
  const premiums = input.policies.reduce((s, p) => s + (p.premium == null ? 0 : p.premium_period === 'yearly' ? p.premium / 12 : p.premium), 0);
  if (premiums > 0) fixed.push({ key: 'insurance', label: 'ביטוחים', amount: round(premiums), note: input.policies.length === 1 ? 'פוליסה אחת' : `${input.policies.length} פוליסות` });
  for (const a of accounts) {
    if (a.kind === 'mortgage' && (a.details?.monthly_payment ?? 0) > 0) fixed.push({ key: `mortgage-${a.id}`, label: a.name, amount: round(a.details!.monthly_payment!), note: 'החזר חודשי' });
    if (a.kind === 'real_estate' && a.details?.usage === 'investment' && (a.details.monthly_expenses ?? 0) > 0)
      fixed.push({ key: `property-${a.id}`, label: `הוצאות: ${a.name}`, amount: round(a.details!.monthly_expenses!) });
  }

  // Card charges by transaction date; refunds reduce them. Card payments / transfers don't count.
  const cards: FlowLine[] = accounts
    .filter((a) => a.kind === 'credit_card')
    .map((a) => {
      const spent = -input.cardTransactions
        .filter((t) => t.account_id === a.id && !t.is_transfer && monthOf(t.date) === month)
        .reduce((s, t) => s + t.amount, 0);
      return { key: `card-${a.id}`, label: a.name, amount: round(Math.max(0, spent)) };
    });

  const totalIn = round(incomes.reduce((s, l) => s + l.amount, 0) + rent.reduce((s, l) => s + l.amount, 0));
  const totalOut = round(fixed.reduce((s, l) => s + l.amount, 0) + cards.reduce((s, l) => s + l.amount, 0));
  return { month, incomes, rent, fixed, cards, totalIn, totalOut, left: totalIn - totalOut };
}
