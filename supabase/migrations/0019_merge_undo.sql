-- BlendIt — merging households, stage 3: undo within 7 days, then clean up
--
-- undo_merge(merge_id, 'ביטול'): either side, within 7 days, after a fresh sign-in.
--   B gets their own household back with everything that moved, from the backup taken at merge
--   time: accounts with all their balances and transactions (and whatever was added to them
--   since), insurance, incomes, plans, imports and categories. Anything deleted in the shared
--   household since the merge comes back from the backup too. A joint account stays in A's
--   household as it is, and B gets their own copy back. Before committing, a check makes sure
--   every account, transaction and balance in the backup is in B's household again; otherwise
--   nothing changes.
-- finish_old_merges(): the daily job (server only). After 7 days the backup is deleted and B's
--   old, empty household is removed. Undone merges lose their backup after the same 7 days.

create or replace function public.undo_merge(merge_id uuid, confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.household_merges;
  bk public.merge_backups;
  src uuid;
  dst uuid;
  b jsonb;
  mv jsonb;
  joint jsonb;
  missing bigint;
  restored jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if coalesce(trim(confirmation), '') <> 'ביטול' then
    raise exception 'type the word to confirm';
  end if;
  select * into r from public.household_merges where id = merge_id for update;
  if r.id is null or not (auth.uid() = r.invitee_id or (auth.uid() = r.inviter_id and public.is_household_owner(r.target_household_id))) then
    raise exception 'only the two sides of this merge can undo it';
  end if;
  if r.status <> 'merged' then
    raise exception 'this merge cannot be undone';
  end if;
  if r.merged_at < now() - interval '7 days' then
    raise exception 'the undo window has passed';
  end if;
  if not public.recent_sign_in(interval '10 minutes') then
    raise exception 'sign in again to confirm';
  end if;
  src := r.source_household_id;
  dst := r.target_household_id;
  select * into bk from public.merge_backups where merge_backups.merge_id = r.id;
  if src is null or bk.merge_id is null or not exists (select 1 from public.households where id = src) then
    raise exception 'the backup for this merge is gone';
  end if;
  perform 1 from public.households where id in (src, dst) order by id for update;
  if not exists (select 1 from public.household_members where household_id = dst and user_id = r.invitee_id)
     or exists (select 1 from public.household_members where household_id = src) then
    raise exception 'the households changed since the merge';
  end if;
  b := bk.data;
  mv := bk.moved;
  joint := coalesce(mv->'joint_accounts', '[]');

  -- B is the owner of their own household again, and leaves A's.
  insert into public.household_members
    select * from jsonb_populate_recordset(null::public.household_members, b->'members')
    on conflict do nothing;
  delete from public.household_members where household_id = dst and user_id = r.invitee_id;

  -- Accounts: those that moved come back; joint ones and any deleted since are restored from the backup.
  update public.accounts set household_id = src
    where household_id = dst and id in (select o.id from jsonb_to_recordset(b->'accounts') as o(id uuid));
  insert into public.accounts
    select * from jsonb_populate_recordset(null::public.accounts, b->'accounts')
    on conflict do nothing;
  insert into public.balance_snapshots
    select * from jsonb_populate_recordset(null::public.balance_snapshots, b->'balance_snapshots')
    on conflict do nothing;
  insert into public.transactions
    select * from jsonb_populate_recordset(null::public.transactions, b->'transactions')
    on conflict do nothing;
  update public.account_insights set household_id = src
    where account_id in (select a.id from public.accounts a where a.household_id = src);
  insert into public.account_insights
    select * from jsonb_populate_recordset(null::public.account_insights, b->'account_insights')
    on conflict do nothing;

  -- Imports and plans: back to B, pointing at B's own accounts again.
  update public.imports i set household_id = src, account_id = o.account_id
    from jsonb_to_recordset(b->'imports') as o(id uuid, account_id uuid) where i.id = o.id;
  insert into public.imports
    select * from jsonb_populate_recordset(null::public.imports, b->'imports') on conflict do nothing;
  update public.future_plans f set household_id = src, account_id = o.account_id
    from jsonb_to_recordset(b->'future_plans') as o(id uuid, account_id uuid) where f.id = o.id;
  insert into public.future_plans
    select * from jsonb_populate_recordset(null::public.future_plans, b->'future_plans') on conflict do nothing;

  -- Insurance and incomes.
  update public.insurance_policies p set household_id = src
    from jsonb_to_recordset(b->'insurance_policies') as o(id uuid) where p.id = o.id;
  insert into public.insurance_policies
    select * from jsonb_populate_recordset(null::public.insurance_policies, b->'insurance_policies') on conflict do nothing;
  update public.recurring_incomes x set household_id = src
    from jsonb_to_recordset(b->'recurring_incomes') as o(id uuid) where x.id = o.id;
  insert into public.recurring_incomes
    select * from jsonb_populate_recordset(null::public.recurring_incomes, b->'recurring_incomes') on conflict do nothing;
  insert into public.income_months
    select * from jsonb_populate_recordset(null::public.income_months, b->'income_months') on conflict do nothing;

  -- Categories: B's come back; those the merge added to A are taken out again.
  insert into public.merchant_categories
    select * from jsonb_populate_recordset(null::public.merchant_categories, b->'merchant_categories') on conflict do nothing;
  delete from public.merchant_categories
    where household_id = dst and merchant in (select jsonb_array_elements_text(coalesce(mv->'merchant_categories', '[]')));

  -- What B added to the shared household after the merge stays there, as joint.
  update public.accounts set owner_user_id = null where household_id = dst and owner_user_id = r.invitee_id;
  update public.insurance_policies set owner_user_id = null where household_id = dst and owner_user_id = r.invitee_id;
  update public.recurring_incomes set owner_user_id = null where household_id = dst and owner_user_id = r.invitee_id;

  -- Nothing lost: every account, transaction and balance in the backup is in B's household again.
  select count(*) into missing
  from jsonb_to_recordset(b->'accounts') as o(id uuid)
  where not exists (select 1 from public.accounts a where a.id = o.id and a.household_id = src);
  select missing + count(*) into missing
  from jsonb_to_recordset(b->'transactions') as o(id uuid, account_id uuid, external_id text)
  where not exists (
    select 1 from public.transactions t join public.accounts a on a.id = t.account_id
    where a.household_id = src and t.account_id = o.account_id and (t.id = o.id or t.external_id = o.external_id)
  );
  select missing + count(*) into missing
  from jsonb_to_recordset(b->'balance_snapshots') as o(account_id uuid, as_of date)
  where not exists (select 1 from public.balance_snapshots s join public.accounts a on a.id = s.account_id
                    where a.household_id = src and s.account_id = o.account_id and s.as_of = o.as_of);
  select missing + count(*) into missing
  from jsonb_to_recordset(b->'insurance_policies') as o(id uuid)
  where not exists (select 1 from public.insurance_policies p where p.id = o.id and p.household_id = src);
  select missing + count(*) into missing
  from jsonb_to_recordset(b->'recurring_incomes') as o(id uuid)
  where not exists (select 1 from public.recurring_incomes x where x.id = o.id and x.household_id = src);
  if missing > 0 then
    raise exception 'undo check failed: % row(s) would be lost', missing;
  end if;

  update public.household_merges set status = 'undone', undone_at = now() where id = r.id;
  restored := jsonb_build_object(
    'accounts', (select count(*) from public.accounts where household_id = src),
    'policies', (select count(*) from public.insurance_policies where household_id = src)
  );
  return restored;
end;
$$;

revoke all on function public.undo_merge(uuid, text) from public, anon;
grant execute on function public.undo_merge(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The daily job: after 7 days, delete backups and B's old empty household.
create or replace function public.finish_old_merges()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer := 0;
  m record;
begin
  for m in
    select hm.id, hm.source_household_id, hm.status
    from public.household_merges hm
    where hm.status in ('merged', 'undone') and hm.merged_at < now() - interval '7 days'
      and exists (select 1 from public.merge_backups where merge_backups.merge_id = hm.id)
    for update
  loop
    delete from public.merge_backups where merge_backups.merge_id = m.id;
    if m.status = 'merged' and m.source_household_id is not null
       and not exists (select 1 from public.household_members where household_id = m.source_household_id)
       and not public.household_has_data(m.source_household_id) then
      delete from public.households where id = m.source_household_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.finish_old_merges() from public, anon, authenticated;
grant execute on function public.finish_old_merges() to service_role;
