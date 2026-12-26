-- The admin screen's "פעילות אחרונה" (api/admin.ts).
-- auth.users.last_sign_in_at changes only on a fresh sign-in, not when the app refreshes a saved
-- session, so someone who uses the app every day can look a month away. A session's refresh
-- times are in the auth schema, which the API doesn't serve; this function reads only the
-- latest time per user. Only the server's service role can call it: not visitors, not users.

create or replace function public.admin_last_activity()
returns table (user_id uuid, last_active_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id,
         max(greatest(s.updated_at, s.refreshed_at::timestamptz, r.updated_at)) as last_active_at
  from auth.sessions s
  left join auth.refresh_tokens r on r.session_id = s.id
  group by s.user_id
$$;

revoke all on function public.admin_last_activity() from public, anon, authenticated;
grant execute on function public.admin_last_activity() to service_role;
