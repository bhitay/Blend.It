-- BlendIt — email reminders for new reports, and reminder frequency per account kind
--
-- 1. households.report_frequencies: how often each kind of account gets a new report, for the
--    whole household, e.g. {"pension": "quarterly", "mortgage": "yearly", "bank": "monthly"}.
--    A frequency set on a single account (accounts.details.report_frequency) still wins.
--    Any member may change it (same rule as renaming the household).
-- 2. household_members.email_reminders: this member wants an email when a report is due.
--    Each member sets it for themselves only (policy "member edits own row").
-- 3. reminder_log: which reminders were emailed, so the same report isn't emailed every day
--    (an email when it's due, then a weekly reminder). Only the server's daily job reads or
--    writes it: no access at all for app users.
--
-- Safe to run more than once.

alter table public.households
  add column if not exists report_frequencies jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.households add constraint report_frequencies_is_object check (jsonb_typeof(report_frequencies) = 'object');
exception when duplicate_object then null; end $$;
grant update (report_frequencies) on public.households to authenticated;

alter table public.household_members
  add column if not exists email_reminders boolean not null default false;
grant update (display_name, color, email_reminders) on public.household_members to authenticated;

create table if not exists public.reminder_log (
  user_id       uuid not null references auth.users (id) on delete cascade,
  account_id    uuid not null references public.accounts (id) on delete cascade,
  label         text not null,               -- e.g. "דוח רבעון 3/2026"
  first_sent_at timestamptz not null default now(),
  last_sent_at  timestamptz not null default now(),
  primary key (user_id, account_id, label)
);
alter table public.reminder_log enable row level security;
-- No policies: only the server (service role) uses this table.
revoke all on public.reminder_log from anon, authenticated;
