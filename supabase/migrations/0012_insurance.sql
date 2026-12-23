-- BlendIt — insurance policies, and renewal reminders by email
--
-- 1. insurance_policies: the family's policies (life, health, long-term care, home, car …).
--    Not accounts: they have no balance and don't count in the net worth. Every household
--    member sees and edits them (same rule as accounts, two-step included).
--    What's kept: type, company, product name, whose policy it is, premium, coverage and the
--    renewal date. Never ID numbers or policy numbers (an import from "הר הביטוח" drops them).
-- 2. renewal_log: which renewal reminders were emailed (a month before, and a week before).
--    Only the server's daily job reads or writes it: no access at all for app users.
--
-- Safe to run more than once.

create table if not exists public.insurance_policies (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  owner_user_id     uuid references auth.users (id) on delete set null,  -- the insured member; null = someone else
  insured_label     text check (insured_label is null or length(insured_label) <= 60),  -- e.g. "נועה" when not a member
  type              text not null check (type in ('life', 'mortgage_life', 'health', 'critical_illness', 'ltc', 'disability', 'accident', 'home', 'car', 'travel', 'other')),
  insurer           text not null check (length(insurer) between 1 and 80),
  product           text check (product is null or length(product) <= 120),
  premium           numeric(12, 2) check (premium is null or premium >= 0),
  premium_period    text not null default 'monthly' check (premium_period in ('monthly', 'yearly')),
  previous_premium  numeric(12, 2) check (previous_premium is null or previous_premium >= 0),
  premium_changed_at date,
  coverage          numeric(14, 2) check (coverage is null or coverage >= 0),
  start_date        date,
  renewal_date      date,
  notes             text check (notes is null or length(notes) <= 500),
  source            text not null default 'manual' check (source in ('manual', 'har_habituach')),
  created_by        uuid references auth.users (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists insurance_policies_household on public.insurance_policies (household_id);

alter table public.insurance_policies enable row level security;

drop policy if exists "members manage insurance policies" on public.insurance_policies;
create policy "members manage insurance policies" on public.insurance_policies
  for all
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    -- the insured member, if set, belongs to the same household
    and (
      owner_user_id is null
      or exists (select 1 from public.household_members m where m.household_id = insurance_policies.household_id and m.user_id = owner_user_id)
    )
  );

revoke all on public.insurance_policies from anon;
grant select, insert, update, delete on public.insurance_policies to authenticated;

create table if not exists public.renewal_log (
  user_id      uuid not null references auth.users (id) on delete cascade,
  policy_id    uuid not null references public.insurance_policies (id) on delete cascade,
  renewal_date date not null,
  stage        text not null check (stage in ('month', 'week')),
  sent_at      timestamptz not null default now(),
  primary key (user_id, policy_id, renewal_date, stage)
);
alter table public.renewal_log enable row level security;
-- No policies: only the server (service role) uses this table.
revoke all on public.renewal_log from anon, authenticated;
