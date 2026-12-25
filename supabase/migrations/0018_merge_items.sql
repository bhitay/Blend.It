-- BlendIt — merging households: the list of what moves, item by item
--
-- merge_summary() now also returns "items": each account, policy, income and plan of the
-- household that merges in, by type and name, so both sides see exactly what moves before
-- confirming. Still no amounts, balances or account numbers.

create or replace function public.merge_summary(src uuid, dst uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'accounts',      (select count(*) from public.accounts where household_id = src),
    'snapshots',     (select count(*) from public.balance_snapshots b join public.accounts a on a.id = b.account_id where a.household_id = src),
    'transactions',  (select count(*) from public.transactions t join public.accounts a on a.id = t.account_id where a.household_id = src),
    'policies',      (select count(*) from public.insurance_policies where household_id = src),
    'incomes',       (select count(*) from public.recurring_incomes where household_id = src),
    'plans',         (select count(*) from public.future_plans where household_id = src),
    'imports',       (select count(*) from public.imports where household_id = src),
    'joint_accounts', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.id, 'target', t.id))
      from public.accounts s
      join public.accounts t on t.household_id = dst and t.institution = s.institution and t.external_id = s.external_id
      where s.household_id = src and s.institution is not null and s.external_id is not null
    ), '[]'::jsonb),
    'review_policies', coalesce((
      select jsonb_agg(s.id)
      from public.insurance_policies s
      where s.household_id = src and exists (
        select 1 from public.insurance_policies t
        where t.household_id = dst and t.type = s.type and lower(t.insurer) = lower(s.insurer)
          and coalesce(lower(t.product), '') = coalesce(lower(s.product), '')
      )
    ), '[]'::jsonb),
    'review_accounts', coalesce((
      select jsonb_agg(s.id)
      from public.accounts s
      where s.household_id = src and s.kind in ('real_estate', 'mortgage')
        and exists (select 1 from public.accounts t where t.household_id = dst and t.kind = s.kind)
        and not exists (
          select 1 from public.accounts t
          where t.household_id = dst and t.institution = s.institution and t.external_id = s.external_id
        )
    ), '[]'::jsonb),
    -- Item by item: type and name only.
    'items', jsonb_build_object(
      'accounts', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'name', left(a.name, 80)) order by a.kind, a.name)
        from public.accounts a where a.household_id = src and not a.archived
      ), '[]'::jsonb),
      'policies', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'type', p.type, 'insurer', left(p.insurer, 80), 'product', left(p.product, 80)) order by p.type, p.insurer)
        from public.insurance_policies p where p.household_id = src
      ), '[]'::jsonb),
      'incomes', coalesce((
        select jsonb_agg(jsonb_build_object('id', r.id, 'type', r.type, 'label', left(r.label, 60)) order by r.label)
        from public.recurring_incomes r where r.household_id = src
      ), '[]'::jsonb),
      'plans', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'title', left(f.title, 60)) order by f.title)
        from public.future_plans f where f.household_id = src
      ), '[]'::jsonb)
    )
  );
$$;

revoke all on function public.merge_summary(uuid, uuid) from public, anon, authenticated;
