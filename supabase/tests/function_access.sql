-- Who can call which database function (0021). Local / test database only; everything is rolled back.
--   psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/function_access.sql

begin;

do $$
declare
  bad text;
begin
  -- 1. No function in public has a search path that the caller can change.
  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if bad is not null then raise exception 'functions without a fixed search_path: %', bad; end if;

  -- 2. Visitors who aren't signed in can't call any SECURITY DEFINER function.
  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute');
  if bad is not null then raise exception 'callable by visitors: %', bad; end if;

  -- 3. Signed-in users can call exactly these: each is called by the app or used inside the access
  --    rules (is_household_member / is_household_owner / mfa_satisfied: a rule runs as the user, so
  --    the user needs the grant). Each checks auth.uid() and membership or ownership inside.
  --    Internal helpers and the daily job's functions are not on the list.
  select string_agg(x, ', ') into bad from (
    (select p.proname::text x
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
     except
     select unnest(array[
       'cancel_join_request', 'cancel_merge', 'confirm_merge', 'create_household', 'create_invite',
       'create_merge_invite', 'decide_join_request', 'is_household_member', 'is_household_owner',
       'list_join_requests', 'mfa_satisfied', 'my_open_merge', 'preview_merge', 'remove_member',
       'request_join', 'request_merge', 'revoke_invite', 'set_member_color', 'undo_merge', 'use_api_quota']))
  ) d;
  if bad is not null then raise exception 'unexpected functions open to signed-in users: %', bad; end if;
end $$;

-- 4. The trigger still works with its new search path.
insert into auth.users (id, email) values ('00000000-0000-4000-a000-0000000000f1', 'f@test.invalid');
insert into public.households (id, name, created_by) values ('00000000-0000-4000-b000-0000000000f1', 'בית', '00000000-0000-4000-a000-0000000000f1');
insert into public.accounts (id, household_id, kind, name, updated_at)
  values ('00000000-0000-4000-c000-0000000000f1', '00000000-0000-4000-b000-0000000000f1', 'bank', 'עו"ש', now() - interval '1 day');
update public.accounts set name = 'עו"ש 2' where id = '00000000-0000-4000-c000-0000000000f1';
do $$ begin
  if (select updated_at from public.accounts where id = '00000000-0000-4000-c000-0000000000f1') < now() - interval '1 minute' then
    raise exception 'touch_updated_at no longer updates updated_at';
  end if;
end $$;

select 'function access: ok';
rollback;
