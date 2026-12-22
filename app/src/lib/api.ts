import { supabase } from './supabase';
import { KINDS, type AccountKind } from './accountKinds';
import { todayISO } from './format';
import type { Frequency, KindFrequencies } from './reportDue';
import type { Policy, PolicyInput } from './insurance';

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
  return check(
    await supabase
      .from('household_members')
      .select('user_id, display_name, role, color, email_reminders')
      .eq('household_id', householdId)
      .order('joined_at'),
  ) as Member[];
}

export async function createHousehold(name: string, memberName: string): Promise<void> {
  check(await supabase.rpc('create_household', { household_name: name, member_name: memberName }));
}

/** Owner only: a new one-time invite code, valid for 15 minutes (replaces any earlier one). */
export async function createInvite(householdId: string): Promise<void> {
  const res = await supabase.rpc('create_invite', { hid: householdId });
  if (res.error?.message.includes('household is full')) throw new Error('משק הבית מלא');
  check(res);
}

/** Headings hidden from the product catalog ("לא רלוונטי לנו"). Any member may change it. */
export async function setHiddenKinds(householdId: string, kinds: AccountKind[]): Promise<void> {
  check(await supabase.from('households').update({ hidden_kinds: kinds }).eq('id', householdId));
}

/** The household's reminder frequencies as saved now (another member may have changed them). */
export async function fetchReportFrequencies(householdId: string): Promise<KindFrequencies | null> {
  const row = check(await supabase.from('households').select('report_frequencies').eq('id', householdId).maybeSingle()) as { report_frequencies: KindFrequencies | null } | null;
  return row?.report_frequencies ?? null;
}

/** Reminder frequency per kind, for the whole household. Any member may change it. */
export async function setReportFrequencies(householdId: string, frequencies: KindFrequencies): Promise<void> {
  check(await supabase.from('households').update({ report_frequencies: frequencies }).eq('id', householdId));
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
