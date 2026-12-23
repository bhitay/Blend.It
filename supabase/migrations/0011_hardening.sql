-- BlendIt — hardening
--
-- 1. A daily cap on AI calls (and sample emails) for the whole app, on top of each user's own
--    limit. Even if someone who isn't family signs up (sign-up should be closed in Supabase
--    once both of you are registered), the most they can do is use up one day's quota:
--    they can't run up the Anthropic bill or send many emails through your Gmail.
-- 2. An upload record (imports) can only point at an account of the same household.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Daily cap for the whole app
-- ---------------------------------------------------------------------------

create or replace function public.use_api_quota(daily_limit int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
  total int;
  -- All users together, per day. A family's busiest day (a month of uploads) is far below this.
  app_limit constant int := 300;
begin
  if auth.uid() is null then
    return 'not_member';
  end if;
  if not exists (
    select 1 from public.household_members m
    where m.user_id = auth.uid() and public.is_household_member(m.household_id)
  ) then
    return 'not_member';
  end if;
  select coalesce(sum(calls), 0) into total from public.api_usage where day = current_date;
  if total >= app_limit then
    return 'limit';
  end if;
  insert into public.api_usage (user_id, day, calls) values (auth.uid(), current_date, 1)
  on conflict (user_id, day) do update set calls = public.api_usage.calls + 1
  returning calls into n;
  return case when n > least(daily_limit, app_limit) then 'limit' else 'ok' end;
end;
$$;

revoke all on function public.use_api_quota(int) from public, anon;
grant execute on function public.use_api_quota(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Upload records point only at the household's own accounts
-- ---------------------------------------------------------------------------

drop policy if exists "members manage imports" on public.imports;
create policy "members manage imports" on public.imports
  for all
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (
      account_id is null
      or exists (select 1 from public.accounts a where a.id = account_id and a.household_id = imports.household_id)
    )
  );
