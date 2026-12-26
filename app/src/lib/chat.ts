// The in-app assistant (api/chat.ts): what the model may see and where it may send the user.
// Pure (unit-tested). The server and the chat screen both use it.
//
// Privacy, by design:
// - An account is described only by its type, institution, owner and figures. The name the family
//   gave it, its number (external_id), notes and the report's free-text highlights are never sent.
// - Insurance: type, insurer, product, who is insured, premium, coverage and renewal date. ID and
//   policy numbers aren't stored at all (see insurance.ts), so they can't be sent.
// - The model gets short refs ("a1", "a2") instead of database ids, and may only open screens from
//   the fixed list below. The server turns a ref back into an id.

import { institutionLabel, KINDS, type AccountKind } from './accountKinds';
import { monthlyPremium, typeLabel, type InsuranceType, type PremiumPeriod } from './insurance';
import { planProgress, type Plan } from './plans';

// --- the conversation ---------------------------------------------------------------

export type ChatMessage = { role: 'user' | 'assistant'; text: string };

/** How much of the conversation is sent with each question. */
export const HISTORY_LIMIT = 10;
export const MESSAGE_MAX_CHARS = 1000;

/**
 * The last few turns, trimmed: at most HISTORY_LIMIT messages of at most MESSAGE_MAX_CHARS,
 * starting with a question (the API needs the first message to be the user's) and ending with one.
 * Returns null when there is no question to answer.
 */
export function trimHistory(input: unknown): ChatMessage[] | null {
  if (!Array.isArray(input)) return null;
  const clean: ChatMessage[] = [];
  for (const m of input) {
    if (!m || typeof m !== 'object') continue;
    const { role, text } = m as Record<string, unknown>;
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) continue;
    clean.push({ role, text: text.trim().slice(0, MESSAGE_MAX_CHARS) });
  }
  const recent = clean.slice(-HISTORY_LIMIT);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  if (!recent.length || recent[recent.length - 1].role !== 'user') return null;
  return recent;
}

// --- screens the assistant may open --------------------------------------------------

export type ScreenId =
  | 'home'
  | 'accounts'
  | 'account'
  | 'new_account'
  | 'cashflow'
  | 'new_income'
  | 'insurance'
  | 'insurance_import'
  | 'plans'
  | 'new_plan'
  | 'new_property'
  | 'settings'
  | 'household'
  | 'reminders'
  | 'display';

/** Every screen the assistant may open, with the button text the user sees. */
export const SCREENS: Record<ScreenId, { label: string; href: string; about: string }> = {
  home: { label: 'דף הבית', href: '/', about: 'home tab: net worth summary, due reports, this month at a glance' },
  accounts: {
    label: 'הון',
    href: '/accounts',
    about: 'הון tab: every product by heading (bank, pension, study fund, provident, investments, property, debts); each heading has an upload button for its report',
  },
  account: { label: 'החשבון', href: '/account/', about: 'one account (needs account_ref): balance history, figures, insights, upload a newer report from the ⋯ menu' },
  new_account: { label: 'הוספה ידנית', href: '/account/new', about: 'add an account by hand (no file), e.g. RSU, crypto, a deposit' },
  cashflow: { label: 'תזרים', href: '/cashflow', about: 'תזרים tab: monthly income vs spending, card uploads, what changed this month' },
  new_income: { label: 'הכנסה קבועה', href: '/income', about: 'add a recurring income (salary, ביטוח לאומי, rent)' },
  insurance: { label: 'ביטוחים', href: '/insurance', about: 'ביטוחים tab: all policies, monthly cost, renewals' },
  insurance_import: {
    label: 'ייבוא מהר הביטוח',
    href: '/insurance/import',
    about: 'import all policies from the הר הביטוח Excel export (the insurance report)',
  },
  plans: { label: 'תכניות לעתיד', href: '/plans', about: 'future plans: goals with a target amount and date' },
  new_plan: { label: 'תכנית חדשה', href: '/plans/edit', about: 'add a future plan' },
  new_property: { label: 'הוספת דירה', href: '/property', about: 'add an apartment / real estate' },
  settings: { label: 'הגדרות', href: '/settings', about: 'settings: security (Face ID, two-step), display, version' },
  household: { label: 'משק הבית', href: '/settings/household', about: 'family members, invite code, merging two households (merge code, approve, undo within 7 days)' },
  reminders: { label: 'תזכורות', href: '/settings/reminders', about: 'email on/off, and for every kind of report (and insurance): how often it comes out and how early to remind' },
  display: { label: 'תצוגה', href: '/settings/display', about: 'light / dark mode, hiding amounts' },
};

export const SCREEN_IDS = Object.keys(SCREENS) as ScreenId[];

export type ChatAction = { label: string; href: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The screen to open, or null when the request isn't on the list (or names an unknown account). */
export function resolveScreen(screen: unknown, accountRef: unknown, refs: Record<string, string>): ChatAction | null {
  if (typeof screen !== 'string' || !(screen in SCREENS)) return null;
  const s = SCREENS[screen as ScreenId];
  if (screen === 'account') {
    const id = typeof accountRef === 'string' ? refs[accountRef] : undefined;
    return id ? { label: s.label, href: s.href + id } : null;
  }
  return { label: s.label, href: s.href };
}

/** The chat screen opens only what the server could have sent (a second check, on the device). */
export function isAllowedHref(href: unknown): href is string {
  if (typeof href !== 'string') return false;
  if (SCREEN_IDS.some((id) => id !== 'account' && SCREENS[id].href === href)) return true;
  return href.startsWith(SCREENS.account.href) && UUID.test(href.slice(SCREENS.account.href.length));
}

// --- facts for the tools ------------------------------------------------------------

export type MemberLite = { user_id: string; display_name: string };

export type AccountRow = {
  id: string;
  owner_user_id: string | null;
  kind: AccountKind;
  institution: string | null;
  is_liability: boolean;
  balance: number | null;
  balance_as_of: string | null;
  details: {
    product_name?: string | null;
    monthly_deposit?: number | null;
    return_12m_pct?: number | null;
    fee_balance_pct?: number | null;
    fee_deposit_pct?: number | null;
    liquidity_date?: string | null;
    monthly_payment?: number | null;
    end_date?: string | null;
    city?: string | null;
    usage?: string | null;
    monthly_rent?: number | null;
  } | null;
};

const ownerOf = (id: string | null, members: MemberLite[]) =>
  id ? (members.find((m) => m.user_id === id)?.display_name ?? 'בן משפחה') : 'משותף';

/** Drops empty fields, so the model reads less and never sees "null" as a value. */
function compact<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as Partial<T>;
}

/** The family's accounts as the model sees them, and the ref → id map the server keeps. */
export function accountFacts(accounts: AccountRow[], members: MemberLite[]) {
  const refs: Record<string, string> = {};
  const facts = accounts.map((a, i) => {
    const ref = `a${i + 1}`;
    refs[ref] = a.id;
    const d = a.details ?? {};
    return compact({
      ref,
      type: KINDS[a.kind]?.label ?? a.kind,
      institution: institutionLabel(a.institution),
      product: d.product_name ?? null,
      owner: ownerOf(a.owner_user_id, members),
      balance: a.balance == null ? null : Math.round(a.balance),
      // A credit card's balance is this month's charges (cash flow), not a debt.
      is_debt: (a.is_liability && a.kind !== 'credit_card') || null,
      balance_date: a.balance_as_of,
      monthly_deposit: d.monthly_deposit ?? null,
      monthly_payment: d.monthly_payment ?? null,
      return_12m_pct: d.return_12m_pct ?? null,
      fee_on_balance_pct: d.fee_balance_pct ?? null,
      fee_on_deposits_pct: d.fee_deposit_pct ?? null,
      liquidity_date: d.liquidity_date ?? null,
      end_date: d.end_date ?? null,
      city: a.kind === 'real_estate' ? (d.city ?? null) : null,
      usage: a.kind === 'real_estate' ? (d.usage ?? null) : null,
      monthly_rent: a.kind === 'real_estate' ? (d.monthly_rent ?? null) : null,
    });
  });
  return { facts, refs };
}

export type PolicyRow = {
  owner_user_id: string | null;
  insured_label: string | null;
  type: InsuranceType;
  insurer: string;
  product: string | null;
  premium: number | null;
  premium_period: PremiumPeriod;
  coverage: number | null;
  renewal_date: string | null;
};

export function policyFacts(policies: PolicyRow[], members: MemberLite[]) {
  return policies.map((p) =>
    compact({
      type: typeLabel(p.type),
      insurer: p.insurer,
      product: p.product,
      insured: p.owner_user_id ? ownerOf(p.owner_user_id, members) : (p.insured_label ?? 'משותף'),
      monthly_premium: p.premium == null ? null : Math.round(monthlyPremium({ premium: Number(p.premium), premium_period: p.premium_period })),
      coverage: p.coverage == null ? null : Number(p.coverage),
      renewal_date: p.renewal_date,
    }),
  );
}

export function planFacts(plans: Plan[], balances: Record<string, number | null>, today: string) {
  return plans.map((p) => {
    const pr = planProgress(p, p.account_id ? (balances[p.account_id] ?? null) : null, today);
    return compact({
      title: p.title,
      target: Math.round(p.target_amount),
      target_date: p.target_date,
      saved: Math.round(pr.saved),
      monthly_contribution: p.monthly_contribution,
      monthly_needed: pr.monthlyNeeded,
      status: pr.status,
      reached_by: pr.reachedBy,
    });
  });
}

/** The screen list as the model reads it in the system prompt. */
export function screensForPrompt(): string {
  return SCREEN_IDS.map((id) => `- ${id}: ${SCREENS[id].about}`).join('\n');
}
