-- BlendIt — merging households, stage 2 (screens and emails)
--
-- * household_merges.notices: which emails went out ({"requested": time, "merged": time}), so
--   api/merge.ts sends each one once, however often the app calls it.
-- * my_open_merge(): the caller's open merge (an invite they made, or a request waiting on
--   either side), with the other person's email and name, for the household screen.
--   The other party's email is shown only to the two people in the merge.

alter table public.household_merges add column if not exists notices jsonb not null default '{}'::jsonb;

create or replace function public.my_open_merge()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.household_merges;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into r from public.household_merges
  where (inviter_id = auth.uid() or invitee_id = auth.uid())
    and (status = 'requested' and requested_at > now() - interval '1 day'
         or status = 'invited' and code_expires_at > now())
  order by created_at desc
  limit 1;
  if r.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'role', case when r.inviter_id = auth.uid() then 'inviter' else 'invitee' end,
    'code_expires_at', r.code_expires_at,
    'requested_at', r.requested_at,
    'summary', r.summary,
    'household_name', (select name from public.households where id = r.target_household_id),
    'other_email', (select email from auth.users
                    where id = case when r.inviter_id = auth.uid() then r.invitee_id else r.inviter_id end),
    'other_name', case when r.inviter_id = auth.uid()
                    then (select display_name from public.household_members where household_id = r.source_household_id and user_id = r.invitee_id)
                    else (select display_name from public.household_members where household_id = r.target_household_id and user_id = r.inviter_id) end
  );
end;
$$;

revoke all on function public.my_open_merge() from public, anon;
grant execute on function public.my_open_merge() to authenticated;

-- Server only (api/merge.ts): marks an email as sent; true only the first time, so it goes out once.
create or replace function public.claim_merge_notice(mid uuid, event text)
returns boolean
language sql
security definer
set search_path = public
as $$
  with c as (
    update public.household_merges
    set notices = notices || jsonb_build_object(event, now())
    where id = mid and not (notices ? event)
    returning 1
  )
  select exists (select 1 from c);
$$;

-- Undo a claim when the email failed, so the next call tries again.
create or replace function public.release_merge_notice(mid uuid, event text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.household_merges set notices = notices - event where id = mid;
$$;

revoke all on function public.claim_merge_notice(uuid, text) from public, anon, authenticated;
revoke all on function public.release_merge_notice(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_merge_notice(uuid, text) to service_role;
grant execute on function public.release_merge_notice(uuid, text) to service_role;
