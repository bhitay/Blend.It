// The item-by-item list of what moves in a household merge (migration 0018): type and name,
// grouped. Pure. Never amounts or account numbers (the server sends neither).
import { KINDS, type AccountKind } from './accountKinds';
import { INCOME_TYPES, type IncomeType } from './cashflow';
import { INSURANCE_TYPES, type InsuranceType } from './insurance';
import type { MergeMoves } from './merge';

export type MergeItems = {
  accounts: { id: string; kind: AccountKind; name: string }[];
  policies: { id: string; type: InsuranceType; insurer: string; product: string | null }[];
  incomes: { id: string; type: IncomeType; label: string }[];
  plans: { id: string; title: string }[];
};

export type ItemGroup = { key: string; title: string; icon: string; items: { key: string; label: string; detail?: string; flag?: string }[] };

const kindLabel = (k: AccountKind) => KINDS[k]?.label ?? 'חשבון';
const policyLabel = (t: InsuranceType) => INSURANCE_TYPES.find((x) => x.id === t)?.label ?? 'ביטוח';
const incomeLabel = (t: IncomeType) => INCOME_TYPES.find((x) => x.id === t)?.label ?? 'הכנסה';

/** Grouped, in a fixed order: accounts, insurance, incomes, plans. Empty groups are left out. */
export function itemGroups(m: MergeMoves): ItemGroup[] {
  const it = m.items as MergeItems | undefined;
  if (!it) return [];
  const joint = new Set((m.joint_accounts ?? []).map((j) => j.source));
  const reviewAccounts = new Set(m.review_accounts ?? []);
  const reviewPolicies = new Set(m.review_policies ?? []);
  const groups: ItemGroup[] = [
    {
      key: 'accounts',
      title: 'חשבונות ונכסים',
      icon: 'wallet-outline',
      items: it.accounts.map((a) => ({
        key: a.id,
        label: kindLabel(a.kind),
        detail: a.name && a.name !== kindLabel(a.kind) ? a.name : undefined,
        flag: joint.has(a.id) ? 'משותף, יאוחד' : reviewAccounts.has(a.id) ? 'לבדיקה' : undefined,
      })),
    },
    {
      key: 'policies',
      title: 'ביטוחים',
      icon: 'umbrella-outline',
      items: it.policies.map((p) => ({
        key: p.id,
        label: policyLabel(p.type),
        detail: [p.insurer, p.product].filter(Boolean).join(' · ') || undefined,
        flag: reviewPolicies.has(p.id) ? 'נראה כפול' : undefined,
      })),
    },
    {
      key: 'incomes',
      title: 'הכנסות קבועות',
      icon: 'cash-outline',
      items: it.incomes.map((r) => ({ key: r.id, label: incomeLabel(r.type), detail: r.label && r.label !== incomeLabel(r.type) ? r.label : undefined })),
    },
    { key: 'plans', title: 'תכניות עתידיות', icon: 'flag-outline', items: it.plans.map((f) => ({ key: f.id, label: f.title })) },
  ];
  return groups.filter((g) => g.items.length);
}

/** "40 תנועות ו-12 עדכוני יתרה עוברים איתם" — the history that comes along, as counts. */
export function historyLine(m: MergeMoves): string | null {
  const parts: string[] = [];
  if (m.transactions) parts.push(m.transactions === 1 ? 'תנועה אחת' : `${m.transactions} תנועות`);
  if (m.snapshots) parts.push(m.snapshots === 1 ? 'עדכון יתרה אחד' : `${m.snapshots} עדכוני יתרה`);
  if (m.imports) parts.push(m.imports === 1 ? 'קובץ מיובא אחד' : `${m.imports} קבצים מיובאים`);
  if (!parts.length) return null;
  return `וגם כל ההיסטוריה: ${parts.join(', ')}.`;
}
