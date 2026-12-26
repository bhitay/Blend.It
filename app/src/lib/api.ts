import { mergeError, type MergeMoves, type MergePreview, type MergeRow } from './merge';
import { fetchWithTimeout } from './net';
import { verifySignIn } from './mfa';
import { supabase } from './supabase';
import { KINDS, type AccountKind } from './accountKinds';
import { todayISO } from './format';
import type { Frequency, KindFrequencies, KindLeadDays } from './reportDue';
import type { Policy, PolicyInput } from './insurance';
import type { IncomeInput, IncomeMonth, RecurringIncome } from './cashflow';
import type { Plan, PlanInput } from './plans';
import type { AdminUserRow } from './admin';

export type Household = {
  id: string;
  name: string;
  invite_code: string;
  invite_open: boolean;
  invite_expires_at: string | null;
  max_members: number;
  /** Catalog headings the family marked "not relevant" (migration 0008). */
  hidden_kinds: AccountKind[];
  /** Reminder frequency per account kind, for the whole household (migration 0009). */
  report_frequencies: KindFrequencies | null;
};
export type Member = {
  user_id: string;
  display_name: string;
  role: 'owner' | 'member';
  color: string | null;
  /** Wants an email when a report is due (migration 0009). */
  email_reminders?: boolean;
};

export type Account = {
  id: string;
  household_id: string;
  owner_user_id: string | null;
  kind: AccountKind;
  institution: string | null;
  name: string;
  currency: string;
  source: 'manual' | 'scraper' | 'import';
  external_id: string | null;
  is_liability: boolean;
  archived: boolean;
  notes: string | null;
  details: AccountDetails | null;
  balance: number | null;
  balance_as_of: string | null;
  signed_balance: number;
};

/** Latest figures extracted from an uploaded report (pension, study fund, mortgage …). */
export type AccountDetails = {
  product_name?: string | null;
  monthly_deposit?: number | null;
  return_ytd_pct?: number | null;
  return_12m_pct?: number | null;
  fee_balance_pct?: number | null;
  fee_deposit_pct?: number | null;
  fund_avg_fee_balance_pct?: number | null;
  liquidity_date?: string | null;
  monthly_payment?: number | null;
  end_date?: string | null;
  tracks?: { name: string; balance: number | null; interest_rate_pct: number | null; indexation: string | null; end_date: string | null }[];
  highlights?: string[];
  as_of?: string;
  /** How often a new report is expected (reminders). Unset = the default for the kind. */
  report_frequency?: 'monthly' | 'quarterly' | 'yearly' | 'none' | null;
  /** Credit cards: the day of the month the card is charged (a reminder to upload the file). */
  billing_day?: number | null;
} & PropertyDetails;

/** Real-estate accounts (kind 'real_estate'). The value itself is the account balance. */
export type PropertyDetails = {
  usage?: 'residence' | 'investment' | null;
  street?: string | null;
  city?: string | null;
  floor?: number | null;
  rooms?: number | null;
  size_sqm?: number | null;
  purchase_price?: number | null;
  purchase_year?: number | null;
  /** Investment: rent received per month. */
  monthly_rent?: number | null;
  /** Investment: building fee, arnona, insurance, maintenance per month. */
  monthly_expenses?: number | null;
  /** Mortgage accounts that finance this property. */
  mortgage_account_ids?: string[];
};

export type Snapshot = { as_of: string; balance: number };

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// --- household --------------------------------------------------------------

/** The user's household (first one, if several), or null if they haven't joined one. */
export async function fetchHousehold(userId: string): Promise<Household | null> {
  const rows = check(
    await supabase
      .from('household_members')
      .select('households(id, name, invite_code, invite_open, invite_expires_at, max_members, hidden_kinds, report_frequencies)')
      .eq('user_id', userId)
      .order('joined_at')
      .limit(1),
  ) as unknown as { households: Household }[];
  return rows[0]?.households ?? null;
}

export async function fetchMembers(householdId: string): Promise<Member[]> {
  const [members, mine] = await Promise.all([
    supabase.from('household_members').select('user_id, display_name, role, color, email_reminders').eq('household_id', householdId).order('joined_at'),
    // Colors are personal (0020): what this user picked for each member. Before 0020 the table
    // is missing and everyone sees the household's colors, as before.
    supabase.from('member_colors').select('member_user_id, color'),
  ]);
  const list = check(members) as Member[];
  const picked = new Map(((mine.error ? [] : mine.data) ?? []).map((r) => [r.member_user_id as string, r.color as string]));
  return list.map((m) => ({ ...m, color: picked.get(m.user_id) ?? m.color }));
}

export async function createHousehold(name: string, memberName: string): Promise<void> {
  const res = await supabase.rpc('create_household', { household_name: name, member_name: memberName });
  if (res.error?.message.includes('already in a household')) throw new Error('כבר יש לך משק בית. רעננו את האפליקציה.');
  check(res);
}

/** A user whose own household has data can't simply join another one (migration 0016). */
const MERGE_INSTEAD = 'כבר יש לך משק בית עם נתונים. כדי לאחד שני משקי בית צריך מיזוג (יגיע בקרוב).';

/** Owner only: a new one-time invite code, valid for 15 minutes (replaces any earlier one). */
export async function createInvite(householdId: string): Promise<void> {
  const res = await supabase.rpc('create_invite', { hid: householdId });
  if (res.error?.message.includes('household is full')) throw new Error('משק הבית מלא');
  if (res.error?.message.includes('use a merge')) throw new Error('למבקש כבר יש משק בית עם נתונים. כדי לאחד, צריך מיזוג משקי בית.');
  check(res);
}

/** Headings hidden from the product catalog ("לא רלוונטי לנו"). Any member may change it. */
export async function setHiddenKinds(householdId: string, kinds: AccountKind[]): Promise<void> {
  check(await supabase.from('households').update({ hidden_kinds: kinds }).eq('id', householdId));
}

/**
 * The household's reminder settings as saved now (another member may have changed them): how often
 * each kind reports, and how early to remind (0020; empty before that migration).
 */
export async function fetchReminderSettings(householdId: string): Promise<{ frequencies: KindFrequencies | null; leads: KindLeadDays | null }> {
  const both = await supabase.from('households').select('report_frequencies, report_lead_days').eq('id', householdId).maybeSingle();
  if (!both.error) {
    const row = both.data as { report_frequencies: KindFrequencies | null; report_lead_days: KindLeadDays | null } | null;
    return { frequencies: row?.report_frequencies ?? null, leads: row?.report_lead_days ?? null };
  }
  const row = check(await supabase.from('households').select('report_frequencies').eq('id', householdId).maybeSingle()) as { report_frequencies: KindFrequencies | null } | null;
  return { frequencies: row?.report_frequencies ?? null, leads: null };
}

/** Reminder frequency per kind, for the whole household. Any member may change it. */
export async function setReportFrequencies(householdId: string, frequencies: KindFrequencies): Promise<void> {
  check(await supabase.from('households').update({ report_frequencies: frequencies }).eq('id', householdId));
}

/** How many days ahead to remind, per kind, for the whole household. Any member may change it. */
export async function setReportLeadDays(householdId: string, leads: KindLeadDays): Promise<void> {
  const res = await supabase.from('households').update({ report_lead_days: leads }).eq('id', householdId);
  if (res.error && /report_lead_days/.test(res.error.message)) throw new Error('צריך להריץ את מיגרציה 0020 ב-Supabase כדי לשמור את ההגדרה הזו.');
  check(res);
}

/** The signed-in member's own email-reminder setting. */
export async function setEmailReminders(householdId: string, userId: string, enabled: boolean): Promise<void> {
  check(await supabase.from('household_members').update({ email_reminders: enabled }).eq('household_id', householdId).eq('user_id', userId));
}

export type { Frequency };

/** A member's color (self, or the owner for anyone). null = back to the default. */
export async function setMemberColor(householdId: string, memberUserId: string, color: string | null): Promise<void> {
  check(await supabase.rpc('set_member_color', { hid: householdId, member_user_id: memberUserId, new_color: color }));
}

/** Owner only: removes a member. Their access ends immediately; their accounts stay in the household. */
export async function removeMember(householdId: string, memberUserId: string): Promise<void> {
  check(await supabase.rpc('remove_member', { hid: householdId, member_user_id: memberUserId }));
}

/** Owner only: withdraw the current invite code. */
export async function revokeInvite(householdId: string): Promise<void> {
  check(await supabase.rpc('revoke_invite', { hid: householdId }));
}

/**
 * Asks to join with an invite code. The owner must approve before any data is visible.
 * Returns 'pending' (waiting for approval) or 'member' (already a member).
 */
export async function requestJoin(code: string, memberName: string): Promise<'pending' | 'member'> {
  const res = await supabase.rpc('request_join', { code, member_name: memberName });
  if (res.error?.message.includes('invalid invite code')) throw new Error('הקוד לא תקין, פג תוקפו, או שכבר השתמשו בו. בקשו קוד חדש.');
  if (res.error?.message.includes('use a merge')) throw new Error(MERGE_INSTEAD);
  return check(res) as 'pending' | 'member';
}

export type MyJoinRequest = { id: string; status: 'pending' | 'approved' | 'rejected' | 'cancelled'; created_at: string };

/** The current user's latest join request, if any (only their own rows are visible). */
export async function fetchMyJoinRequest(): Promise<MyJoinRequest | null> {
  const rows = check(
    await supabase.from('join_requests').select('id, status, created_at').order('created_at', { ascending: false }).limit(1),
  ) as MyJoinRequest[];
  return rows[0] ?? null;
}

export async function cancelJoinRequest(): Promise<void> {
  check(await supabase.rpc('cancel_join_request'));
}

export type JoinRequest = { id: string; display_name: string; email: string | null; created_at: string };

/** Owner only: pending requests to the household, with the requester's email. */
export async function fetchJoinRequests(householdId: string): Promise<JoinRequest[]> {
  return check(await supabase.rpc('list_join_requests', { hid: householdId })) as JoinRequest[];
}

/** Owner only. */
export async function decideJoinRequest(requestId: string, approve: boolean): Promise<void> {
  const res = await supabase.rpc('decide_join_request', { request_id: requestId, approve });
  if (res.error?.message.includes('household is full')) throw new Error('משק הבית מלא');
  if (res.error?.message.includes('use a merge')) throw new Error('למבקש כבר יש משק בית עם נתונים. כדי לאחד, צריך מיזוג משקי בית.');
  check(res);
}

// --- accounts ---------------------------------------------------------------

export async function fetchAccounts(householdId: string, includeArchived = false): Promise<Account[]> {
  let q = supabase.from('account_balances').select('*').eq('household_id', householdId).order('created_at');
  if (!includeArchived) q = q.eq('archived', false);
  return (check(await q) as Account[]).map(normalize);
}

export async function fetchAccount(id: string): Promise<Account | null> {
  const row = check(await supabase.from('account_balances').select('*').eq('id', id).maybeSingle()) as Account | null;
  return row ? normalize(row) : null;
}

export async function fetchHistory(accountId: string): Promise<Snapshot[]> {
  const rows = check(
    await supabase
      .from('balance_snapshots')
      .select('as_of, balance')
      .eq('account_id', accountId)
      .order('as_of', { ascending: false })
      .limit(60),
  ) as Snapshot[];
  return rows.map((r) => ({ ...r, balance: Number(r.balance) }));
}

export type NewAccount = {
  householdId: string;
  kind: AccountKind;
  name: string;
  institution: string | null;
  ownerUserId: string | null;
  balance: number | null;
  /** e.g. the last 4 digits of a card, used to match later uploads to this account */
  externalId?: string | null;
};

export async function createAccount(a: NewAccount): Promise<string> {
  const row = check(
    await supabase
      .from('accounts')
      .insert({
        household_id: a.householdId,
        kind: a.kind,
        name: a.name.trim(),
        institution: a.institution,
        owner_user_id: a.ownerUserId,
        is_liability: KINDS[a.kind].liability,
        external_id: a.externalId ?? null,
      })
      .select('id')
      .single(),
  ) as { id: string };
  if (a.balance != null) await setBalance(row.id, a.balance, KINDS[a.kind].liability);
  return row.id;
}

/**
 * Records today's balance (overwrites an earlier entry from the same day).
 * Liabilities are stored as the positive amount owed; assets keep their sign
 * (a bank account in overdraft is negative).
 */
export async function setBalance(accountId: string, balance: number, isLiability: boolean, asOf = todayISO()): Promise<void> {
  const value = isLiability ? Math.abs(balance) : balance;
  check(
    await supabase
      .from('balance_snapshots')
      .upsert({ account_id: accountId, as_of: asOf, balance: value }, { onConflict: 'account_id,as_of' }),
  );
}

export type AccountUpdate = Partial<{
  name: string;
  kind: AccountKind;
  institution: string | null;
  owner_user_id: string | null;
  notes: string | null;
  details: AccountDetails | null;
}>;

/** Edits an account. Changing the kind also updates whether it counts as a debt. */
export async function updateAccount(id: string, changes: AccountUpdate): Promise<void> {
  const row: Record<string, unknown> = { ...changes };
  if (changes.kind) row.is_liability = KINDS[changes.kind].liability;
  check(await supabase.from('accounts').update(row).eq('id', id));
}

export async function setArchived(accountId: string, archived: boolean): Promise<void> {
  check(await supabase.from('accounts').update({ archived }).eq('id', accountId));
}

export async function deleteAccount(accountId: string): Promise<void> {
  check(await supabase.from('accounts').delete().eq('id', accountId));
}

function normalize(a: Account): Account {
  return {
    ...a,
    balance: a.balance == null ? null : Number(a.balance),
    signed_balance: Number(a.signed_balance ?? 0),
  };
}

// --- transactions & sync ----------------------------------------------------

export type Transaction = {
  id: string;
  date: string;
  processed_date: string | null;
  amount: number;
  original_amount: number | null;
  original_currency: string | null;
  description: string;
  memo: string | null;
  category: string | null;
  installments: { number: number; total: number } | null;
  status: 'completed' | 'pending';
};

export async function fetchTransactions(accountId: string, limit = 100): Promise<Transaction[]> {
  const rows = check(
    await supabase
      .from('transactions')
      .select('id, date, processed_date, amount, original_amount, original_currency, description, memo, category, installments, status')
      .eq('account_id', accountId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit),
  ) as Transaction[];
  return rows.map((r) => ({
    ...r,
    amount: Number(r.amount),
    original_amount: r.original_amount == null ? null : Number(r.original_amount),
  }));
}

/** Saved transactions with their categories since a date, for the account's AI insights. */
export async function fetchCategorizedTransactions(
  accountId: string,
  since: string,
): Promise<{ date: string; amount: number; description: string; category: string | null; is_fixed: boolean; is_transfer: boolean }[]> {
  const rows = check(
    await supabase
      .from('transactions')
      .select('date, amount, description, category, is_fixed, is_transfer')
      .eq('account_id', accountId)
      .gte('date', since)
      .order('date', { ascending: false })
      .limit(3000),
  ) as { date: string; amount: number; description: string; category: string | null; is_fixed: boolean | null; is_transfer: boolean | null }[];
  return rows.map((r) => ({ ...r, amount: Number(r.amount), is_fixed: Boolean(r.is_fixed), is_transfer: Boolean(r.is_transfer) }));
}

/** The latest AI insights saved for an account (migration 0010). */
export type AccountInsight = {
  advice: import('./quickInsights').Advice;
  digest: import('./quickInsights').SpendingDigest | null;
  data_as_of: string | null;
  created_at: string;
};

/** null when none were saved yet, or before migration 0010 was run. */
export async function fetchAccountInsight(accountId: string): Promise<AccountInsight | null> {
  const { data, error } = await supabase.from('account_insights').select('advice, digest, data_as_of, created_at').eq('account_id', accountId).maybeSingle();
  if (error) return null;
  return (data as AccountInsight | null) ?? null;
}

export async function saveAccountInsight(input: {
  accountId: string;
  householdId: string;
  advice: AccountInsight['advice'];
  digest: AccountInsight['digest'];
  dataAsOf: string | null;
}): Promise<void> {
  check(
    await supabase.from('account_insights').upsert(
      {
        account_id: input.accountId,
        household_id: input.householdId,
        advice: input.advice,
        digest: input.digest,
        data_as_of: input.dataAsOf,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'account_id' },
    ),
  );
}

export type SyncStatus = {
  institution: string;
  label: string | null;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'success' | 'error';
  error_type: string | null;
  error_message: string | null;
  new_transactions: number;
  last_success_at: string | null;
};

export async function fetchSyncStatus(householdId: string): Promise<SyncStatus[]> {
  return check(
    await supabase.from('sync_status').select('*').eq('household_id', householdId).order('institution'),
  ) as SyncStatus[];
}

export type HouseholdSnapshot = { account_id: string; as_of: string; balance: number };

/** Balance history of every household account (home screen trend). */
export async function fetchHouseholdSnapshots(householdId: string): Promise<HouseholdSnapshot[]> {
  const rows = check(
    await supabase
      .from('balance_snapshots')
      .select('account_id, as_of, balance, accounts!inner(household_id)')
      .eq('accounts.household_id', householdId)
      .order('as_of', { ascending: false })
      .limit(5000),
  ) as unknown as HouseholdSnapshot[];
  return rows.map((r) => ({ account_id: r.account_id, as_of: r.as_of, balance: Number(r.balance) }));
}

export type RecentTransaction = { id: string; date: string; amount: number; description: string; account_name: string | null };

/** The household's latest transactions, across all accounts. */
export async function fetchRecentTransactions(householdId: string, limit = 6): Promise<RecentTransaction[]> {
  const rows = check(
    await supabase
      .from('transactions')
      .select('id, date, amount, description, accounts!inner(household_id, name)')
      .eq('accounts.household_id', householdId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit),
  ) as unknown as { id: string; date: string; amount: number; description: string; accounts: { name: string } | null }[];
  return rows.map((r) => ({ id: r.id, date: r.date, amount: Number(r.amount), description: r.description, account_name: r.accounts?.name ?? null }));
}

// --- insurance (migration 0012) ----------------------------------------------------

const POLICY_NUMBERS = ['premium', 'previous_premium', 'coverage'] as const;
function normalizePolicy(p: Policy): Policy {
  const out = { ...p };
  for (const k of POLICY_NUMBERS) out[k] = out[k] == null ? null : Number(out[k]);
  return out;
}

export async function fetchPolicies(householdId: string): Promise<Policy[]> {
  const rows = check(
    await supabase.from('insurance_policies').select('*').eq('household_id', householdId).order('type').order('created_at'),
  ) as Policy[];
  return rows.map(normalizePolicy);
}

export async function fetchPolicy(id: string): Promise<Policy | null> {
  const row = check(await supabase.from('insurance_policies').select('*').eq('id', id).maybeSingle()) as Policy | null;
  return row ? normalizePolicy(row) : null;
}

export async function createPolicies(householdId: string, list: PolicyInput[]): Promise<void> {
  if (!list.length) return;
  check(await supabase.from('insurance_policies').insert(list.map((p) => ({ ...p, household_id: householdId }))));
}

export async function updatePolicy(id: string, changes: Partial<PolicyInput>): Promise<void> {
  check(await supabase.from('insurance_policies').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id));
}

export async function deletePolicy(id: string): Promise<void> {
  check(await supabase.from('insurance_policies').delete().eq('id', id));
}

// --- cash flow: recurring incomes (migration 0013) ---------------------------------

/** True when an error means migration 0013 hasn't been run yet (the screens then explain it). */
export const isMissingTable = (e: unknown) => /recurring_incomes|income_months|future_plans|schema cache|does not exist|42P01|PGRST205/i.test((e as Error)?.message ?? '');

const num = (v: unknown) => (v == null ? null : Number(v));

export async function fetchIncomes(householdId: string): Promise<RecurringIncome[]> {
  const rows = check(await supabase.from('recurring_incomes').select('*').eq('household_id', householdId).order('created_at')) as RecurringIncome[];
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}

export async function fetchIncome(id: string): Promise<RecurringIncome | null> {
  const row = check(await supabase.from('recurring_incomes').select('*').eq('id', id).maybeSingle()) as RecurringIncome | null;
  return row ? { ...row, amount: Number(row.amount) } : null;
}

export async function createIncome(householdId: string, input: IncomeInput): Promise<string> {
  const row = check(await supabase.from('recurring_incomes').insert({ ...input, household_id: householdId }).select('id').single()) as { id: string };
  return row.id;
}

export async function updateIncome(id: string, changes: Partial<IncomeInput>): Promise<void> {
  check(await supabase.from('recurring_incomes').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id));
}

export async function deleteIncome(id: string): Promise<void> {
  check(await supabase.from('recurring_incomes').delete().eq('id', id));
}

/** The months that differed, from `fromMonth` on, for the household's incomes. */
export async function fetchIncomeMonths(householdId: string, fromMonth: string): Promise<IncomeMonth[]> {
  const rows = check(
    await supabase
      .from('income_months')
      .select('income_id, month, amount, gross, source, recurring_incomes!inner(household_id)')
      .eq('recurring_incomes.household_id', householdId)
      .gte('month', fromMonth),
  ) as unknown as IncomeMonth[];
  return rows.map((r) => ({ income_id: r.income_id, month: r.month, amount: Number(r.amount), gross: num(r.gross), source: r.source }));
}

/** This month came in differently (or from the payslip). */
export async function setIncomeMonth(m: IncomeMonth): Promise<void> {
  check(await supabase.from('income_months').upsert({ ...m, updated_at: new Date().toISOString() }, { onConflict: 'income_id,month' }));
}

/** Back to the usual amount for that month. */
export async function clearIncomeMonth(incomeId: string, month: string): Promise<void> {
  check(await supabase.from('income_months').delete().eq('income_id', incomeId).eq('month', month));
}

/** Credit-card charges from `fromDate` on (for the monthly cash flow). */
export type CardTransactionRow = {
  account_id: string;
  date: string;
  amount: number;
  is_transfer: boolean;
  description: string;
  category: string | null;
  is_fixed: boolean | null;
};

export async function fetchCardTransactions(householdId: string, fromDate: string): Promise<CardTransactionRow[]> {
  const rows = check(
    await supabase
      .from('transactions')
      .select('account_id, date, amount, is_transfer, description, category, is_fixed, accounts!inner(household_id, kind)')
      .eq('accounts.household_id', householdId)
      .eq('accounts.kind', 'credit_card')
      .gte('date', fromDate)
      .limit(5000),
  ) as unknown as CardTransactionRow[];
  return rows.map((r) => ({
    account_id: r.account_id,
    date: r.date,
    amount: Number(r.amount),
    is_transfer: !!r.is_transfer,
    description: r.description ?? '',
    category: r.category ?? null,
    is_fixed: r.is_fixed ?? null,
  }));
}

// --- future plans (migration 0013) ---------------------------------------------------

function normalizePlan(p: Plan): Plan {
  return { ...p, target_amount: Number(p.target_amount), saved_amount: Number(p.saved_amount ?? 0), monthly_contribution: num(p.monthly_contribution) };
}

export async function fetchPlans(householdId: string): Promise<Plan[]> {
  const rows = check(await supabase.from('future_plans').select('*').eq('household_id', householdId).order('target_date', { nullsFirst: false }).order('created_at')) as Plan[];
  return rows.map(normalizePlan);
}

export async function fetchPlan(id: string): Promise<Plan | null> {
  const row = check(await supabase.from('future_plans').select('*').eq('id', id).maybeSingle()) as Plan | null;
  return row ? normalizePlan(row) : null;
}

export async function createPlan(householdId: string, input: PlanInput): Promise<void> {
  check(await supabase.from('future_plans').insert({ ...input, household_id: householdId }));
}

export async function updatePlan(id: string, changes: Partial<PlanInput>): Promise<void> {
  check(await supabase.from('future_plans').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id));
}

export async function deletePlan(id: string): Promise<void> {
  check(await supabase.from('future_plans').delete().eq('id', id));
}

// --- merging two households (migrations 0016–0017) ------------------------------

/** The caller's open merge (an invite they made, or a request on either side), or null. */
export type OpenMerge = {
  id: string;
  status: 'invited' | 'requested';
  role: 'inviter' | 'invitee';
  code_expires_at: string | null;
  requested_at: string | null;
  summary: MergeMoves | null;
  household_name: string;
  other_email: string | null;
  other_name: string | null;
};

async function mergeRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await supabase.rpc(fn, args);
  if (res.error) throw new Error(mergeError(res.error.message));
  return res.data as T;
}

export async function fetchOpenMerge(): Promise<OpenMerge | null> {
  return mergeRpc<OpenMerge | null>('my_open_merge');
}

/** The last merge that happened in this household (for "merged on …"). */
export async function fetchLastMerge(householdId: string): Promise<MergeRow | null> {
  const res = await supabase
    .from('household_merges')
    .select('id, target_household_id, source_household_id, inviter_id, invitee_id, status, code_expires_at, summary, created_at, requested_at, merged_at')
    .eq('target_household_id', householdId)
    .eq('status', 'merged')
    .order('merged_at', { ascending: false })
    .limit(1);
  return ((res.data ?? []) as MergeRow[])[0] ?? null;
}

/** Owner, alone: a one-time code for 30 minutes. Returns it (it's stored only as a hash). */
export async function createMergeInvite(): Promise<{ code: string; expires_at: string }> {
  const rows = await mergeRpc<{ code: string; expires_at: string }[]>('create_merge_invite');
  return rows[0];
}

export async function previewMerge(code: string): Promise<MergePreview> {
  return mergeRpc<MergePreview>('preview_merge', { code });
}

/** The invitee confirms (after reauthenticate). The code is spent. */
export async function requestMerge(code: string, confirmation: string): Promise<string> {
  return mergeRpc<string>('request_merge', { code, confirmation });
}

/** The inviter confirms (after reauthenticate): the merge happens. */
export async function confirmMerge(mergeId: string): Promise<MergeMoves> {
  return mergeRpc<MergeMoves>('confirm_merge', { merge_id: mergeId });
}

export async function cancelMerge(mergeId: string): Promise<void> {
  await mergeRpc('cancel_merge', { merge_id: mergeId });
}

/** Either side, within 7 days, after a fresh sign-in: B gets their own household back. */
export async function undoMerge(mergeId: string, confirmation: string): Promise<void> {
  await mergeRpc('undo_merge', { merge_id: mergeId, confirmation });
}

/**
 * A fresh sign-in with the password, right before a merge step: the server accepts a merge
 * only from a sign-in under 10 minutes old.
 */
export async function reauthenticate(password: string, mfaCode?: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user.email;
  if (!email) throw new Error('צריך להתחבר מחדש.');
  if (!password) throw new Error('צריך להזין את הסיסמה.');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'הסיסמה שגויה.' : error.message);
  // With two-step verification on, the new sign-in needs the code too (the server requires aal2).
  if (mfaCode) await verifySignIn(mfaCode);
}

/** Emails about the merge (api/merge.ts). Best effort: the merge itself already happened. */
export function notifyMerge(mergeId: string, event: 'requested' | 'merged' | 'undone'): void {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
  supabase.auth.getSession().then(({ data }) => {
    const token = data.session?.access_token;
    if (!token) return;
    fetchWithTimeout(`${base}/api/merge`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ merge_id: mergeId, event }),
    }).catch(() => {});
  });
}

/** The admin screen (api/admin.ts). The server decides who the admin is; anyone else gets 403. */
async function adminRequest<T>(action: 'me' | 'users'): Promise<T> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('צריך להתחבר מחדש.');
  const res = await fetchWithTimeout(`${base}/api/admin`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(res.status === 403 ? 'אין הרשאה.' : body.error ?? 'לא הצלחנו לטעון.');
  return body;
}

// Asked once per sign-in: whether to show "ניהול" in the menu.
let adminCheck: { userId: string; result: Promise<boolean> } | null = null;
export async function amIAdmin(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id ?? '';
  if (!userId) return false;
  if (adminCheck?.userId !== userId) {
    adminCheck = { userId, result: adminRequest<{ admin: boolean }>('me').then((r) => r.admin === true, () => false) };
  }
  return adminCheck.result;
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  return (await adminRequest<{ users: AdminUserRow[] }>('users')).users;
}
