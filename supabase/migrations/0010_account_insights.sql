-- BlendIt — saved AI insights per account
--
-- The "AI insights" on an account's page are kept, so leaving the app doesn't throw them away
-- (and the AI isn't asked again for nothing). One row per account: the latest insights.
-- Every household member sees them (same rule as the accounts themselves, two-step included).
--
-- Safe to run more than once.

create table if not exists public.account_insights (
  account_id   uuid primary key references public.accounts (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  advice       jsonb not null,               -- title, summary, figures, findings (as shown)
  digest       jsonb,                        -- the spending breakdown for a bank account / card
  data_as_of   date,                         -- the date of the data the insights were built from
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

alter table public.account_insights enable row level security;

drop policy if exists "members manage account insights" on public.account_insights;
create policy "members manage account insights" on public.account_insights
  for all
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.accounts a where a.id = account_id and a.household_id = account_insights.household_id)
  );

revoke all on public.account_insights from anon;
grant select, insert, update, delete on public.account_insights to authenticated;
