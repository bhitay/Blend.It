-- 0015: open sign-up — remember which new users the admin was already told about.
--
-- Every new user triggers one email to the admin (ADMIN_NOTIFY_EMAIL on Vercel): right after they
-- confirm their email code (api/signup.ts), and the daily job (api/reminders.ts) catches anyone
-- that was missed. This table makes sure it's one email per user, not more.
--
-- Only the server (service role) reads or writes it: no policies, and no access for the app's users.
-- Safe to run more than once.

create table if not exists public.signup_notices (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  notified_at timestamptz not null default now()
);

alter table public.signup_notices enable row level security;
revoke all on table public.signup_notices from public, anon, authenticated;
grant select, insert, delete on table public.signup_notices to service_role;

-- The users who were already here before sign-up opened: no email about them.
insert into public.signup_notices (user_id)
select id from auth.users
on conflict (user_id) do nothing;
