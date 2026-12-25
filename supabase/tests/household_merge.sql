-- Merging two households (migration 0016): only the right people can do it, nothing is lost,
-- and the merged household stays isolated from everyone else.
--
-- Run on a LOCAL / test database only (fake users and data, everything rolled back):
--   psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/household_merge.sql
-- A failure raises an exception and the run stops.

begin;

-- A invites, B merges in, C is a stranger with a household of their own.
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000000a1', 'merge-a@test.invalid'),
  ('00000000-0000-4000-a000-0000000000b1', 'merge-b@test.invalid'),
  ('00000000-0000-4000-a000-0000000000c1', 'merge-c@test.invalid');

-- Signs in as uid; age = seconds since that sign-in (for the "fresh sign-in" rule).
create function pg_temp.claims(uid uuid, age int default 0) returns text language sql as $$
  select json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1',
                           'amr', json_build_array(json_build_object('method', 'password',
                                  'timestamp', extract(epoch from now())::bigint - age)))::text
$$;

-- Each creates a household the normal way.
do $$
declare
  u uuid;
begin
  foreach u in array array['00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-0000000000b1', '00000000-0000-4000-a000-0000000000c1']::uuid[] loop
    perform set_config('request.jwt.claims', pg_temp.claims(u), true);
    set local role authenticated;
    perform public.create_household('בית ' || right(u::text, 2), 'חבר ' || right(u::text, 2));
    -- A second household is refused.
    begin
      perform public.create_household('עוד אחד', 'x');
      raise exception 'FAIL: a second household was created';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
  end loop;
end $$;

create temp table ids as
select
  (select household_id from public.household_members where user_id = '00000000-0000-4000-a000-0000000000a1') as ha,
  (select household_id from public.household_members where user_id = '00000000-0000-4000-a000-0000000000b1') as hb,
  (select household_id from public.household_members where user_id = '00000000-0000-4000-a000-0000000000c1') as hc;

-- Data. A: a joint bank account, a home, a policy. B: the same bank account (same number), a pension,
-- a home of their own, a look-alike policy, an income, a plan, categories, an import.
insert into public.accounts (id, household_id, owner_user_id, kind, institution, external_id, name)
select x.id, x.h, x.o, x.k::public.account_kind, x.i, x.e, x.n from ids, lateral (values
  ('00000000-0000-4000-c000-0000000000a1'::uuid, ids.ha, '00000000-0000-4000-a000-0000000000a1'::uuid, 'bank', 'leumi', '123', 'עו"ש משותף'),
  ('00000000-0000-4000-c000-0000000000a2'::uuid, ids.ha, '00000000-0000-4000-a000-0000000000a1'::uuid, 'real_estate', null, null, 'דירה א'),
  ('00000000-0000-4000-c000-0000000000b1'::uuid, ids.hb, '00000000-0000-4000-a000-0000000000b1'::uuid, 'bank', 'leumi', '123', 'עו"ש משותף (ב)'),
  ('00000000-0000-4000-c000-0000000000b2'::uuid, ids.hb, '00000000-0000-4000-a000-0000000000b1'::uuid, 'pension', 'מגדל', '777', 'פנסיה ב'),
  ('00000000-0000-4000-c000-0000000000b3'::uuid, ids.hb, '00000000-0000-4000-a000-0000000000b1'::uuid, 'real_estate', null, null, 'דירה ב'),
  ('00000000-0000-4000-c000-0000000000c1'::uuid, ids.hc, '00000000-0000-4000-a000-0000000000c1'::uuid, 'bank', 'leumi', '123', 'של ג')
) as x(id, h, o, k, i, e, n);

insert into public.balance_snapshots (account_id, as_of, balance) values
  ('00000000-0000-4000-c000-0000000000a1', '2026-11-30', 1000),
  ('00000000-0000-4000-c000-0000000000b1', '2026-11-30', 1000),   -- same day on both: one row
  ('00000000-0000-4000-c000-0000000000b1', '2026-10-31', 900),    -- only B has it: added
  ('00000000-0000-4000-c000-0000000000b2', '2026-11-30', 50000),
  ('00000000-0000-4000-c000-0000000000b3', '2026-11-30', 1500000);
insert into public.transactions (account_id, external_id, date, amount, description) values
  ('00000000-0000-4000-c000-0000000000a1', 't1', '2026-11-01', -50, 'סופר'),
  ('00000000-0000-4000-c000-0000000000b1', 't1', '2026-11-01', -50, 'סופר'),        -- same: once
  ('00000000-0000-4000-c000-0000000000b1', 't2', '2026-11-02', -70, 'דלק'),         -- added
  ('00000000-0000-4000-c000-0000000000b1', null, '2026-11-03', -20, 'קפה'),         -- added (no id)
  ('00000000-0000-4000-c000-0000000000b2', null, '2026-11-04', 1000, 'הפקדה');
insert into public.insurance_policies (id, household_id, owner_user_id, type, insurer, product)
select x.id, x.h, x.o, x.t, x.i, x.p from ids, lateral (values
  ('00000000-0000-4000-d000-0000000000a1'::uuid, ids.ha, '00000000-0000-4000-a000-0000000000a1'::uuid, 'health', 'הראל', 'בריאות'),
  ('00000000-0000-4000-d000-0000000000b1'::uuid, ids.hb, '00000000-0000-4000-a000-0000000000b1'::uuid, 'health', 'הראל', 'בריאות'),
  ('00000000-0000-4000-d000-0000000000b2'::uuid, ids.hb, '00000000-0000-4000-a000-0000000000b1'::uuid, 'car', 'הפניקס', null)
) as x(id, h, o, t, i, p);
insert into public.recurring_incomes (id, household_id, owner_user_id, label, amount)
select '00000000-0000-4000-e000-0000000000b1', hb, '00000000-0000-4000-a000-0000000000b1', 'משכורת ב', 100 from ids;
insert into public.income_months (income_id, month, amount) values ('00000000-0000-4000-e000-0000000000b1', '2026-11-01', 100);
insert into public.future_plans (id, household_id, title, target_amount, account_id)
select '00000000-0000-4000-f000-0000000000b1', hb, 'חופשה', 1000, '00000000-0000-4000-c000-0000000000b1' from ids;
insert into public.merchant_categories (household_id, merchant, category)
select ha, 'סופר', 'מזון (של א)' from ids union all
select hb, 'סופר', 'מזון (של ב)' from ids union all
select hb, 'דלק', 'רכב' from ids;
insert into public.imports (household_id, account_id, kind, file_name)
select hb, '00000000-0000-4000-c000-0000000000b1', 'transactions', 'b.xlsx' from ids;

-- ---------------------------------------------------------------------------
do $$
declare
  ha uuid := (select ha from ids);
  hb uuid := (select hb from ids);
  hc uuid := (select hc from ids);
  code text;
  code_c text;
  mid uuid;
  p jsonb;
  s jsonb;
  n int;
  a uuid := '00000000-0000-4000-a000-0000000000a1';
  b uuid := '00000000-0000-4000-a000-0000000000b1';
  c uuid := '00000000-0000-4000-a000-0000000000c1';
begin
  -- A creates a code. Nobody but the server ever sees it stored in clear.
  perform set_config('request.jwt.claims', pg_temp.claims(a), true);
  set local role authenticated;
  select x.code into code from public.create_merge_invite() x;
  if length(code) < 12 then raise exception 'FAIL: short code'; end if;
  reset role;
  if exists (select 1 from public.household_merges where code_hash = code) then raise exception 'FAIL: code stored in clear'; end if;

  -- B previews: sees A's email and counts, and nothing changes.
  perform set_config('request.jwt.claims', pg_temp.claims(b), true);
  set local role authenticated;
  p := public.preview_merge(lower(code));  -- case and spaces don't matter
  if p->>'inviter_email' <> 'merge-a@test.invalid' then raise exception 'FAIL: preview inviter %', p; end if;
  if (p->'moves'->>'accounts')::int <> 3 or (p->'moves'->>'policies')::int <> 2 then raise exception 'FAIL: preview counts %', p; end if;
  if jsonb_array_length(p->'moves'->'joint_accounts') <> 1 then raise exception 'FAIL: joint account not found %', p; end if;
  if jsonb_array_length(p->'moves'->'review_policies') <> 1 then raise exception 'FAIL: look-alike policy not flagged %', p; end if;
  if jsonb_array_length(p->'moves'->'review_accounts') <> 1 then raise exception 'FAIL: two homes not flagged %', p; end if;
  if p::text ~ '1500000|50000' then raise exception 'FAIL: preview shows amounts'; end if;
  -- Item by item (0018): B's accounts by type and name, policies, income; never numbers.
  if p->'moves' ? 'items' then
    if jsonb_array_length(p->'moves'->'items'->'accounts') <> 3 then raise exception 'FAIL: item list %', p->'moves'->'items'; end if;
    if not (p->'moves'->'items'->'accounts')::text like '%פנסיה ב%' then raise exception 'FAIL: account names missing'; end if;
    if jsonb_array_length(p->'moves'->'items'->'policies') <> 2 or jsonb_array_length(p->'moves'->'items'->'incomes') <> 1 then raise exception 'FAIL: policy/income items'; end if;
    if (p->'moves'->'items')::text ~ '777|123' then raise exception 'FAIL: account numbers in the item list'; end if;
  end if;
  -- Still can't see A's data.
  if exists (select 1 from public.accounts where household_id = ha) then raise exception 'LEAK: B sees A before the merge'; end if;

  -- Without the confirmation word, or with a stale sign-in: refused.
  begin
    perform public.request_merge(code, 'כן');
    raise exception 'FAIL: merged without the confirmation word';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', pg_temp.claims(b, 3600), true);
  set local role authenticated;
  begin
    perform public.request_merge(code, 'מיזוג');
    raise exception 'FAIL: merged with a stale sign-in';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;

  -- B confirms properly. The code is spent.
  perform set_config('request.jwt.claims', pg_temp.claims(b), true);
  set local role authenticated;
  mid := public.request_merge(code, 'מיזוג');
  begin
    perform public.preview_merge(code);
    raise exception 'FAIL: code works twice';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  -- B can't confirm on A's behalf.
  begin
    perform public.confirm_merge(mid);
    raise exception 'FAIL: the invitee confirmed the merge';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;

  -- C (a stranger) can't use, confirm or cancel it, or read it.
  perform set_config('request.jwt.claims', pg_temp.claims(c), true);
  set local role authenticated;
  begin
    perform public.confirm_merge(mid);
    raise exception 'FAIL: a stranger confirmed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.cancel_merge(mid);
    raise exception 'FAIL: a stranger cancelled';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if exists (select 1 from public.household_merges where id = mid) then raise exception 'LEAK: a stranger sees the merge'; end if;
  begin
    perform 1 from public.merge_backups limit 1;
    raise exception 'LEAK: app users can read merge_backups';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.household_merges (target_household_id, inviter_id, status) values (hc, c, 'requested');
    raise exception 'FAIL: app users can write household_merges';
  exception when insufficient_privilege then null;
  end;
  -- A stranger's own code can't pull them into A either (A is no longer inviting with it).
  select x.code into code_c from public.create_merge_invite() x;
  reset role;

  -- Who sees the open merge (0017): the two sides, each with the other's email; not C.
  if to_regprocedure('public.my_open_merge()') is not null then
    perform set_config('request.jwt.claims', pg_temp.claims(c), true);
    set local role authenticated;
    p := public.my_open_merge();
    if p is not null and p->>'id' = mid::text then raise exception 'LEAK: a stranger sees the open merge'; end if;
    reset role;
    perform set_config('request.jwt.claims', pg_temp.claims(a), true);
    set local role authenticated;
    p := public.my_open_merge();
    if p->>'role' <> 'inviter' or p->>'other_email' <> 'merge-b@test.invalid' or p->>'status' <> 'requested' then raise exception 'FAIL: inviter open merge %', p; end if;
    begin
      perform public.claim_merge_notice(mid, 'requested');
      raise exception 'FAIL: app users can claim merge notices';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform set_config('request.jwt.claims', pg_temp.claims(b), true);
    set local role authenticated;
    p := public.my_open_merge();
    if p->>'role' <> 'invitee' or p->>'other_email' <> 'merge-a@test.invalid' then raise exception 'FAIL: invitee open merge %', p; end if;
    reset role;
    -- Each email once.
    if not public.claim_merge_notice(mid, 'requested') then raise exception 'FAIL: first claim'; end if;
    if public.claim_merge_notice(mid, 'requested') then raise exception 'FAIL: email would go twice'; end if;
    perform public.release_merge_notice(mid, 'requested');
    if not public.claim_merge_notice(mid, 'requested') then raise exception 'FAIL: claim after release'; end if;
  end if;

  -- A with a stale sign-in: refused. Fresh: the merge happens.
  perform set_config('request.jwt.claims', pg_temp.claims(a, 3600), true);
  set local role authenticated;
  begin
    perform public.confirm_merge(mid);
    raise exception 'FAIL: confirmed with a stale sign-in';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', pg_temp.claims(a), true);
  set local role authenticated;
  s := public.confirm_merge(mid);
  reset role;

  -- Nothing lost, nothing doubled.
  if (select count(*) from public.household_members where household_id = ha) <> 2 then raise exception 'FAIL: members after merge'; end if;
  if (select role from public.household_members where household_id = ha and user_id = b) <> 'member' then raise exception 'FAIL: B is not a plain member'; end if;
  if (select role from public.household_members where household_id = ha and user_id = a) <> 'owner' then raise exception 'FAIL: A lost ownership'; end if;
  if exists (select 1 from public.household_members where household_id = hb) then raise exception 'FAIL: B still in the old household'; end if;
  if (select count(*) from public.accounts where household_id = ha) <> 4 then raise exception 'FAIL: accounts after merge'; end if;
  if exists (select 1 from public.accounts where id = '00000000-0000-4000-c000-0000000000b1') then raise exception 'FAIL: joint account kept twice'; end if;
  if (select count(*) from public.balance_snapshots where account_id = '00000000-0000-4000-c000-0000000000a1') <> 2 then raise exception 'FAIL: joint balances'; end if;
  if (select count(*) from public.transactions where account_id = '00000000-0000-4000-c000-0000000000a1') <> 3 then raise exception 'FAIL: joint transactions'; end if;
  if (select account_id from public.future_plans where id = '00000000-0000-4000-f000-0000000000b1') <> '00000000-0000-4000-c000-0000000000a1' then raise exception 'FAIL: plan lost its account'; end if;
  if (select household_id from public.future_plans where id = '00000000-0000-4000-f000-0000000000b1') <> ha then raise exception 'FAIL: plan did not move'; end if;
  if (select count(*) from public.insurance_policies where household_id = ha) <> 3 then raise exception 'FAIL: policies after merge'; end if;
  if (select household_id from public.recurring_incomes where id = '00000000-0000-4000-e000-0000000000b1') <> ha then raise exception 'FAIL: income did not move'; end if;
  if not exists (select 1 from public.income_months where income_id = '00000000-0000-4000-e000-0000000000b1') then raise exception 'FAIL: income history lost'; end if;
  if (select category from public.merchant_categories where household_id = ha and merchant = 'סופר') <> 'מזון (של א)' then raise exception 'FAIL: A''s category overwritten'; end if;
  if not exists (select 1 from public.merchant_categories where household_id = ha and merchant = 'דלק') then raise exception 'FAIL: B''s category lost'; end if;
  if (select account_id from public.imports where household_id = ha and file_name = 'b.xlsx') <> '00000000-0000-4000-c000-0000000000a1' then raise exception 'FAIL: import not moved'; end if;
  if (select count(*) from public.accounts where household_id = hb) + (select count(*) from public.insurance_policies where household_id = hb) > 0 then raise exception 'FAIL: rows left behind'; end if;
  -- The backup holds B's rows as they were.
  select jsonb_array_length(data->'transactions') into n from public.merge_backups where merge_id = mid;
  if n <> 4 then raise exception 'FAIL: backup transactions %', n; end if;
  if (select status from public.household_merges where id = mid) <> 'merged' then raise exception 'FAIL: audit status'; end if;

  -- After: A and B see the same, C sees none of it, and the old household is invisible.
  perform set_config('request.jwt.claims', pg_temp.claims(b, 600), true);
  set local role authenticated;
  if (select count(*) from public.accounts) <> 4 then raise exception 'FAIL: B does not see the merged accounts'; end if;
  if exists (select 1 from public.households where id = hb) then raise exception 'FAIL: B still sees the old household'; end if;
  if not exists (select 1 from public.household_merges where id = mid) then raise exception 'FAIL: B cannot see the audit row'; end if;
  reset role;
  perform set_config('request.jwt.claims', pg_temp.claims(c, 600), true);
  set local role authenticated;
  select count(*) into n from public.accounts where household_id <> hc;
  if n > 0 then raise exception 'LEAK: C sees % merged account(s)', n; end if;
  if (select count(*) from public.transactions) <> 0 then raise exception 'LEAK: C sees transactions'; end if;
  reset role;

  -- B (now a member, not alone) can't start another merge; A's household is full.
  perform set_config('request.jwt.claims', pg_temp.claims(b), true);
  set local role authenticated;
  begin
    perform public.create_merge_invite();
    raise exception 'FAIL: a member of a full household could invite';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.preview_merge(code_c);
    raise exception 'FAIL: a member of a full household could merge again';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;

  -- ---- Undo (0019) ----
  if to_regprocedure('public.undo_merge(uuid,text)') is not null then
    -- Life goes on in the shared household: A deletes B's home, a transaction is added to B's
    -- pension, and B adds a new account.
    delete from public.accounts where id = '00000000-0000-4000-c000-0000000000b3';
    insert into public.transactions (account_id, external_id, date, amount, description)
      values ('00000000-0000-4000-c000-0000000000b2', 'after-1', current_date, 100, 'הפקדה');
    insert into public.accounts (id, household_id, owner_user_id, kind, name)
      values ('00000000-0000-4000-c000-0000000000b9', ha, b, 'savings', 'חדש של ב');

    -- C can't; a stale sign-in or a missing word can't.
    perform set_config('request.jwt.claims', pg_temp.claims(c), true);
    set local role authenticated;
    begin
      perform public.undo_merge(mid, 'ביטול');
      raise exception 'FAIL: a stranger undid a merge';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    perform set_config('request.jwt.claims', pg_temp.claims(b, 3600), true);
    set local role authenticated;
    begin
      perform public.undo_merge(mid, 'ביטול');
      raise exception 'FAIL: undo with a stale sign-in';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    perform set_config('request.jwt.claims', pg_temp.claims(b), true);
    set local role authenticated;
    begin
      perform public.undo_merge(mid, 'כן');
      raise exception 'FAIL: undo without the word';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
    end;
    -- B undoes.
    perform public.undo_merge(mid, 'ביטול');
    reset role;

    if (select role from public.household_members where household_id = hb and user_id = b) <> 'owner' then raise exception 'FAIL: B is not back as owner'; end if;
    if exists (select 1 from public.household_members where household_id = ha and user_id = b) then raise exception 'FAIL: B still in A''s household'; end if;
    if (select count(*) from public.household_members where household_id = ha) <> 1 then raise exception 'FAIL: A''s members after undo'; end if;
    if (select count(*) from public.accounts where household_id = hb) <> 3 then raise exception 'FAIL: B''s accounts after undo: %', (select count(*) from public.accounts where household_id = hb); end if;
    if (select household_id from public.accounts where id = '00000000-0000-4000-c000-0000000000b3') <> hb then raise exception 'FAIL: deleted account not restored'; end if;
    if (select household_id from public.accounts where id = '00000000-0000-4000-c000-0000000000b1') <> hb then raise exception 'FAIL: B''s copy of the joint account not restored'; end if;
    if (select count(*) from public.transactions t join public.accounts x on x.id = t.account_id where x.household_id = hb) <> 5 then raise exception 'FAIL: B''s transactions after undo'; end if;
    if not exists (select 1 from public.transactions where account_id = '00000000-0000-4000-c000-0000000000b2' and external_id = 'after-1') then raise exception 'FAIL: what was added since was lost'; end if;
    if (select count(*) from public.balance_snapshots where account_id = '00000000-0000-4000-c000-0000000000b1') <> 2 then raise exception 'FAIL: joint copy balances'; end if;
    if (select count(*) from public.accounts where household_id = ha) <> 3 then raise exception 'FAIL: A''s accounts after undo'; end if;
    if (select count(*) from public.transactions where account_id = '00000000-0000-4000-c000-0000000000a1') <> 3 then raise exception 'FAIL: A''s joint account changed'; end if;
    if (select owner_user_id from public.accounts where id = '00000000-0000-4000-c000-0000000000b9') is not null then raise exception 'FAIL: B''s new account still names B'; end if;
    if (select count(*) from public.insurance_policies where household_id = hb) <> 2 or (select count(*) from public.insurance_policies where household_id = ha) <> 1 then raise exception 'FAIL: policies after undo'; end if;
    if (select household_id from public.recurring_incomes where id = '00000000-0000-4000-e000-0000000000b1') <> hb then raise exception 'FAIL: income not back'; end if;
    if (select account_id from public.future_plans where id = '00000000-0000-4000-f000-0000000000b1') <> '00000000-0000-4000-c000-0000000000b1' then raise exception 'FAIL: plan not back on B''s account'; end if;
    if (select account_id from public.imports where household_id = hb and file_name = 'b.xlsx') <> '00000000-0000-4000-c000-0000000000b1' then raise exception 'FAIL: import not back'; end if;
    if exists (select 1 from public.merchant_categories where household_id = ha and merchant = 'דלק') then raise exception 'FAIL: B''s category left in A'; end if;
    if not exists (select 1 from public.merchant_categories where household_id = hb and merchant = 'דלק') then raise exception 'FAIL: B''s category not back'; end if;
    if (select category from public.merchant_categories where household_id = ha and merchant = 'סופר') <> 'מזון (של א)' then raise exception 'FAIL: A''s category touched'; end if;
    if (select status from public.household_merges where id = mid) <> 'undone' then raise exception 'FAIL: audit status after undo'; end if;

    -- B sees only their own again; A doesn't see B's.
    perform set_config('request.jwt.claims', pg_temp.claims(a, 600), true);
    set local role authenticated;
    if exists (select 1 from public.accounts where id in ('00000000-0000-4000-c000-0000000000b1', '00000000-0000-4000-c000-0000000000b2')) then raise exception 'LEAK: A still sees B''s accounts'; end if;
    begin
      perform public.undo_merge(mid, 'ביטול');
      raise exception 'FAIL: undone twice';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
    end;
    begin
      perform public.finish_old_merges();
      raise exception 'FAIL: app users can run the cleanup';
    exception when insufficient_privilege then null;
    end;
    reset role;

    -- After 7 days the daily job removes the backup (B's household stays: it's in use again).
    update public.household_merges set merged_at = now() - interval '8 days' where id = mid;
    if public.finish_old_merges() <> 1 then raise exception 'FAIL: cleanup count'; end if;
    if exists (select 1 from public.merge_backups where merge_id = mid) then raise exception 'FAIL: backup kept after 7 days'; end if;
    if not exists (select 1 from public.households where id = hb) then raise exception 'FAIL: cleanup removed a household in use'; end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Joining by invite code while you already have a household with data: refused (merge instead).
-- With an empty household of your own: allowed, and that empty household goes away on approval.
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000000d1', 'join-owner@test.invalid'),
  ('00000000-0000-4000-a000-0000000000d2', 'join-empty@test.invalid');
do $$
declare
  d1 uuid := '00000000-0000-4000-a000-0000000000d1';
  d2 uuid := '00000000-0000-4000-a000-0000000000d2';
  c uuid := '00000000-0000-4000-a000-0000000000c1';
  hd uuid;
  he uuid;
  invite text;
  rid uuid;
begin
  perform set_config('request.jwt.claims', pg_temp.claims(d1), true);
  set local role authenticated;
  hd := (public.create_household('בית ד', 'ד')).id;
  select x.invite_code into invite from public.create_invite(hd) x;
  reset role;

  -- C has data: refused.
  perform set_config('request.jwt.claims', pg_temp.claims(c), true);
  set local role authenticated;
  begin
    perform public.request_join(invite, 'ג');
    raise exception 'FAIL: joined a second household while having data';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  reset role;

  -- D2 has an empty household: allowed; on approval it's removed, D2 is in one household only.
  perform set_config('request.jwt.claims', pg_temp.claims(d2), true);
  set local role authenticated;
  he := (public.create_household('ריק', 'ד2')).id;
  perform public.request_join(invite, 'ד2');
  reset role;
  select id into rid from public.join_requests where user_id = d2 and status = 'pending';
  perform set_config('request.jwt.claims', pg_temp.claims(d1), true);
  set local role authenticated;
  perform public.decide_join_request(rid, true);
  reset role;
  if (select count(*) from public.household_members where user_id = d2) <> 1 then raise exception 'FAIL: D2 is in % households', (select count(*) from public.household_members where user_id = d2); end if;
  if exists (select 1 from public.households where id = he) then raise exception 'FAIL: the empty household was not removed'; end if;
end $$;

select 'household merge: OK' as result;

rollback;
