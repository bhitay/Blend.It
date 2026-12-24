// "מה השתנה החודש": credit card charges compared with the month before.
//   1. A recurring charge whose amount went up (a subscription from 50 to 60 ₪).
//   2. A new subscription, charged for the first time this month.
// Only subscription-like charges count, so the supermarket or a restaurant is never "new" or
// "more expensive": a category of subscriptions and bills, a charge marked fixed, or the same
// amount two months in a row. Pure: works on the transactions already loaded for תזרים.

export type ChangeTransaction = {
  date: string; // YYYY-MM-DD
  amount: number; // a charge is negative
  description: string;
  category?: string | null;
  is_fixed?: boolean | null;
  is_transfer?: boolean;
};

export type PriceUp = { kind: 'up'; name: string; from: number; to: number };
export type NewCharge = { kind: 'new'; name: string; amount: number };
export type MonthChanges = { up: PriceUp[]; added: NewCharge[]; comparedTo: string | null };

/** Categories whose charges are subscriptions or bills. */
const SUBSCRIPTION_CATEGORIES = new Set(['מנויים ודיגיטל', 'תקשורת ואינטרנט', 'ביטוחים', 'חשבונות בית', 'חינוך וגנים']);

/** Installments ("תשלום 3 מתוך 12") repeat, but they aren't subscriptions and can't go up. */
const INSTALLMENT = /תשלום\s*\d+\s*(מתוך|מ-?)\s*\d+|\d+\s*\/\s*\d+\s*תשלומים/;

/** The merchant, without reference numbers and noise: "NETFLIX.COM 866-579" → "netflix.com". */
export function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/\d{3,}/g, ' ')
    .replace(/[*#_|"'`]+/g, ' ')
    .replace(/[-–.,:]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const monthOf = (date: string) => `${date.slice(0, 7)}-01`;
function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

type Merchant = { name: string; subscription: boolean; charges: Map<string, number[]> };

/** What changed in `month` (YYYY-MM-01) compared with the month before. */
export function monthChanges(transactions: ChangeTransaction[], month: string): MonthChanges {
  const prev = addMonths(month, -1);
  const window = [month, prev, addMonths(month, -2), addMonths(month, -3)];
  const merchants = new Map<string, Merchant>();
  const monthsWithData = new Set<string>();

  // Oldest first, so the name shown is the latest one.
  for (const t of [...transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    const m = monthOf(t.date);
    if (!window.includes(m)) continue;
    monthsWithData.add(m);
    if (t.is_transfer || t.amount >= 0 || INSTALLMENT.test(t.description)) continue;
    const key = merchantKey(t.description);
    if (!key) continue;
    const entry = merchants.get(key) ?? { name: t.description.trim(), subscription: false, charges: new Map() };
    entry.name = t.description.trim();
    if (t.is_fixed || SUBSCRIPTION_CATEGORIES.has(t.category ?? '')) entry.subscription = true;
    entry.charges.set(m, [...(entry.charges.get(m) ?? []), -t.amount]);
    merchants.set(key, entry);
  }

  // Nothing to compare with before a month with data.
  if (!monthsWithData.has(month) || !monthsWithData.has(prev)) return { up: [], added: [], comparedTo: null };

  const up: PriceUp[] = [];
  const added: NewCharge[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.01);

  for (const m of merchants.values()) {
    const now = m.charges.get(month);
    if (!now || now.length !== 1) continue; // a subscription is charged once a month
    const to = now[0];
    const before = m.charges.get(prev);
    if (before) {
      if (before.length !== 1) continue;
      const from = before[0];
      const older = m.charges.get(window[2]);
      const steady = older?.length === 1 && near(older[0], from);
      // Up by at least a shekel and 2%, and not more than tripled (that's a different purchase).
      if ((m.subscription || steady) && to - from >= 1 && to >= from * 1.02 && to <= from * 3) {
        up.push({ kind: 'up', name: m.name, from, to });
      }
    } else if (m.subscription && !window.slice(1).some((w) => m.charges.has(w))) {
      added.push({ kind: 'new', name: m.name, amount: to });
    }
  }

  up.sort((a, b) => b.to - b.from - (a.to - a.from));
  added.sort((a, b) => b.amount - a.amount);
  return { up, added, comparedTo: prev };
}
