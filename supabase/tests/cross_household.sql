-- Cross-household isolation: a signed-in member of one family can't read or change another family's
-- data, through any table or view the app (and the in-app assistant, api/chat.ts) reads.
--
-- Run on a LOCAL / test database only (it inserts two test families and rolls everything back):
--   psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/cross_household.sql
-- Any leak raises an exception ("LEAK: ...") and the run fails. Nothing is kept either way.

begin;

-- Two families, one member each, with fake data and a marker that's easy to spot.
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-00000000000a', 'family-a@test.invalid'),
  ('00000000-0000-4000-a000-00000000000b', 'debug@test.invalid');

insert into public.households (id, name, created_by) values
  ('00000000-0000-4000-b000-00000000000a', 'משפחה א', '00000000-0000-4000-a000-00000000000a'),
  ('00000000-0000-4000-b000-00000000000b', 'דיבאג', '00000000-0000-4000-a000-00000000000b');
insert into public.household_members (household_id, user_id, display_name, role) values
  ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-a000-00000000000a', 'א', 'owner'),
  ('00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-a000-00000000000b', 'דיבאג', 'owner');

insert into public.accounts (id, household_id, owner_user_id, kind, institution, name) values
  ('00000000-0000-4000-c000-00000000000a', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-a000-00000000000a', 'study_fund', 'חברה א', 'קרן א'),
  ('00000000-0000-4000-c000-00000000000b', '00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-a000-00000000000b', 'study_fund', 'חברת בדיקה דיבאג', 'DEBUG-MARKER');
insert into public.balance_snapshots (account_id, balance) values
  ('00000000-0000-4000-c000-00000000000a', 1111),
  ('00000000-0000-4000-c000-00000000000b', 9999);
insert into public.transactions (account_id, date, amount, description) values
  ('00000000-0000-4000-c000-00000000000a', current_date, -10, 'א'),
  ('00000000-0000-4000-c000-00000000000b', current_date, -99, 'DEBUG-MARKER');
insert into public.insurance_policies (household_id, type, insurer) values
  ('00000000-0000-4000-b000-00000000000a', 'health', 'מבטח א'),
  ('00000000-0000-4000-b000-00000000000b', 'health', 'DEBUG-MARKER');
insert into public.future_plans (household_id, title, target_amount) values
  ('00000000-0000-4000-b000-00000000000a', 'תכנית א', 1000),
  ('00000000-0000-4000-b000-00000000000b', 'DEBUG-MARKER', 9999);
insert into public.recurring_incomes (household_id, label, amount) values
  ('00000000-0000-4000-b000-00000000000a', 'משכורת א', 1000),
  ('00000000-0000-4000-b000-00000000000b', 'DEBUG-MARKER', 9999);

-- The check, run once as each family's member: everything visible belongs to their own family,
-- and writes into the other family are refused.
create function pg_temp.check_isolation(me uuid, mine uuid, other uuid, other_account uuid) returns void language plpgsql as $$
declare
  n int;
  t text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;

  -- Reads: unfiltered (what a bug that forgot the household filter would see), and asked for directly.
  foreach t in array array['households:id', 'household_members:household_id', 'accounts:household_id', 'account_balances:household_id',
                           'insurance_policies:household_id', 'future_plans:household_id', 'recurring_incomes:household_id'] loop
    execute format('select count(*) from public.%I where %I <> $1', split_part(t, ':', 1), split_part(t, ':', 2)) into n using mine;
    if n > 0 then raise exception 'LEAK: % shows % row(s) of another family', split_part(t, ':', 1), n; end if;
    execute format('select count(*) from public.%I where %I = $1', split_part(t, ':', 1), split_part(t, ':', 2)) into n using other;
    if n > 0 then raise exception 'LEAK: % returns the other family when asked by id', split_part(t, ':', 1); end if;
  end loop;
  select count(*) into n from public.balance_snapshots where account_id = other_account;
  if n > 0 then raise exception 'LEAK: balance_snapshots of another family'; end if;
  select count(*) into n from public.transactions where account_id = other_account;
  if n > 0 then raise exception 'LEAK: transactions of another family'; end if;
  select count(*) into n from public.account_balances where name = 'DEBUG-MARKER' or institution = 'חברת בדיקה דיבאג';
  if n > 0 and mine <> '00000000-0000-4000-b000-00000000000b' then raise exception 'LEAK: the debug account is visible'; end if;

  -- Writes into the other family: refused by the policies (an error or zero rows changed).
  begin
    insert into public.accounts (household_id, kind, name) values (other, 'bank', 'x');
    raise exception 'LEAK: inserted an account into another family';
  exception when insufficient_privilege or check_violation then null;
  end;
  begin
    insert into public.household_members (household_id, user_id, display_name) values (other, me, 'x');
    raise exception 'LEAK: joined another family directly';
  exception when insufficient_privilege or check_violation then null;
  end;
  update public.accounts set name = 'hacked' where household_id = other;
  get diagnostics n = row_count;
  if n > 0 then raise exception 'LEAK: updated another family''s account'; end if;
  delete from public.insurance_policies where household_id = other;
  get diagnostics n = row_count;
  if n > 0 then raise exception 'LEAK: deleted another family''s policy'; end if;

  -- The helper functions answer only about the caller.
  if public.is_household_member(other) then raise exception 'LEAK: is_household_member says yes for another family'; end if;

  -- And the family's own data is there (the test isn't passing just because nothing is visible).
  select count(*) into n from public.account_balances where household_id = mine;
  if n <> 1 then raise exception 'own account not visible (% rows)', n; end if;
  select count(*) into n from public.insurance_policies where household_id = mine;
  if n <> 1 then raise exception 'own policy not visible (% rows)', n; end if;

  reset role;
end $$;

select pg_temp.check_isolation('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-c000-00000000000b');
select pg_temp.check_isolation('00000000-0000-4000-a000-00000000000b', '00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-c000-00000000000a');

-- A visitor who isn't signed in sees nothing at all.
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    select count(*) into n from public.account_balances;
    if n > 0 then raise exception 'LEAK: a visitor sees % account(s)', n; end if;
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- A user who just signed up (no household yet): sees nothing, can't put themselves into a family,
-- and once they create their own household, they see only that one.
insert into auth.users (id, email) values ('00000000-0000-4000-a000-0000000000cc', 'new-signup@test.invalid');
do $$
declare
  n int;
  h uuid;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000cc","role":"authenticated","aal":"aal1"}', true);
  set local role authenticated;
  foreach h in array array['00000000-0000-4000-b000-00000000000a'::uuid, '00000000-0000-4000-b000-00000000000b'::uuid] loop
    begin
      insert into public.household_members (household_id, user_id, display_name) values (h, auth.uid(), 'x');
      raise exception 'LEAK: a new user joined a family without an invite';
    exception when insufficient_privilege or check_violation then null;
    end;
  end loop;
  select count(*) into n from public.households;
  if n > 0 then raise exception 'LEAK: a new user sees % household(s)', n; end if;
  select count(*) into n from public.account_balances;
  if n > 0 then raise exception 'LEAK: a new user sees % account(s)', n; end if;
  select count(*) into n from public.insurance_policies;
  if n > 0 then raise exception 'LEAK: a new user sees % policy(ies)', n; end if;
  select count(*) into n from public.household_members;
  if n > 0 then raise exception 'LEAK: a new user sees % member(s)', n; end if;

  perform public.create_household('הבית החדש', 'חדש');
  select count(*) into n from public.households;
  if n <> 1 then raise exception 'after creating a household the new user sees % households', n; end if;
  select count(*) into n from public.account_balances;
  if n > 0 then raise exception 'LEAK: the new household sees % account(s) of others', n; end if;
  select count(*) into n from public.household_members;
  if n <> 1 then raise exception 'LEAK: the new household sees % member(s)', n; end if;
  reset role;
end $$;

-- The sign-up log (migration 0015) is for the server only.
do $$
begin
  if to_regclass('public.signup_notices') is null then return; end if;
  if has_table_privilege('authenticated', 'public.signup_notices', 'select') or has_table_privilege('anon', 'public.signup_notices', 'select') then
    raise exception 'LEAK: app users can read signup_notices';
  end if;
end $$;

select 'cross-household isolation: OK' as result;
rollback;
