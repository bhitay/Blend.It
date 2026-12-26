-- 0021: a fixed search path for the updated_at trigger function.
--
-- Supabase's security advisor flagged public.touch_updated_at (function_search_path_mutable):
-- a function without a fixed search_path resolves names using the caller's path, so in theory
-- someone who could create objects earlier in that path could change what it calls. It only sets
-- new.updated_at := now(), and now() is a built-in (pg_catalog is always searched first), so an
-- empty path is enough and changes nothing in how it works.
--
-- Every SECURITY DEFINER function already has `set search_path = public`.
-- Safe to run more than once.

alter function public.touch_updated_at() set search_path = '';
