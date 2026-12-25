-- BlendIt — merging two households (stage 1: the database)
--
-- Two people who each signed up and run their own household. The owner of household A invites
-- the owner of household B; once both confirm, B's household moves into A's: A stays the owner,
-- B becomes a member, and everything B uploaded moves into A's household.
--
-- Rules (all checked here, in the database; the app is never trusted):
--   * Only the sole member (and owner) of a household can invite, and only the sole member of
--     another household can accept. With max 2 members per household, a merge is always 1 + 1.
--   * The code is single use, valid 30 minutes, stored only as a hash.
--   * Both sides confirm with a fresh sign-in (≤ 10 minutes old) and, where 2FA is on, aal2.
--   * Limits: 3 codes and 3 requests per user a day; one open invite per household.
--   * The merge runs in one transaction that locks both households and checks everything again.
--     Before anything moves, a full copy of B's rows is kept in merge_backups (server only), with
--     the ids of what moved, for the 7-day undo (stage 3).
--   * The same account in both (same institution + account number) is one joint account: A's row
--     stays and gets B's missing balances and transactions. Nothing is deleted without a backup.
--     Possible duplicate policies, and real estate/mortgages on both sides, are only flagged.
--   * household_merges is the audit log: both members see it; only these functions write it.
--
-- Also closes a gap: a user who already has a household could ask to join a second one and
-- end up in two. Now joining another household works only if your own household is empty
-- (it's removed on approval); otherwise you merge. create_household also refuses a second one.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.household_merges (
  id                   uuid primary key default gen_random_uuid(),
  target_household_id  uuid not null references public.households (id) on delete cascade,  -- A: the one that stays
  source_household_id  uuid references public.households (id) on delete set null,           -- B: merged into A
  inviter_id           uuid references auth.users (id) on delete set null,
  invitee_id           uuid references auth.users (id) on delete set null,
  code_hash            text unique,             -- sha256 of the code; null once used or cancelled
  code_expires_at      timestamptz,
  status               text not null default 'invited'
                       check (status in ('invited', 'requested', 'merged', 'cancelled', 'undone')),
  summary              jsonb,                   -- counts and items to review; never amounts
  created_at           timestamptz not null default now(),
  requested_at         timestamptz,
  merged_at            timestamptz,
  undone_at            timestamptz,
  cancelled_by         uuid references auth.users (id) on delete set null
);

create index if not exists household_merges_target on public.household_merges (target_household_id);
create index if not exists household_merges_source on public.household_merges (source_household_id);

alter table public.household_merges enable row level security;
revoke all on table public.household_merges from public, anon, authenticated;
grant select on table public.household_merges to authenticated;
grant all on table public.household_merges to service_role;

drop policy if exists "both sides see their merges" on public.household_merges;
create policy "both sides see their merges" on public.household_merges
  for select using (
    inviter_id = auth.uid() or invitee_id = auth.uid()
    or public.is_household_member(target_household_id)
  );

-- A copy of everything that moved, for undo. Server only.
create table if not exists public.merge_backups (
  merge_id    uuid primary key references public.household_merges (id) on delete cascade,
  data        jsonb not null,   -- B's rows as they were, table by table
  moved       jsonb not null,   -- ids that moved, and joint accounts: source id -> target id
  created_at  timestamptz not null default now()
);

alter table public.merge_backups enable row level security;
revoke all on table public.merge_backups from public, anon, authenticated;
grant select, delete on table public.merge_backups to service_role;

-- ---------------------------------------------------------------------------
-- Helpers (internal: called only from the functions below)
-- ---------------------------------------------------------------------------

-- The caller signed in (password, passkey, email code) within the last max_age, and passed 2FA if on.
create or replace function public.recent_sign_in(max_age interval)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.mfa_satisfied() and coalesce((
    select max((m->>'timestamp')::bigint)
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) m
    where (m->>'timestamp') ~ '^[0-9]+$'
  ), 0) >= extract(epoch from now() - max_age);
$$;

-- The household the caller runs alone (owner and only member), or null.
create or replace function public.solo_household()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.household_id from public.household_members m
  where m.user_id = auth.uid() and m.role = 'owner'
    and (select count(*) from public.household_members x where x.household_id = m.household_id) = 1
  order by m.joined_at
  limit 1;
$$;

-- Does a household hold any data?
create or replace function public.household_has_data(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.accounts where household_id = hid)
      or exists (select 1 from public.insurance_policies where household_id = hid)
      or exists (select 1 from public.recurring_incomes where household_id = hid)
      or exists (select 1 from public.future_plans where household_id = hid)
      or exists (select 1 from public.imports where household_id = hid);
$$;

-- What a merge of src into dst would move, and what needs a look. Counts only, never amounts.
create or replace function public.merge_summary(src uuid, dst uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'accounts',      (select count(*) from public.accounts where household_id = src),
    'snapshots',     (select count(*) from public.balance_snapshots b join public.accounts a on a.id = b.account_id where a.household_id = src),
    'transactions',  (select count(*) from public.transactions t join public.accounts a on a.id = t.account_id where a.household_id = src),
    'policies',      (select count(*) from public.insurance_policies where household_id = src),
    'incomes',       (select count(*) from public.recurring_incomes where household_id = src),
    'plans',         (select count(*) from public.future_plans where household_id = src),
    'imports',       (select count(*) from public.imports where household_id = src),
    -- Same institution + account number on both sides: becomes one joint account.
    'joint_accounts', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.id, 'target', t.id))
      from public.accounts s
      join public.accounts t on t.household_id = dst and t.institution = s.institution and t.external_id = s.external_id
      where s.household_id = src and s.institution is not null and s.external_id is not null
    ), '[]'::jsonb),
    -- Looks like the same policy (no policy numbers are kept, so only flagged).
    'review_policies', coalesce((
      select jsonb_agg(s.id)
      from public.insurance_policies s
      where s.household_id = src and exists (
        select 1 from public.insurance_policies t
        where t.household_id = dst and t.type = s.type and lower(t.insurer) = lower(s.insurer)
          and coalesce(lower(t.product), '') = coalesce(lower(s.product), '')
      )
    ), '[]'::jsonb),
    -- Real estate or a mortgage on both sides: maybe the same one, so it isn't counted twice unseen.
    'review_accounts', coalesce((
      select jsonb_agg(s.id)
      from public.accounts s
      where s.household_id = src and s.kind in ('real_estate', 'mortgage')
        and exists (select 1 from public.accounts t where t.household_id = dst and t.kind = s.kind)
        and not exists (
          select 1 from public.accounts t
          where t.household_id = dst and t.institution = s.institution and t.external_id = s.external_id
        )
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.recent_sign_in(interval) from public, anon, authenticated;
revoke all on function public.solo_household() from public, anon, authenticated;
revoke all on function public.household_has_data(uuid) from public, anon, authenticated;
revoke all on function public.merge_summary(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. A (owner, alone): create a merge code
-- ---------------------------------------------------------------------------

create or replace function public.create_merge_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid := public.solo_household();
  clean text;
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'not authenticated';
  end if;
  if hid is null then
    raise exception 'only the sole owner of a household can invite to a merge';
  end if;
  perform 1 from public.households where id = hid for update;
  if (select count(*) from public.household_merges
      where inviter_id = auth.uid() and created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many merge invites today';
  end if;
  -- One open invite per household: a new code replaces the old one.
  update public.household_merges set status = 'cancelled', code_hash = null, cancelled_by = auth.uid()
    where target_household_id = hid and status = 'invited';
  clean := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.household_merges (target_household_id, inviter_id, code_hash, code_expires_at)
    values (hid, auth.uid(), encode(sha256(convert_to(clean, 'UTF8')), 'hex'), now() + interval '30 minutes')
    returning household_merges.code_expires_at into expires_at;
  code := clean;
  return next;
end;
$$;

-- The open invite a code points to, locked; null if not valid. Internal.
create or replace function public.merge_invite_for(code text)
returns public.household_merges
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  r public.household_merges;
begin
  if length(clean) < 12 then
    return null;
  end if;
  select * into r from public.household_merges
    where code_hash = encode(sha256(convert_to(clean, 'UTF8')), 'hex') for update;
  if r.id is null or r.status <> 'invited' or r.code_expires_at < now() then
    return null;
  end if;
  return r;
end;
$$;

revoke all on function public.merge_invite_for(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. B: see what a code would do (changes nothing)
-- ---------------------------------------------------------------------------

create or replace function public.preview_merge(code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.household_merges;
  src uuid := public.solo_household();
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'not authenticated';
  end if;
  r := public.merge_invite_for(code);
  if r.id is null or src is null or src = r.target_household_id
     or (select count(*) from public.household_members where household_id = r.target_household_id) <> 1 then
    raise exception 'invalid merge code';
  end if;
  return jsonb_build_object(
    'household_name', (select name from public.households where id = r.target_household_id),
    'inviter_name', (select display_name from public.household_members where household_id = r.target_household_id and user_id = r.inviter_id),
    'inviter_email', (select email from auth.users where id = r.inviter_id),
    'expires_at', r.code_expires_at,
    'moves', public.merge_summary(src, r.target_household_id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. B: confirm (types "מיזוג", fresh sign-in). The code is spent.
-- ---------------------------------------------------------------------------

create or replace function public.request_merge(code text, confirmation text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.household_merges;
  src uuid := public.solo_household();
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if trim(coalesce(confirmation, '')) <> 'מיזוג' then
    raise exception 'confirmation word missing';
  end if;
  if not public.recent_sign_in(interval '10 minutes') then
    raise exception 'sign in again to confirm';
  end if;
  if (select count(*) from public.household_merges
      where invitee_id = auth.uid() and requested_at > now() - interval '1 day') >= 3 then
    raise exception 'too many merge requests today';
  end if;
  r := public.merge_invite_for(code);
  if r.id is null or src is null or src = r.target_household_id
     or (select count(*) from public.household_members where household_id = r.target_household_id) <> 1 then
    raise exception 'invalid merge code';
  end if;
  update public.household_merges
    set status = 'requested', code_hash = null, invitee_id = auth.uid(), source_household_id = src,
        requested_at = now(), summary = public.merge_summary(src, r.target_household_id)
    where id = r.id;
  -- B's other ways in are closed while the merge waits.
  update public.join_requests set status = 'cancelled', decided_at = now()
    where user_id = auth.uid() and status = 'pending';
  return r.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. A: confirm (fresh sign-in) — the merge itself, in this one transaction
-- ---------------------------------------------------------------------------

create or replace function public.confirm_merge(merge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.household_merges;
  src uuid;
  dst uuid;
  j record;
  v_backup jsonb;
  v_moved jsonb;
  v_summary jsonb;
  missing bigint;
  member_name text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select * into r from public.household_merges where id = merge_id for update;
  if r.id is null or r.inviter_id <> auth.uid() or not public.is_household_owner(r.target_household_id) then
    raise exception 'only the inviting owner can confirm this merge';
  end if;
  if r.status <> 'requested' then
    raise exception 'this merge is not waiting for confirmation';
  end if;
  if r.requested_at < now() - interval '1 day' then
    update public.household_merges set status = 'cancelled', cancelled_by = auth.uid() where id = r.id;
    raise exception 'the merge request expired';
  end if;
  if not public.recent_sign_in(interval '10 minutes') then
    raise exception 'sign in again to confirm';
  end if;
  src := r.source_household_id;
  dst := r.target_household_id;

  -- Lock both households (in a fixed order), then check everything again.
  perform 1 from public.households where id in (src, dst) order by id for update;
  if src is null or src = dst
     or (select count(*) from public.household_members where household_id = dst) <> 1
     or (select count(*) from public.household_members where household_id = src) <> 1
     or not exists (select 1 from public.household_members where household_id = src and user_id = r.invitee_id and role = 'owner') then
    raise exception 'the households changed since the request; start again';
  end if;

  v_summary := public.merge_summary(src, dst);

  -- Full copy of B's rows, before anything moves.
  v_backup := jsonb_build_object(
    'household', (select to_jsonb(h) from public.households h where id = src),
    'members', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.household_members m where household_id = src),
    'accounts', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.accounts a where household_id = src),
    'balance_snapshots', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.balance_snapshots b join public.accounts a on a.id = b.account_id where a.household_id = src),
    'transactions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.transactions t join public.accounts a on a.id = t.account_id where a.household_id = src),
    'account_insights', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.account_insights i where household_id = src),
    'imports', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.imports i where household_id = src),
    'merchant_categories', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.merchant_categories c where household_id = src),
    'insurance_policies', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.insurance_policies p where household_id = src),
    'recurring_incomes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.recurring_incomes x where household_id = src),
    'income_months', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.income_months m join public.recurring_incomes x on x.id = m.income_id where x.household_id = src),
    'future_plans', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.future_plans f where household_id = src)
  );
  v_moved := jsonb_build_object(
    'joint_accounts', v_summary->'joint_accounts',
    'accounts', (select coalesce(jsonb_agg(id), '[]') from public.accounts where household_id = src
                 and not (id::text in (select jsonb_array_elements(v_summary->'joint_accounts')->>'source'))),
    'imports', (select coalesce(jsonb_agg(id), '[]') from public.imports where household_id = src),
    'insurance_policies', (select coalesce(jsonb_agg(id), '[]') from public.insurance_policies where household_id = src),
    'recurring_incomes', (select coalesce(jsonb_agg(id), '[]') from public.recurring_incomes where household_id = src),
    'future_plans', (select coalesce(jsonb_agg(id), '[]') from public.future_plans where household_id = src),
    'merchant_categories', (select coalesce(jsonb_agg(merchant), '[]') from public.merchant_categories c where household_id = src
                            and not exists (select 1 from public.merchant_categories d where d.household_id = dst and d.merchant = c.merchant))
  );
  insert into public.merge_backups (merge_id, data, moved) values (r.id, v_backup, v_moved);

  -- B joins A first, so everything that names B as its owner stays valid.
  select display_name into member_name from public.household_members where household_id = src and user_id = r.invitee_id;
  insert into public.household_members (household_id, user_id, display_name, role)
    values (dst, r.invitee_id, member_name, 'member');

  -- Joint accounts: A's row stays; B's balances and transactions it lacks are added.
  for j in select (x->>'source')::uuid as s, (x->>'target')::uuid as t from jsonb_array_elements(v_summary->'joint_accounts') x loop
    insert into public.balance_snapshots (account_id, as_of, balance, created_at)
      select j.t, as_of, balance, created_at from public.balance_snapshots where account_id = j.s
      on conflict (account_id, as_of) do nothing;
    insert into public.transactions (account_id, external_id, date, processed_date, amount, original_amount, original_currency,
                                     description, memo, category, is_fixed, installments, status, created_at)
      select j.t, s.external_id, s.date, s.processed_date, s.amount, s.original_amount, s.original_currency,
             s.description, s.memo, s.category, s.is_fixed, s.installments, s.status, s.created_at
      from public.transactions s
      where s.account_id = j.s
        and not exists (
          select 1 from public.transactions t
          where t.account_id = j.t
            and (t.external_id = s.external_id
                 or (s.external_id is null and t.date = s.date and t.amount = s.amount and t.description = s.description))
        );
    update public.imports set account_id = j.t where account_id = j.s;
    update public.future_plans set account_id = j.t where account_id = j.s;
    if not exists (select 1 from public.account_insights where account_id = j.t) then
      update public.account_insights set account_id = j.t, household_id = dst where account_id = j.s;
    end if;
    delete from public.accounts where id = j.s;  -- its copy is in merge_backups
  end loop;

  -- Everything else moves as is.
  update public.accounts set household_id = dst, updated_at = now() where household_id = src;
  update public.account_insights set household_id = dst where household_id = src;
  update public.imports set household_id = dst where household_id = src;
  update public.insurance_policies set household_id = dst where household_id = src;
  update public.recurring_incomes set household_id = dst where household_id = src;
  update public.future_plans set household_id = dst where household_id = src;
  insert into public.merchant_categories (household_id, merchant, category, is_fixed, is_transfer, source, updated_at)
    select dst, merchant, category, is_fixed, is_transfer, source, updated_at
    from public.merchant_categories where household_id = src
    on conflict (household_id, merchant) do nothing;  -- A's own categories win
  delete from public.merchant_categories where household_id = src;

  -- Nothing lost: every transaction and balance of B is now in A's household (a joint
  -- account's duplicates count as there). Otherwise everything rolls back.
  select count(*) into missing
  from jsonb_to_recordset(v_backup->'transactions') as bt(id uuid, account_id uuid, external_id text, date date, amount numeric, description text)
  where not exists (
    select 1 from public.transactions t join public.accounts a on a.id = t.account_id
    where a.household_id = dst
      and t.account_id = coalesce((select (x->>'target')::uuid from jsonb_array_elements(v_summary->'joint_accounts') x
                                   where (x->>'source')::uuid = bt.account_id), bt.account_id)
      and (t.id = bt.id or t.external_id = bt.external_id
           or (bt.external_id is null and t.date = bt.date and t.amount = bt.amount and t.description = bt.description))
  );
  select missing + count(*) into missing
  from jsonb_to_recordset(v_backup->'balance_snapshots') as bs(account_id uuid, as_of date)
  where not exists (
    select 1 from public.balance_snapshots b join public.accounts a on a.id = b.account_id
    where a.household_id = dst and b.as_of = bs.as_of
      and b.account_id = coalesce((select (x->>'target')::uuid from jsonb_array_elements(v_summary->'joint_accounts') x
                                   where (x->>'source')::uuid = bs.account_id), bs.account_id)
  );
  if missing > 0 then
    raise exception 'merge check failed: % row(s) would be lost', missing;
  end if;

  -- B's old household: empty, no members, closed. Kept 7 days for undo, then removed.
  update public.join_requests set status = 'cancelled', decided_at = now()
    where household_id in (src, dst) and status = 'pending';
  update public.households set invite_open = false, invite_expires_at = null where id in (src, dst);
  delete from public.household_members where household_id = src;
  update public.household_merges set status = 'merged', merged_at = now(), summary = v_summary where id = r.id;
  update public.household_merges set status = 'cancelled', code_hash = null
    where status in ('invited', 'requested') and id <> r.id
      and (target_household_id in (src, dst) or source_household_id in (src, dst));
  return v_summary;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Either side: cancel before the merge happens
-- ---------------------------------------------------------------------------

create or replace function public.cancel_merge(merge_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.household_merges;
begin
  select * into r from public.household_merges where id = merge_id for update;
  if r.id is null or auth.uid() is null or auth.uid() not in (coalesce(r.inviter_id, '00000000-0000-0000-0000-000000000000'::uuid),
                                                             coalesce(r.invitee_id, '00000000-0000-0000-0000-000000000000'::uuid)) then
    raise exception 'not your merge';
  end if;
  if r.status not in ('invited', 'requested') then
    return r.status;
  end if;
  update public.household_merges set status = 'cancelled', code_hash = null, cancelled_by = auth.uid() where id = r.id;
  return 'cancelled';
end;
$$;

revoke all on function public.create_merge_invite() from public, anon;
revoke all on function public.preview_merge(text) from public, anon;
revoke all on function public.request_merge(text, text) from public, anon;
revoke all on function public.confirm_merge(uuid) from public, anon;
revoke all on function public.cancel_merge(uuid) from public, anon;
grant execute on function public.create_merge_invite() to authenticated;
grant execute on function public.preview_merge(text) to authenticated;
grant execute on function public.request_merge(text, text) to authenticated;
grant execute on function public.confirm_merge(uuid) to authenticated;
grant execute on function public.cancel_merge(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- No more households in two: join or create only when you don't already have one with data
-- ---------------------------------------------------------------------------

create or replace function public.create_household(household_name text, member_name text)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  h public.households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'already in a household';
  end if;
  insert into public.households (name, created_by) values (household_name, auth.uid()) returning * into h;
  insert into public.household_members (household_id, user_id, display_name, role)
    values (h.id, auth.uid(), member_name, 'owner');
  return h;
end;
$$;

-- The requester may still be the sole member of an empty household of their own (e.g. created by
-- mistake). It's removed when they're approved. A household with data has to be merged instead.
create or replace function public.leave_empty_households(uid uuid, keep uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  for hid in select household_id from public.household_members where user_id = uid and household_id <> keep loop
    if (select count(*) from public.household_members where household_id = hid) > 1 or public.household_has_data(hid) then
      raise exception 'already in a household with data; use a merge instead';
    end if;
    delete from public.households where id = hid;
  end loop;
end;
$$;

revoke all on function public.leave_empty_households(uuid, uuid) from public, anon, authenticated;

create or replace function public.request_join(code text, member_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  h public.households;
  n int;
  hid uuid;
  clean text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if length(trim(coalesce(member_name, ''))) = 0 then
    raise exception 'name required';
  end if;
  if length(clean) < 12 then
    raise exception 'invalid invite code';
  end if;
  select * into h from public.households where invite_code = clean for update;
  if h.id is null then
    raise exception 'invalid invite code';
  end if;
  if exists (select 1 from public.household_members where household_id = h.id and user_id = auth.uid()) then
    return 'member';
  end if;
  if not h.invite_open or h.invite_expires_at is null or h.invite_expires_at < now() then
    raise exception 'invalid invite code';
  end if;
  -- Already in a household: only an empty one of your own (it goes on approval).
  for hid in select household_id from public.household_members where user_id = auth.uid() loop
    if (select count(*) from public.household_members where household_id = hid) > 1 or public.household_has_data(hid) then
      raise exception 'already in a household with data; use a merge instead';
    end if;
  end loop;
  select count(*) into n from public.household_members where household_id = h.id;
  if n >= h.max_members then
    raise exception 'invalid invite code';
  end if;
  update public.join_requests set status = 'cancelled', decided_at = now()
    where user_id = auth.uid() and status = 'pending';
  insert into public.join_requests (household_id, user_id, display_name)
    values (h.id, auth.uid(), trim(member_name));
  -- Single use: the code is spent.
  update public.households set invite_open = false, invite_expires_at = null where id = h.id;
  return 'pending';
end;
$$;

create or replace function public.decide_join_request(request_id uuid, approve boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.join_requests;
  h public.households;
  n int;
begin
  select * into r from public.join_requests where id = request_id for update;
  if r.id is null or not public.is_household_owner(r.household_id) then
    raise exception 'only the household owner can decide on join requests';
  end if;
  if r.status <> 'pending' then
    return r.status;
  end if;
  if not approve then
    update public.join_requests set status = 'rejected', decided_at = now(), decided_by = auth.uid() where id = r.id;
    return 'rejected';
  end if;
  select * into h from public.households where id = r.household_id for update;
  select count(*) into n from public.household_members where household_id = h.id;
  if n >= h.max_members then
    raise exception 'household is full';
  end if;
  -- Checked again now: the requester may have added data since asking.
  perform public.leave_empty_households(r.user_id, h.id);
  insert into public.household_members (household_id, user_id, display_name)
    values (h.id, r.user_id, r.display_name)
    on conflict (household_id, user_id) do nothing;
  update public.join_requests set status = 'approved', decided_at = now(), decided_by = auth.uid() where id = r.id;
  -- Household full: the code stops working and other open requests are closed.
  if n + 1 >= h.max_members then
    update public.households set invite_open = false where id = h.id;
    update public.join_requests set status = 'rejected', decided_at = now(), decided_by = auth.uid()
      where household_id = h.id and status = 'pending';
  end if;
  return 'approved';
end;
$$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.request_join(text, text) from public, anon;
revoke all on function public.decide_join_request(uuid, boolean) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.request_join(text, text) to authenticated;
grant execute on function public.decide_join_request(uuid, boolean) to authenticated;
