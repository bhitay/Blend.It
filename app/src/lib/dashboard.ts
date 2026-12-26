// Numbers for the home screen charts. Pure functions (unit-tested).

import { GROUPS, inNetWorth, KINDS, type AccountGroup, type AccountKind } from './accountKinds';

type AccountLike = {
  id: string;
  kind: AccountKind;
  name: string;
  owner_user_id: string | null;
  is_liability: boolean;
  signed_balance: number;
  balance: number | null;
  balance_as_of: string | null;
};
type SnapshotRow = { account_id: string; as_of: string; balance: number };

/**
 * Chart colors for asset groups: the validated categorical order, assigned to groups in a
 * fixed order (never by size), so a group keeps its color whatever the family holds.
 */
export const GROUP_CHART_COLORS: Record<Exclude<AccountGroup, 'debts' | 'cards'>, string> = {
  cash: '#257DE0',
  pension: '#F47230',
  study: '#00B894',
  provident: '#F2A600',
  investments: '#EE7FAC',
  property: '#008A17',
};
/** The same hues stepped for the dark surface (validated against #171B22). */
export const GROUP_CHART_COLORS_DARK: typeof GROUP_CHART_COLORS = {
  cash: '#338CED',
  pension: '#E76624',
  study: '#00A888',
  provident: '#D28E05',
  investments: '#E24D8B',
  property: '#0AAC23',
};
export const SHARED_COLOR = '#98A2B3';

export type MonthPoint = { month: string; label: string; endDate: string; value: number };

const pad = (n: number) => String(n).padStart(2, '0');
const HEBREW_MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
export const HEBREW_MONTHS_FULL = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/**
 * Family net worth at the end of each of the last `months` months (the current month: today).
 * Each account counts with its latest balance on or before that date; liabilities count
 * negative. Months before the first balance anywhere are dropped.
 */
function groupSnapshots(snapshots: SnapshotRow[]): Map<string, SnapshotRow[]> {
  const byAccount = new Map<string, SnapshotRow[]>();
  for (const s of snapshots) {
    const list = byAccount.get(s.account_id) ?? [];
    list.push(s);
    byAccount.set(s.account_id, list);
  }
  for (const list of byAccount.values()) list.sort((a, b) => a.as_of.localeCompare(b.as_of));
  return byAccount;
}

/** An account's signed value (liabilities negative) on a date, or null before its first figure. */
function valueOn(a: AccountLike, list: SnapshotRow[] | undefined, date: string): number | null {
  let bal: number | null = null;
  if (list) {
    for (const s of list) {
      if (s.as_of.slice(0, 10) <= date) bal = s.balance;
      else break;
    }
  } else if (a.balance != null && a.balance_as_of && a.balance_as_of.slice(0, 10) <= date) {
    bal = a.balance;
  }
  if (bal == null) return null;
  return a.is_liability ? -Math.abs(bal) : bal;
}

export function netWorthByMonth(accounts: AccountLike[], snapshots: SnapshotRow[], today: string, months = 12): MonthPoint[] {
  const byAccount = groupSnapshots(snapshots);
  const [ty, tm] = today.split('-').map(Number);
  const points: (MonthPoint & { hasData: boolean })[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const endDate = i === 0 ? today : `${y}-${pad(m)}-${pad(lastDay)}`;
    let value = 0;
    let hasData = false;
    for (const a of accounts) {
      if (!inNetWorth(a)) continue;
      const v = valueOn(a, byAccount.get(a.id), endDate);
      if (v == null) continue;
      hasData = true;
      value += v;
    }
    points.push({ month: `${y}-${pad(m)}`, label: HEBREW_MONTHS[m - 1], endDate, value, hasData });
  }
  const first = points.findIndex((p) => p.hasData);
  return first < 0 ? [] : points.slice(first).map(({ hasData: _, ...p }) => p);
}

export type AccountChange = {
  id: string;
  name: string;
  isLiability: boolean;
  /** Effect on net worth (a mortgage paid down is positive). */
  change: number;
  /** Change of the account's own balance, % (null for a new account). */
  pct: number | null;
  isNew: boolean;
};

/** What moved between two dates, account by account, biggest effect first. */
export function changesBetween(accounts: AccountLike[], snapshots: SnapshotRow[], fromDate: string, toDate: string): AccountChange[] {
  const byAccount = groupSnapshots(snapshots);
  const out: AccountChange[] = [];
  for (const a of accounts) {
    if (!inNetWorth(a)) continue;
    const list = byAccount.get(a.id);
    const now = valueOn(a, list, toDate);
    if (now == null) continue;
    const then = valueOn(a, list, fromDate);
    const change = now - (then ?? 0);
    if (Math.abs(change) < 0.5) continue;
    out.push({
      id: a.id,
      name: a.name,
      isLiability: a.is_liability,
      change,
      pct: then ? Math.round(((Math.abs(now) - Math.abs(then)) / Math.abs(then)) * 1000) / 10 : null,
      isNew: then == null,
    });
  }
  return out.sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
}

export type Part = { id: string; label: string; value: number; share: number; color: string };

/** Assets (not debts) split by group, largest first; colors stay fixed per group. */
export function assetAllocation(accounts: AccountLike[], dark = false): Part[] {
  const palette = dark ? GROUP_CHART_COLORS_DARK : GROUP_CHART_COLORS;
  const assets = accounts.filter((a) => !a.is_liability && a.signed_balance > 0);
  const total = assets.reduce((s, a) => s + a.signed_balance, 0);
  if (total <= 0) return [];
  return GROUPS.filter((g) => g.id !== 'debts' && g.id !== 'cards')
    .map((g) => {
      const value = assets.filter((a) => KINDS[a.kind].group === g.id).reduce((s, a) => s + a.signed_balance, 0);
      return { id: g.id, label: g.label, value, share: value / total, color: palette[g.id as keyof typeof palette] };
    })
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);
}

/** Assets split by owner: each member in their color, joint accounts gray. */
export function assetsByOwner(
  accounts: AccountLike[],
  members: { user_id: string; display_name: string }[],
  colorOf: (userId: string) => string,
  myUserId: string,
): Part[] {
  const assets = accounts.filter((a) => !a.is_liability && a.signed_balance > 0);
  const total = assets.reduce((s, a) => s + a.signed_balance, 0);
  if (total <= 0) return [];
  const sum = (pred: (a: AccountLike) => boolean) => assets.filter(pred).reduce((s, a) => s + a.signed_balance, 0);
  const known = new Set(members.map((m) => m.user_id));
  const parts: Part[] = members.map((m) => {
    const value = sum((a) => a.owner_user_id === m.user_id);
    return { id: m.user_id, label: m.user_id === myUserId ? `${m.display_name} (את/ה)` : m.display_name, value, share: value / total, color: colorOf(m.user_id) };
  });
  const shared = sum((a) => !a.owner_user_id || !known.has(a.owner_user_id));
  parts.push({ id: 'shared', label: 'משותף', value: shared, share: shared / total, color: SHARED_COLOR });
  return parts.filter((p) => p.value > 0);
}

export type Activity = {
  key: string;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  /** A flow (transaction, signed) or a balance (account update, shown neutral). */
  kind: 'transaction' | 'balance';
};

/** Latest transactions and balance updates, newest first. */
export function recentActivity(
  txns: { id: string; date: string; amount: number; description: string; account_name?: string | null }[],
  accounts: AccountLike[],
  limit = 6,
): Activity[] {
  const items: Activity[] = [
    ...txns.map((t) => ({
      key: `t:${t.id}`,
      date: t.date.slice(0, 10),
      title: t.description,
      subtitle: t.account_name ?? '',
      amount: t.amount,
      kind: 'transaction' as const,
    })),
    ...accounts
      .filter((a) => a.balance_as_of && a.balance != null)
      .map((a) => ({
        key: `b:${a.id}`,
        date: a.balance_as_of!.slice(0, 10),
        title: a.name,
        subtitle: a.is_liability ? 'עדכון יתרת חוב' : 'עדכון יתרה',
        amount: a.signed_balance,
        kind: 'balance' as const,
      })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** White or near-black, whichever reads better on the color (labels inside a bar). */
export function inkOn(hex: string): '#FFFFFF' | '#14181F' {
  const lum = (c: string) => {
    const v = parseInt(c, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const h = hex.replace('#', '');
  const L = 0.2126 * lum(h.slice(0, 2)) + 0.7152 * lum(h.slice(2, 4)) + 0.0722 * lum(h.slice(4, 6));
  const dark = 0.2126 * lum('14') + 0.7152 * lum('18') + 0.0722 * lum('1F');
  const onWhite = 1.05 / (L + 0.05);
  const onDark = (L + 0.05) / (dark + 0.05);
  return onWhite >= onDark ? '#FFFFFF' : '#14181F';
}

export type EquityProgress = {
  value: number;
  mortgage: number;
  equity: number;
  /** Share of the property that is the family's, 0–1. */
  share: number;
  /** Change since `since` (YYYY-MM-DD of the earliest figures within the window), if known. */
  since: string | null;
  equityGain: number | null;
  /** Of the gain: mortgage paid down, and the property's value going up (or down). */
  paidDown: number | null;
  valueChange: number | null;
  mortgageEnd: string | null;
};

/** Latest snapshot on or before `date`, or null. */
function balanceAt(snapshots: SnapshotRow[], accountId: string, date: string): number | null {
  let best: SnapshotRow | null = null;
  for (const s of snapshots) {
    if (s.account_id !== accountId || s.as_of.slice(0, 10) > date) continue;
    if (!best || s.as_of > best.as_of) best = s;
  }
  return best ? Math.abs(best.balance) : null;
}

/**
 * How much of a property is the family's (value − linked mortgages), and how that grew over
 * the last `months` months: from paying the mortgage down and from the value changing.
 */
export function equityProgress(
  property: { id: string; balance: number | null; details: { mortgage_account_ids?: string[] } | null },
  mortgages: { id: string; balance: number | null; details: { end_date?: string | null } | null }[],
  snapshots: SnapshotRow[],
  today: string,
  months = 12,
): EquityProgress | null {
  const value = Math.abs(property.balance ?? 0);
  if (!value) return null;
  const ids = property.details?.mortgage_account_ids ?? [];
  const linked = mortgages.filter((m) => ids.includes(m.id));
  const mortgage = Math.min(value, linked.reduce((s, m) => s + Math.abs(m.balance ?? 0), 0));
  const equity = value - mortgage;

  // The earliest date in the window where the property and every linked mortgage have figures.
  const [ty, tm, td] = today.split('-').map(Number);
  const from = new Date(Date.UTC(ty, tm - 1 - months, td)).toISOString().slice(0, 10);
  const ownIds = [property.id, ...linked.map((m) => m.id)];
  const candidates = [...new Set(snapshots.filter((s) => ownIds.includes(s.account_id) && s.as_of.slice(0, 10) >= from).map((s) => s.as_of.slice(0, 10)))].sort();
  let since: string | null = null;
  let thenValue = 0;
  let thenMortgage = 0;
  for (const d of candidates) {
    if (d >= today) break;
    const v = balanceAt(snapshots, property.id, d);
    const ms = linked.map((m) => balanceAt(snapshots, m.id, d));
    if (v == null || ms.some((x) => x == null)) continue;
    since = d;
    thenValue = v;
    thenMortgage = Math.min(v, ms.reduce((s: number, x) => s + (x ?? 0), 0));
    break;
  }
  const ends = linked.map((m) => m.details?.end_date).filter((x): x is string => Boolean(x)).sort();
  const changed = since != null && (thenValue !== value || thenMortgage !== mortgage);
  return {
    value,
    mortgage,
    equity,
    share: equity / value,
    since: changed ? since : null,
    equityGain: changed ? equity - (thenValue - thenMortgage) : null,
    paidDown: changed ? thenMortgage - mortgage : null,
    valueChange: changed ? value - thenValue : null,
    mortgageEnd: ends.length ? ends[ends.length - 1] : null,
  };
}
