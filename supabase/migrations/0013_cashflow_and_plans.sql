-- BlendIt — cash flow (recurring incomes) and future plans
--
-- 1. recurring_incomes: money that comes in every month (salary, ביטוח לאומי, rent, other).
--    Entered once with the expected amount and the day it arrives; the app counts it in every
--    month from start_month on, by itself. Nothing is stored per month unless it differs.
-- 2. income_months: a month where an income was different from usual (or was entered from the
--    payslip: net, and optionally gross). Only these two numbers are kept from a payslip.
-- 3. future_plans: the family's goals (an apartment, a car, studies …): a target amount and
--    date, what's saved so far (a number, or an account whose balance counts), and the monthly
--    amount they put aside.
--
-- None of these count in the net worth. Every household member sees and edits them, the same
-- rule as accounts. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Recurring incomes
-- ---------------------------------------------------------------------------

create table if not exists public.recurring_incomes (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  owner_user_id  uuid references auth.users (id) on delete set null,  -- whose income; null = joint
  type           text not null default 'salary' check (type in ('salary', 'bituach_leumi', 'rent', 'pension', 'other')),
  label          text not null check (length(trim(label)) between 1 and 60),
  amount         numeric(12, 2) not null check (amount >= 0),           -- expected, per month (net)
  day_of_month   int not null default 1 check (day_of_month between 1 and 31),
  start_month    date not null default date_trunc('month', current_date)::date,
  end_month      date,                                                    -- last month it counts; null = ongoing
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists recurring_incomes_household on public.recurring_incomes (household_id);
alter table public.recurring_incomes enable row level security;

drop policy if exists "members manage recurring incomes" on public.recurring_incomes;
create policy "members manage recurring incomes" on public.recurring_incomes
  for all
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (
      owner_user_id is null
      or exists (select 1 from public.household_members m where m.household_id = recurring_incomes.household_id and m.user_id = owner_user_id)
    )
  );

revoke all on public.recurring_incomes from anon;
grant select, insert, update, delete on public.recurring_incomes to authenticated;

-- ---------------------------------------------------------------------------
-- 2. A month that differed (or came from a payslip)
-- ---------------------------------------------------------------------------

create table if not exists public.income_months (
  income_id   uuid not null references public.recurring_incomes (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  amount      numeric(12, 2) not null check (amount >= 0),  -- what actually came in (net)
  gross       numeric(12, 2) check (gross is null or gross >= 0),
  source      text not null default 'manual' check (source in ('manual', 'payslip')),
  updated_at  timestamptz not null default now(),
  primary key (income_id, month)
);

alter table public.income_months enable row level security;

drop policy if exists "members manage income months" on public.income_months;
create policy "members manage income months" on public.income_months
  for all
  using (exists (select 1 from public.recurring_incomes r where r.id = income_id and public.is_household_member(r.household_id)))
  with check (exists (select 1 from public.recurring_incomes r where r.id = income_id and public.is_household_member(r.household_id)));

revoke all on public.income_months from anon;
grant select, insert, update, delete on public.income_months to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Future plans
-- ---------------------------------------------------------------------------

create table if not exists public.future_plans (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  title                 text not null check (length(trim(title)) between 1 and 60),
  icon                  text check (icon is null or length(icon) <= 40),
  target_amount         numeric(14, 2) not null check (target_amount > 0),
  target_date           date,
  saved_amount          numeric(14, 2) not null default 0 check (saved_amount >= 0),
  account_id            uuid references public.accounts (id) on delete set null,  -- its balance counts as saved
  monthly_contribution  numeric(12, 2) check (monthly_contribution is null or monthly_contribution >= 0),
  notes                 text check (notes is null or length(notes) <= 500),
  created_by            uuid references auth.users (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists future_plans_household on public.future_plans (household_id);
alter table public.future_plans enable row level security;

drop policy if exists "members manage future plans" on public.future_plans;
create policy "members manage future plans" on public.future_plans
  for all
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    -- a linked account belongs to the same household
    and (
      account_id is null
      or exists (select 1 from public.accounts a where a.id = account_id and a.household_id = future_plans.household_id)
    )
  );

revoke all on public.future_plans from anon;
grant select, insert, update, delete on public.future_plans to authenticated;
