// Monthly analysis and recommendations. Pure functions over already-loaded data.

import { isIncomeCategory } from './categories';
import type { CategorizedTransaction, MonthlyCategoryTotal } from './imports';

/**
 * One insight, written short: a title with the key number, up to 2 tight points, and one next step.
 */
export type Insight = { level: 'good' | 'warn' | 'info'; title: string; points: string[]; action?: string | null };

export type MonthSummary = {
  month: string;
  income: number;
  expenses: number;
  net: number;
  savingsRate: number | null;
  fixed: number;
  variable: number;
  categories: { category: string; amount: number; isFixed: boolean; share: number }[];
  uncategorized: number;
};

export type AccountForInsights = {
  name: string;
  kind: string;
  /** Current balance: turns a fee gap into shekels a year. */
  balance?: number | null;
  details: {
    as_of?: string | null;
    monthly_deposit?: number | null;
    return_ytd_pct?: number | null;
    fee_balance_pct?: number | null;
    fee_deposit_pct?: number | null;
    fund_avg_fee_balance_pct?: number | null;
    liquidity_date?: string | null;
    return_12m_pct?: number | null;
  } | null;
};

const round = (n: number) => Math.round(n);

export function monthKey(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function previousMonths(month: string, count: number): string[] {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 2 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
  });
}

/** Income = income categories; everything else counts as spending, net of refunds. */
export function summarizeMonth(totals: MonthlyCategoryTotal[], month: string): MonthSummary {
  const rows = totals.filter((t) => t.month === month);
  let income = 0;
  let fixed = 0;
  let variable = 0;
  let uncategorized = 0;
  const categories: MonthSummary['categories'] = [];

  for (const r of rows) {
    if (isIncomeCategory(r.category)) {
      income += r.net;
      continue;
    }
    const spent = -r.net; // refunds reduce spending
    if (r.category === 'לא מסווג') {
      uncategorized += r.transactions;
      // Unclassified money in is most likely income (salary before categorization).
      if (spent < 0) {
        income += -spent;
        continue;
      }
    }
    if (spent <= 0) continue;
    if (r.is_fixed) fixed += spent;
    else variable += spent;
    categories.push({ category: r.category, amount: spent, isFixed: r.is_fixed, share: 0 });
  }
  const expenses = fixed + variable;
  categories.sort((a, b) => b.amount - a.amount);
  for (const c of categories) c.share = expenses ? c.amount / expenses : 0;

  return {
    month,
    income,
    expenses,
    net: income - expenses,
    savingsRate: income > 0 ? (income - expenses) / income : null,
    fixed,
    variable,
    categories,
    uncategorized,
  };
}

const fmt = (n: number) => `₪${round(n).toLocaleString('he-IL')}`;

/**
 * Cash-flow insights for one month (the תזרים tab): only about money in and out.
 * Savings / pension / study-fund insights are on each account's own page (accountInsights).
 */
export function buildInsights(input: { month: string; totals: MonthlyCategoryTotal[]; transactions: CategorizedTransaction[] }): Insight[] {
  const { month, totals, transactions } = input;
  const out: Insight[] = [];
  const cur = summarizeMonth(totals, month);
  const prev = previousMonths(month, 3).map((m) => summarizeMonth(totals, m));
  const prevWithData = prev.filter((p) => p.expenses > 0);

  // 1. Savings rate
  if (cur.income > 0) {
    const pct = Math.round((cur.savingsRate ?? 0) * 100);
    if (cur.net < 0)
      out.push({ level: 'warn', title: `יצא יותר ממה שנכנס: ${fmt(-cur.net)}`, points: [], action: 'לבדוק את ההוצאות המשתנות הגדולות' });
    else if (pct < 10)
      out.push({ level: 'warn', title: `נחסכו רק ${pct}% מההכנסה`, points: ['היעד המקובל: 10%–20%'], action: 'לבדוק את ההוצאות המשתנות הגדולות' });
    else if (pct >= 20)
      out.push({ level: 'good', title: `נחסכו ${pct}% מההכנסה`, points: [`נשארו ${fmt(cur.net)}`], action: 'להעביר לחיסכון או להשקעה, לא להשאיר בעו"ש' });
  }

  // 2. Category spikes vs the 3-month average
  if (prevWithData.length >= 2) {
    for (const c of cur.categories) {
      const avg = prevWithData.reduce((s, p) => s + (p.categories.find((x) => x.category === c.category)?.amount ?? 0), 0) / prevWithData.length;
      if (avg > 0 && c.amount > avg * 1.3 && c.amount - avg > 300) {
        out.push({
          level: 'warn',
          title: `${c.category}: עלייה של ${Math.round((c.amount / avg - 1) * 100)}%`,
          points: [`${fmt(c.amount)} החודש, ממוצע ${fmt(avg)}`],
        });
      }
    }
  }

  // 3. Recurring charges (same merchant, similar amount, each of the last 3 months)
  const months = [month, ...previousMonths(month, 2)];
  const byMerchant = new Map<string, Map<string, number>>();
  for (const t of transactions) {
    if (t.is_transfer || t.amount >= 0) continue;
    const m = monthKey(t.date);
    if (!months.includes(m)) continue;
    const perMonth = byMerchant.get(t.description) ?? new Map<string, number>();
    perMonth.set(m, (perMonth.get(m) ?? 0) - t.amount);
    byMerchant.set(t.description, perMonth);
  }
  const recurring = [...byMerchant]
    .filter(([, pm]) => months.every((m) => pm.has(m)))
    .map(([name, pm]) => ({ name, amounts: months.map((m) => pm.get(m)!) }))
    .filter((r) => Math.max(...r.amounts) <= Math.min(...r.amounts) * 1.15)
    .sort((a, b) => b.amounts[0] - a.amounts[0]);
  if (recurring.length) {
    const monthly = recurring.reduce((s, r) => s + r.amounts[0], 0);
    const shown = recurring.slice(0, 4).map((r) => `${r.name} ${fmt(r.amounts[0])}`);
    out.push({
      level: 'info',
      title: `${recurring.length} חיובים חוזרים: ${fmt(monthly)} בחודש`,
      points: [shown.join(' · ') + (recurring.length > 4 ? ` ועוד ${recurring.length - 4}` : '')],
      action: 'לבטל מה שלא בשימוש',
    });
  }

  // 4. Bank fees
  const fees = cur.categories.find((c) => c.category === 'עמלות בנק');
  if (fees && fees.amount > 0) {
    out.push({ level: 'warn', title: `עמלות בנק: ${fmt(fees.amount)} החודש`, points: [`כ-${fmt(fees.amount * 12)} בשנה`], action: 'לבקש מהבנק מסלול עמלות או הנחה' });
  }

  // 5. Uncategorized
  if (cur.uncategorized > 0) {
    out.push({ level: 'info', title: `${cur.uncategorized} תנועות לא מסווגות`, points: ['אפשר לסווג ידנית בדף החשבון, והאפליקציה תזכור'] });
  }
  return out;
}

/** Typical ranges in Israel (2025–2026) that are reachable when negotiating with the fund. */
const FEE_TARGETS: Record<string, { balance: number; deposit: number | null; note: string }> = {
  pension: { balance: 0.22, deposit: 1.5, note: 'מקובל להשיג: עד 0.22% מהצבירה ו-1.5% מההפקדה' },
  study_fund: { balance: 0.6, deposit: null, note: 'מקובל להשיג: פחות מ-0.6% מהצבירה' },
  provident: { balance: 0.6, deposit: null, note: 'מקובל להשיג: פחות מ-0.6% מהצבירה' },
  insurance: { balance: 1.05, deposit: 4, note: 'בפוליסות ישנות דמי הניהול לרוב גבוהים' },
};

const ddmmyyyy = (iso: string) => iso.split('-').reverse().join('/');

/** Recommendations for a single savings account, from the figures of its latest report. */
export function accountInsights(a: AccountForInsights, today: string): Insight[] {
  const out: Insight[] = [];
  const d = a.details;
  const target = FEE_TARGETS[a.kind];
  if (!target) return out;
  if (!d) {
    out.push({ level: 'info', title: 'אין עדיין נתונים מדוח', points: ['עם דוח: תשואה, דמי ניהול והמלצות'], action: 'להעלות דוח רבעוני או שנתי (PDF)' });
    return out;
  }
  const fb = d.fee_balance_pct ?? null;
  const fd = d.fee_deposit_pct ?? null;
  const mine = [fb != null ? `${fb}% מהצבירה` : null, fd != null && target.deposit != null ? `${fd}% מההפקדה` : null].filter(Boolean).join(', ');
  const highBalance = fb != null && fb > target.balance;
  const highDeposit = fd != null && target.deposit != null && fd > target.deposit;
  const bal = a.balance ?? 0;
  const yearlyDeposits = (d.monthly_deposit ?? 0) * 12;
  // What the gap costs a year, in shekels (only when the balance / deposits are known).
  const perYear = (cost: number) => (cost >= 50 ? `: כ-${fmt(cost)} בשנה מעל המקובל` : '');
  if (highBalance || highDeposit) {
    const cost =
      (highBalance ? (bal * (fb! - target.balance)) / 100 : 0) + (highDeposit ? (yearlyDeposits * (fd! - target.deposit!)) / 100 : 0);
    out.push({
      level: 'warn',
      title: `דמי ניהול גבוהים${perYear(cost)}`,
      points: [`אצלכם: ${mine}`, target.note],
      action: a.kind === 'insurance' ? 'להשוות מול פוליסה או קרן חדשה' : 'להתקשר לחברה ולבקש הורדה',
    });
  } else if (fb != null && d.fund_avg_fee_balance_pct != null && fb > d.fund_avg_fee_balance_pct) {
    const cost = (bal * (fb - d.fund_avg_fee_balance_pct)) / 100;
    out.push({
      level: 'warn',
      title: `מעל הממוצע בקופה${cost >= 50 ? `: כ-${fmt(cost)} בשנה` : ''}`,
      points: [`אצלכם ${fb}%, הממוצע ${d.fund_avg_fee_balance_pct}% (מהצבירה)`],
      action: 'לבקש הורדה, לפחות לממוצע',
    });
  } else if (fb != null) {
    out.push({ level: 'good', title: 'דמי ניהול סבירים', points: [mine] });
  }
  if (d.as_of) {
    const age = monthsBetween(d.as_of, today);
    if (age > 12) out.push({ level: 'info', title: `הדוח מלפני ${age} חודשים`, points: ['הנתונים כאן כנראה לא עדכניים'], action: 'להעלות דוח עדכני' });
  }
  if (d.return_12m_pct != null && d.return_12m_pct > 0) {
    out.push({ level: 'good', title: `תשואה של ${d.return_12m_pct}% ב-12 חודשים`, points: [] });
  } else if (d.return_12m_pct == null && d.return_ytd_pct != null && d.return_ytd_pct > 0) {
    out.push({ level: 'good', title: `תשואה של ${d.return_ytd_pct}% מתחילת השנה`, points: [] });
  }
  if (d.return_12m_pct != null && d.return_12m_pct < 0) {
    out.push({
      level: 'info',
      title: `תשואה שלילית ב-12 חודשים: ${d.return_12m_pct}%`,
      points: ['קורה בירידות בשוק'],
      action: 'לוודא שהמסלול מתאים לגיל, לא לעבור בגלל תקופה אחת',
    });
  }
  if (a.kind === 'study_fund' && d.liquidity_date) {
    const months = monthsBetween(today, d.liquidity_date);
    if (months <= 0) out.push({ level: 'info', title: `${a.name} נזילה`, points: ['אפשר למשוך בפטור ממס, או להמשיך לחסוך (הרווחים נשארים פטורים)'] });
    else if (months <= 6) out.push({ level: 'info', title: `${a.name} נזילה בעוד ${months} חודשים`, points: [`ב-${ddmmyyyy(d.liquidity_date)}`] });
  }
  // Concise: what to improve, then one thing that's good (the first one found).
  const good = out.find((i) => i.level === 'good');
  return [...out.filter((i) => i.level !== 'good'), ...(good ? [good] : [])];
}

function monthsBetween(fromIso: string, toIso: string): number {
  const [fy, fm] = fromIso.split('-').map(Number);
  const [ty, tm] = toIso.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}
