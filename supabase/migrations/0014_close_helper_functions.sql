-- 0014: close the helper functions to visitors who aren't signed in.
--
-- is_household_member, is_household_owner and mfa_satisfied are SECURITY DEFINER helpers that
-- the row-level policies call. Every other function already had its access limited to signed-in
-- users; these three were still callable by anyone through the API (/rest/v1/rpc/...). They
-- return only true/false about the caller, and false for a visitor, so nothing leaked. But a
-- SECURITY DEFINER function should never be open to everyone.
--
-- Signed-in users keep access: the policies run as them and need it.
-- Safe to run more than once.

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.is_household_owner(uuid) from public, anon;
revoke all on function public.mfa_satisfied() from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_owner(uuid) to authenticated;
grant execute on function public.mfa_satisfied() to authenticated;

-- The updated_at trigger function: only called by its triggers (which don't need this grant).
revoke all on function public.touch_updated_at() from public, anon;

-- From now on: a new function isn't open to visitors unless a migration grants it.
-- Signed-in users and the server keep getting new functions, as before.
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
