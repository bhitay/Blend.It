import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCatalog } from '../src/lib/catalog';
import type { AccountKind } from '../src/lib/accountKinds';

const a = (id: string, kind: AccountKind, owner: string | null = null) => ({ id, kind, owner_user_id: owner });
const members = [{ user_id: 'u1', display_name: 'איתי' }, { user_id: 'u2', display_name: 'חלי' }];

test('every heading shows even with no accounts; "other" only when used', () => {
  const { groups, hidden } = buildCatalog([], members, []);
  const kinds = groups.flatMap((g) => g.kinds.map((k) => k.kind));
  assert.ok(kinds.includes('provident') && kinds.includes('investment_provident') && kinds.includes('crypto'));
  assert.ok(!kinds.includes('other'));
  assert.deepEqual(groups.map((g) => g.id), ['cash', 'pension', 'study', 'provident', 'investments', 'property', 'debts']);
  assert.deepEqual(hidden, []);
  const withOther = buildCatalog([a('x', 'other')], members, []);
  assert.ok(withOther.groups.flatMap((g) => g.kinds.map((k) => k.kind)).includes('other'));
});

test('hidden headings move to the hidden list, unless they have accounts', () => {
  const { groups, hidden } = buildCatalog([a('c', 'crypto')], members, ['crypto', 'rsu']);
  const kinds = groups.flatMap((g) => g.kinds.map((k) => k.kind));
  assert.ok(kinds.includes('crypto'), 'crypto has an account, so it stays');
  assert.ok(!kinds.includes('rsu'));
  assert.deepEqual(hidden, ['rsu']);
});

test('a group with all its headings hidden disappears', () => {
  const { groups } = buildCatalog([], members, ['study_fund']);
  assert.ok(!groups.some((g) => g.id === 'study'));
});

test('per-person kinds list who is missing, once someone has one', () => {
  const k = (accts: ReturnType<typeof a>[]) =>
    buildCatalog(accts, members, []).groups.find((g) => g.id === 'pension')!.kinds.find((x) => x.kind === 'pension')!;
  assert.deepEqual(k([]).missing, [], 'nobody has one: the empty heading says it');
  assert.deepEqual(k([a('p', 'pension', 'u1')]).missing.map((m) => m.display_name), ['חלי']);
  assert.deepEqual(k([a('p', 'pension', 'u1'), a('q', 'pension', 'u2')]).missing, []);
  assert.deepEqual(k([a('p', 'pension', null)]).missing.length, 2, 'a joint pension is nobody\'s own');
  const prov = buildCatalog([a('g', 'provident', 'u1')], members, []).groups.find((g) => g.id === 'provident')!.kinds[0];
  assert.deepEqual(prov.missing, [], 'provident is not per person');
  const solo = buildCatalog([a('p', 'pension', 'u1')], [members[0]], []).groups.find((g) => g.id === 'pension')!.kinds[0];
  assert.deepEqual(solo.missing, [], 'single-member household');
});
