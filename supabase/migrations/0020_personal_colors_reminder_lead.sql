-- BlendIt — personal member colors, and how early to remind about each report
--
-- 1. member_colors: the color each user picked for each family member, seen only by that user.
--    Until now a color was stored on household_members and everyone in the household saw it.
--    Each member starts with the household's current colors, then changes them for themselves.
--    Keyed by user, not household: a household merge doesn't touch it.
-- 2. set_member_color(hid, member, color) now saves the caller's own choice. Anyone may pick a
--    color for any member of their household (it only changes their own view).
-- 3. households.report_lead_days: how many days before a report is out to start reminding,
--    per kind, e.g. {"pension": 7, "policies": 60}. 0 = on the day, -1 = no reminder.
--    Any member may change it (same rule as report_frequencies).
--
-- Safe to run more than once.

create table if not exists public.member_colors (
  viewer_id      uuid not null references auth.users (id) on delete cascade,
  member_user_id uuid not null references auth.users (id) on delete cascade,
  color          text not null check (color ~ '^#[0-9A-F]{6}$'),
  updated_at     timestamptz not null default now(),
  primary key (viewer_id, member_user_id)
);
alter table public.member_colors enable row level security;
revoke all on public.member_colors from anon, authenticated;
grant select on public.member_colors to authenticated;
drop policy if exists "own colors" on public.member_colors;
create policy "own colors" on public.member_colors for select to authenticated using (viewer_id = auth.uid());
-- Writes only through set_member_color (checks the member is in the caller's household).

-- Starting point: every member sees the household's current colors.
insert into public.member_colors (viewer_id, member_user_id, color)
select v.user_id, m.user_id, upper(m.color)
from public.household_members m
join public.household_members v on v.household_id = m.household_id
where m.color is not null
on conflict do nothing;

create or replace function public.set_member_color(hid uuid, member_user_id uuid, new_color text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if new_color is not null and new_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'invalid color';
  end if;
  if not public.is_household_member(hid) then
    raise exception 'not a member';
  end if;
  if not exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = set_member_color.member_user_id) then
    raise exception 'not a member';
  end if;
  if new_color is null then
    delete from public.member_colors mc where mc.viewer_id = auth.uid() and mc.member_user_id = set_member_color.member_user_id;
  else
    insert into public.member_colors as mc (viewer_id, member_user_id, color)
    values (auth.uid(), set_member_color.member_user_id, upper(new_color))
    on conflict on constraint member_colors_pkey do update set color = excluded.color, updated_at = now();
  end if;
end;
$$;
revoke all on function public.set_member_color(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_color(uuid, uuid, text) to authenticated;

alter table public.households
  add column if not exists report_lead_days jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.households add constraint report_lead_days_is_object check (jsonb_typeof(report_lead_days) = 'object');
exception when duplicate_object then null; end $$;
grant update (report_lead_days) on public.households to authenticated;
