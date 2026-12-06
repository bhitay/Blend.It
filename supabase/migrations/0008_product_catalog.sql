-- BlendIt — a heading for every financial product
--
-- 1. More account kinds, so every common Israeli product has its own heading:
--    ביטוח מנהלים, גמל להשקעה, חיסכון לכל ילד, מניות/אופציות מהעבודה (RSU), קריפטו.
-- 2. households.hidden_kinds: headings the family marked "לא רלוונטי לנו".
--    Any member may change it (same rule as renaming the household).
--
-- Safe to run more than once.

alter type public.account_kind add value if not exists 'managers_insurance';   -- ביטוח מנהלים
alter type public.account_kind add value if not exists 'investment_provident'; -- גמל להשקעה
alter type public.account_kind add value if not exists 'child_savings';        -- חיסכון לכל ילד
alter type public.account_kind add value if not exists 'rsu';                  -- מניות / אופציות מהעבודה
alter type public.account_kind add value if not exists 'crypto';               -- קריפטו

alter table public.households
  add column if not exists hidden_kinds public.account_kind[] not null default '{}';

-- Members may update only the name and the hidden headings (policy "members rename household").
grant update (hidden_kinds) on public.households to authenticated;
