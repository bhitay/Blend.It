-- BlendIt — a color per household member, and a fix to what members may edit
--
-- 1. household_members.color: each member's color in the app (their accounts are
--    marked with it; joint accounts with a blend of everyone's colors).
-- 2. Security fix: the earlier policy let a member update their own membership row
--    without limiting the columns, so a member could set role = 'owner'. Members may
--    now change only their display name and color.

alter table public.household_members
  add column if not exists color text check (color ~ '^#[0-9A-Fa-f]{6}$');

revoke update on public.household_members from authenticated, anon;
grant update (display_name, color) on public.household_members to authenticated;

-- Self, or the owner for anyone in the household. Pass null to go back to the default.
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
  if member_user_id <> auth.uid() and not public.is_household_owner(hid) then
    raise exception 'only the household owner can change another member''s color';
  end if;
  update public.household_members set color = upper(new_color)
  where household_id = hid and user_id = member_user_id;
  if not found then
    raise exception 'not a member';
  end if;
end;
$$;

revoke all on function public.set_member_color(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_color(uuid, uuid, text) to authenticated;
