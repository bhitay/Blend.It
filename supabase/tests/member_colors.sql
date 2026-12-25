-- Personal member colors (0020): each user sees only the colors they picked, and can pick colors
-- only for members of their own household. Local / test database only; everything is rolled back.
--   psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/member_colors.sql

begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000000c1', 'itay@test.invalid'),
  ('00000000-0000-4000-a000-0000000000c2', 'hali@test.invalid'),
  ('00000000-0000-4000-a000-0000000000c3', 'other@test.invalid');
insert into public.households (id, name, created_by) values
  ('00000000-0000-4000-b000-0000000000c1', 'בית', '00000000-0000-4000-a000-0000000000c1'),
  ('00000000-0000-4000-b000-0000000000c3', 'אחר', '00000000-0000-4000-a000-0000000000c3');
insert into public.household_members (household_id, user_id, display_name, role) values
  ('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c1', 'איתי', 'owner'),
  ('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c2', 'חלי', 'member'),
  ('00000000-0000-4000-b000-0000000000c3', '00000000-0000-4000-a000-0000000000c3', 'אחר', 'owner');

set local role authenticated;

-- Itay picks red for Hali; Hali (not the owner) picks blue for Itay and green for herself.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
select public.set_member_color('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c2', '#ff0000');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c2","role":"authenticated"}', true);
select public.set_member_color('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c1', '#0000FF');
select public.set_member_color('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c2', '#00FF00');

do $$ begin
  -- Hali sees only her own picks: green for herself (not Itay's red), blue for Itay.
  if (select count(*) from public.member_colors) <> 2 then raise exception 'LEAK: Hali sees % rows', (select count(*) from public.member_colors); end if;
  if (select color from public.member_colors where member_user_id = '00000000-0000-4000-a000-0000000000c2') <> '#00FF00' then raise exception 'wrong color for Hali'; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000000c1","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.member_colors) <> 1 then raise exception 'LEAK: Itay sees % rows', (select count(*) from public.member_colors); end if;
  if (select color from public.member_colors) <> '#FF0000' then raise exception 'Itay lost his pick'; end if;
end $$;

-- No direct writes, and no colors for someone outside the household.
do $$ begin
  begin
    insert into public.member_colors (viewer_id, member_user_id, color) values ('00000000-0000-4000-a000-0000000000c2', '00000000-0000-4000-a000-0000000000c1', '#123456');
    raise exception 'LEAK: direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_member_color('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c3', '#123456');
    raise exception 'LEAK: color for a stranger';
  exception when raise_exception then
    if sqlerrm like 'LEAK%' then raise; end if;
  end;
  begin
    perform public.set_member_color('00000000-0000-4000-b000-0000000000c3', '00000000-0000-4000-a000-0000000000c3', '#123456');
    raise exception 'LEAK: color in another household';
  exception when raise_exception then
    if sqlerrm like 'LEAK%' then raise; end if;
  end;
end $$;

-- Back to the default color: the row goes.
select public.set_member_color('00000000-0000-4000-b000-0000000000c1', '00000000-0000-4000-a000-0000000000c2', null);
do $$ begin
  if exists (select 1 from public.member_colors) then raise exception 'reset failed'; end if;
end $$;

reset role;
select 'member colors: ok';
rollback;
