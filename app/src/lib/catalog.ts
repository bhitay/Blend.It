// The product catalog: a heading for every kind of financial product, shown even when
// the family has none yet, so it's clear what is set up and what's missing.
// Pure functions (unit-tested).

import { GROUPS, KIND_ORDER, KINDS, type AccountGroup, type AccountKind } from './accountKinds';

type AccountLike = { id: string; kind: AccountKind; owner_user_id: string | null };
type MemberLike = { user_id: string; display_name: string };

export type CatalogKind<A> = {
  kind: AccountKind;
  accounts: A[];
  /** Members with no account of their own of this kind (only for per-person kinds, once someone has one). */
  missing: MemberLike[];
};
export type CatalogGroup<A> = { id: AccountGroup; label: string; kinds: CatalogKind<A>[] };

/**
 * `nestedIds`: accounts shown inside another account (a mortgage inside its property).
 * They're left out of their own heading, and a heading left empty only because of
 * that is not shown at all (its accounts are already on screen).
 */
export function buildCatalog<A extends AccountLike>(
  accounts: A[],
  members: MemberLike[],
  hiddenKinds: readonly string[],
  nestedIds: ReadonlySet<string> = new Set(),
): { groups: CatalogGroup<A>[]; hidden: AccountKind[] } {
  const all = (k: AccountKind) => accounts.filter((a) => a.kind === k);
  const byKind = (k: AccountKind) => all(k).filter((a) => !nestedIds.has(a.id));
  const shown = (k: AccountKind) =>
    byKind(k).length > 0 || (all(k).length === 0 && k !== 'other' && !hiddenKinds.includes(k));
  const groups = GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    kinds: KIND_ORDER.filter((k) => KINDS[k].group === g.id && shown(k)).map((k) => {
      const list = byKind(k);
      const missing =
        KINDS[k].perPerson && list.length > 0 && members.length > 1
          ? members.filter((m) => !list.some((a) => a.owner_user_id === m.user_id))
          : [];
      return { kind: k, accounts: list, missing };
    }),
  })).filter((g) => g.kinds.length > 0);
  // A heading with accounts in it can't be hidden.
  const hidden = KIND_ORDER.filter((k) => k !== 'other' && hiddenKinds.includes(k) && all(k).length === 0);
  return { groups, hidden };
}
