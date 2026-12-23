// Insurance policies: types, the monthly cost, reading a "הר הביטוח" Excel export, merging a
// new import with what's saved, insights, and renewal reminders. Pure (unit-tested): the app
// (screens in app/insurance) and the daily email job (api/reminders.ts) both use it.
//
// Privacy: ID numbers and policy numbers in the file are only used to tell the insured people
// apart while importing. They are never saved and never leave the device.

import { parseNumber } from './importer';

export type InsuranceType =
  | 'life'
  | 'mortgage_life'
  | 'health'
  | 'critical_illness'
  | 'ltc'
  | 'disability'
  | 'accident'
  | 'home'
  | 'car'
  | 'travel'
  | 'other';

export const INSURANCE_TYPES: { id: InsuranceType; label: string }[] = [
  { id: 'life', label: 'ביטוח חיים' },
  { id: 'mortgage_life', label: 'ביטוח חיים למשכנתא' },
  { id: 'health', label: 'ביטוח בריאות' },
  { id: 'critical_illness', label: 'מחלות קשות' },
  { id: 'ltc', label: 'ביטוח סיעודי' },
  { id: 'disability', label: 'אובדן כושר עבודה' },
  { id: 'accident', label: 'תאונות אישיות' },
  { id: 'home', label: 'ביטוח דירה' },
  { id: 'car', label: 'ביטוח רכב' },
  { id: 'travel', label: 'ביטוח נסיעות' },
  { id: 'other', label: 'אחר' },
];

/** The Ministry of Finance's "הר הביטוח" site, where the family exports all their policies. */
export const HAR_HABITUACH_URL = 'https://harb.cma.gov.il/';

export const typeLabel = (t: InsuranceType) => INSURANCE_TYPES.find((x) => x.id === t)?.label ?? 'ביטוח';

export type PremiumPeriod = 'monthly' | 'yearly';

export type Policy = {
  id: string;
  household_id: string;
  owner_user_id: string | null;
  insured_label: string | null;
  type: InsuranceType;
  insurer: string;
  product: string | null;
  premium: number | null;
  premium_period: PremiumPeriod;
  previous_premium: number | null;
  premium_changed_at: string | null;
  coverage: number | null;
  start_date: string | null;
  renewal_date: string | null;
  notes: string | null;
  source: 'manual' | 'har_habituach';
};

/** The premium per month (a yearly premium divided by 12). */
export function monthlyPremium(p: Pick<Policy, 'premium' | 'premium_period'>): number {
  if (p.premium == null) return 0;
  return p.premium_period === 'yearly' ? p.premium / 12 : p.premium;
}

export function monthlyTotal(policies: Pick<Policy, 'premium' | 'premium_period'>[]): number {
  return Math.round(policies.reduce((s, p) => s + monthlyPremium(p), 0));
}

const DAY = 86_400_000;
export const daysUntil = (iso: string, today: string) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);

/** The next renewal (soonest, today or later), if any policy has a date. */
export function nextRenewal<P extends Pick<Policy, 'renewal_date'>>(policies: P[], today: string): P | null {
  return (
    policies
      .filter((p) => p.renewal_date && daysUntil(p.renewal_date, today) >= 0)
      .sort((a, b) => a.renewal_date!.localeCompare(b.renewal_date!))[0] ?? null
  );
}

// --- "הר הביטוח" -------------------------------------------------------------------

/** One row of the file, ready to save. insuredKey only groups rows by person during the import. */
export type ParsedPolicy = {
  insuredKey: string;
  type: InsuranceType;
  insurer: string;
  product: string | null;
  premium: number | null;
  premium_period: PremiumPeriod;
  start_date: string | null;
  renewal_date: string | null;
};

/** A person in the file, shown as "…123" so the family can say who it is. */
export type InsuredPerson = { key: string; hint: string; count: number };

const clean = (s: string | undefined | null) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "הראל חברה לביטוח בע"מ" → "הראל". */
export function shortInsurer(name: string): string {
  const s = clean(name)
    .replace(/\(.*?\)/g, ' ')
    .replace(/בע["״']?מ/g, ' ')
    .replace(/חברה\s+לביטוח|חברה\s+לבטוח|לביטוח|ביטוח|חברה/g, ' ')
    .replace(/[-–,.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s || clean(name);
}

/** The type from the branch / product text of a row. */
export function classify(text: string): InsuranceType {
  const t = clean(text);
  if (/סיעוד/.test(t)) return 'ltc';
  if (/משכנתא|משכנתה/.test(t) && /חיים|ריסק|מוות/.test(t)) return 'mortgage_life';
  if (/מחלות\s*קשות|מחלה\s*קשה|סרטן/.test(t)) return 'critical_illness';
  if (/כושר\s*עבודה|אכ"ע|אובדן\s*כושר/.test(t)) return 'disability';
  if (/תאונות|נכות\s*מתאונה/.test(t)) return 'accident';
  if (/נסיעות|חו"ל|חול/.test(t)) return 'travel';
  if (/רכב|מקיף|צד\s*ג|חובה/.test(t)) return 'car';
  if (/דירה|מבנה|תכולה|רכוש|בית/.test(t)) return 'home';
  if (/חיים|ריסק|מוות|שארים/.test(t)) return 'life';
  if (/בריאות|ניתוח|השתלות|תרופות|אמבולטורי|רפוא/.test(t)) return 'health';
  return 'other';
}

/** "01/01/2026 - 31/12/2026" (or one date) → ISO dates. */
export function parsePeriod(raw: string): { start: string | null; end: string | null } {
  const dates = [...clean(raw).matchAll(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/g)].map(([, d, m, y]) => {
    const year = y.length === 2 ? 2000 + Number(y) : Number(y);
    return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  });
  return { start: dates[0] ?? null, end: dates[1] ?? null };
}

const COL: Record<string, RegExp> = {
  id: /ת(עודת)?\.?\s*ז(הות)?|מספר\s*זהות|ת"ז/,
  main: /ענף\s*ראשי/,
  sub: /ענף.*משני|ענף\s*\(משני\)/,
  productType: /סוג\s*מוצר|שם\s*מוצר|מוצר/,
  insurer: /חברה|מבטח/,
  period: /תקופת\s*(ה)?ביטוח|תקופה/,
  premium: /^פרמיה|פרמיה\s*ב|פרמיה\s*\(|דמי\s*ביטוח/,
  premiumType: /סוג\s*פרמיה|תדירות/,
  plan: /סיווג\s*תכנית|סיווג\s*תוכנית/,
};

/** Finds the header row of a "הר הביטוח" sheet: a row naming the company and the premium. */
function headerIndex(rows: string[][]): number {
  return rows.findIndex((r) => r.some((c) => COL.insurer.test(clean(c))) && r.some((c) => /פרמיה/.test(clean(c))));
}

/** Whether these rows look like a "הר הביטוח" export. */
export function isHarHabituach(rows: string[][]): boolean {
  const h = headerIndex(rows);
  if (h < 0) return false;
  const header = rows[h].map(clean);
  return header.some((c) => COL.main.test(c) || COL.sub.test(c) || COL.period.test(c));
}

/**
 * Reads the policies from the rows of a "הר הביטוח" export. Columns are found by their
 * headers, so a column added or moved doesn't break it. Empty or summary rows are skipped.
 */
export function parseHarHabituach(rows: string[][]): ParsedPolicy[] {
  const h = headerIndex(rows);
  if (h < 0) return [];
  const header = rows[h].map(clean);
  const find = (re: RegExp, not?: RegExp) => header.findIndex((c) => re.test(c) && !(not && not.test(c)));
  const idx = {
    id: find(COL.id),
    main: find(COL.main),
    sub: find(COL.sub),
    productType: find(COL.productType),
    insurer: find(COL.insurer),
    period: find(COL.period),
    premium: find(COL.premium, /סוג/),
    premiumType: find(COL.premiumType),
    plan: find(COL.plan),
  };
  const at = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : '');
  const out: ParsedPolicy[] = [];
  for (const r of rows.slice(h + 1)) {
    const insurer = at(r, idx.insurer);
    if (!insurer || /סה"כ|סך הכל/.test(r.join(' '))) continue;
    const main = at(r, idx.main);
    const sub = at(r, idx.sub);
    const productType = at(r, idx.productType);
    const plan = at(r, idx.plan);
    const type = classify(`${main} ${sub} ${productType} ${plan}`);
    const premium = parseNumber(at(r, idx.premium));
    const yearly = /שנת/.test(at(r, idx.premiumType));
    const { start, end } = parsePeriod(at(r, idx.period));
    // A one-year policy (home, car, travel, or a period of about a year) renews at its end date.
    // Long policies (life until 67, lifelong health) list a far end date that isn't a renewal.
    const span = start && end ? (Date.parse(end) - Date.parse(start)) / DAY : null;
    const renews = end && (['home', 'car', 'travel'].includes(type) || (span != null && span <= 400));
    const id = at(r, idx.id).replace(/\D/g, '');
    out.push({
      insuredKey: id || 'unknown',
      type,
      insurer: shortInsurer(insurer),
      product: clean([sub, productType].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ')).slice(0, 120) || null,
      premium: premium == null ? null : Math.abs(premium),
      premium_period: yearly ? 'yearly' : 'monthly',
      start_date: start,
      renewal_date: renews ? end : null,
    });
  }
  return out;
}

/** Rows of a "הר הביטוח" file → policies. Throws a clear message for any other file. */
export function readHarRows(sheets: { rows: string[][] }[]): ParsedPolicy[] {
  const sheet = sheets.find((s) => isHarHabituach(s.rows));
  if (!sheet) throw new Error('זה לא נראה כמו קובץ מהר הביטוח. באתר הר הביטוח, לחצו על ייצוא לאקסל והעלו את הקובץ שירד.');
  const parsed = parseHarHabituach(sheet.rows);
  if (!parsed.length) throw new Error('לא נמצאו ביטוחים בקובץ');
  return parsed;
}

/** The people in an import, with the last 3 digits of their ID as a hint (nothing more). */
export function insuredPeople(parsed: ParsedPolicy[]): InsuredPerson[] {
  const m = new Map<string, number>();
  for (const p of parsed) m.set(p.insuredKey, (m.get(p.insuredKey) ?? 0) + 1);
  return [...m].map(([key, count]) => ({ key, count, hint: key === 'unknown' ? 'לא צוין' : `…${key.slice(-3)}` }));
}

/** Who a person in the file is: a member, or a name (a child, a parent). */
export type InsuredChoice = { owner_user_id: string | null; insured_label: string | null };

export type PolicyInput = Omit<Policy, 'id' | 'household_id'>;

const norm = (s: string | null | undefined) => clean(s).replace(/["'״׳]/g, '').toLowerCase();
const keyOf = (p: Pick<Policy, 'owner_user_id' | 'insured_label' | 'type' | 'insurer' | 'product'>) =>
  [p.owner_user_id ?? '', norm(p.insured_label), p.type, norm(shortInsurer(p.insurer)), norm(p.product)].join('|');

export type MergePlan = {
  inserts: PolicyInput[];
  /** Existing policies whose premium (or dates) changed; previous_premium kept when it changed. */
  updates: { id: string; changes: Partial<PolicyInput> }[];
  unchanged: number;
};

/**
 * What to save from an import: new policies are added; one already saved (same person, type,
 * company and product) is updated, and a changed premium keeps the old one for the insights.
 * Nothing is deleted: a policy missing from the file stays until the family removes it.
 */
export function planImport(parsed: ParsedPolicy[], people: Record<string, InsuredChoice>, existing: Policy[], today: string): MergePlan {
  const saved = new Map(existing.map((p) => [keyOf(p), p]));
  const plan: MergePlan = { inserts: [], updates: [], unchanged: 0 };
  const seen = new Set<string>();
  for (const p of parsed) {
    const who = people[p.insuredKey] ?? { owner_user_id: null, insured_label: null };
    const input: PolicyInput = {
      ...who,
      type: p.type,
      insurer: p.insurer,
      product: p.product,
      premium: p.premium,
      premium_period: p.premium_period,
      previous_premium: null,
      premium_changed_at: null,
      coverage: null,
      start_date: p.start_date,
      renewal_date: p.renewal_date,
      notes: null,
      source: 'har_habituach',
    };
    const key = keyOf(input);
    const old = saved.get(key);
    if (!old || seen.has(key)) {
      // A second row with the same key in one file (e.g. two covers) is its own policy.
      seen.add(key);
      plan.inserts.push(input);
      continue;
    }
    seen.add(key);
    const changes: Partial<PolicyInput> = {};
    const before = monthlyPremium(old);
    const after = monthlyPremium(input);
    if (input.premium != null && Math.abs(after - before) > Math.max(1, before * 0.01)) {
      Object.assign(changes, { premium: input.premium, premium_period: input.premium_period, previous_premium: old.premium, premium_changed_at: today });
      if (old.premium_period !== input.premium_period && old.premium != null) {
        // Keep the old premium comparable: in the new period.
        changes.previous_premium = input.premium_period === 'yearly' ? Math.round(before * 12) : Math.round(before * 100) / 100;
      }
    }
    if (input.renewal_date && input.renewal_date !== old.renewal_date) changes.renewal_date = input.renewal_date;
    if (input.start_date && !old.start_date) changes.start_date = input.start_date;
    if (Object.keys(changes).length) plan.updates.push({ id: old.id, changes });
    else plan.unchanged++;
  }
  return plan;
}

// --- insights ------------------------------------------------------------------------

export type PolicyInsight = { tone: 'warn' | 'info' | 'good'; title: string; detail: string; policyIds: string[] };

/** Types that are worth having once per person: a second one is often a double payment. */
const ONCE_PER_PERSON: InsuranceType[] = ['health', 'ltc', 'critical_illness', 'disability', 'accident', 'travel'];

/**
 * Local checks, no AI: the same cover twice for the same person at different companies, a
 * premium that went up in the last year, a renewal in the next month, and a mortgage without
 * mortgage life insurance.
 */
export function policyInsights(
  policies: Policy[],
  opts: { today: string; hasMortgage: boolean; nameOf: (p: Policy) => string },
): PolicyInsight[] {
  const out: PolicyInsight[] = [];
  const groups = new Map<string, Policy[]>();
  for (const p of policies) {
    if (!ONCE_PER_PERSON.includes(p.type)) continue;
    const k = `${p.owner_user_id ?? norm(p.insured_label)}|${p.type}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const list of groups.values()) {
    const companies = new Set(list.map((p) => norm(shortInsurer(p.insurer))));
    if (companies.size < 2) continue;
    out.push({
      tone: 'warn',
      title: `ייתכן כפל ב${typeLabel(list[0].type)}`,
      detail: `ל${opts.nameOf(list[0])} יש ${typeLabel(list[0].type)} ב-${[...new Set(list.map((p) => shortInsurer(p.insurer)))].join(' וב-')}. בדרך כלל מספיקה פוליסה אחת, ואפשר לחסוך את השנייה. כדאי לבדוק מול סוכן או החברה מה כל אחת מכסה.`,
      policyIds: list.map((p) => p.id),
    });
  }
  for (const p of policies) {
    if (p.previous_premium == null || p.premium == null || !p.premium_changed_at) continue;
    if (p.premium <= p.previous_premium || daysUntil(p.premium_changed_at, opts.today) < -365) continue;
    const pct = Math.round(((p.premium - p.previous_premium) / p.previous_premium) * 100);
    if (pct < 3) continue;
    out.push({
      tone: 'warn',
      title: `הפרמיה ב${typeLabel(p.type)} עלתה ב-${pct}%`,
      detail: `${shortInsurer(p.insurer)}, של ${opts.nameOf(p)}. אפשר לבקש הצעה מחברה אחרת או לנהל משא ומתן על המחיר.`,
      policyIds: [p.id],
    });
  }
  for (const p of policies) {
    if (!p.renewal_date) continue;
    const d = daysUntil(p.renewal_date, opts.today);
    if (d < 0 || d > 30) continue;
    out.push({
      tone: 'info',
      title: `${typeLabel(p.type)} מתחדש ${d === 0 ? 'היום' : d === 1 ? 'מחר' : `בעוד ${d} ימים`}`,
      detail: `${shortInsurer(p.insurer)}. זה הזמן להשוות מחירים לפני שהפוליסה מתחדשת לבד.`,
      policyIds: [p.id],
    });
  }
  if (opts.hasMortgage && !policies.some((p) => p.type === 'mortgage_life')) {
    out.push({
      tone: 'info',
      title: 'לא נמצא ביטוח חיים למשכנתא',
      detail: 'יש משכנתא, והבנק בדרך כלל דורש ביטוח חיים ומבנה. אם הוא קיים, אפשר להוסיף אותו כאן. אם הוא דרך הבנק, כדאי להשוות מחיר: מותר לבטח בכל חברה.',
      policyIds: [],
    });
  }
  return out;
}

// --- renewal reminders --------------------------------------------------------------------

export type RenewalLogRow = { policy_id: string; renewal_date: string; stage: 'month' | 'week' };
export type PlannedRenewal = { policy: Pick<Policy, 'id' | 'type' | 'insurer' | 'renewal_date'>; stage: 'month' | 'week'; days: number };

/**
 * Renewal emails: one a month before (30 days or less), one a week before (7 days or less).
 * Within a week of the date only the week reminder is sent (and both are logged by the job).
 */
export function planRenewals(policies: Pick<Policy, 'id' | 'type' | 'insurer' | 'renewal_date'>[], log: RenewalLogRow[], today: string): PlannedRenewal[] {
  const sent = new Set(log.map((r) => `${r.policy_id}|${r.renewal_date}|${r.stage}`));
  const out: PlannedRenewal[] = [];
  for (const p of policies) {
    if (!p.renewal_date) continue;
    const days = daysUntil(p.renewal_date, today);
    if (days < 0 || days > 30) continue;
    const stage = days <= 7 ? 'week' : 'month';
    if (sent.has(`${p.id}|${p.renewal_date}|${stage}`)) continue;
    // Already emailed a week before? A late "month" reminder would only repeat it.
    if (stage === 'month' && sent.has(`${p.id}|${p.renewal_date}|week`)) continue;
    out.push({ policy: p, stage, days });
  }
  return out.sort((a, b) => a.days - b.days);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/** The renewal email: what renews and when, and a link. No amounts, no policy numbers. */
export function buildRenewalEmail(items: PlannedRenewal[], url: string, settingsUrl: string): { subject: string; html: string; text: string } {
  const line = (r: PlannedRenewal) => `${typeLabel(r.policy.type)} (${shortInsurer(r.policy.insurer)})`;
  const when = (r: PlannedRenewal) => `מתחדש ב-${dmy(r.policy.renewal_date!)}${r.days === 0 ? ', היום' : r.days === 1 ? ', מחר' : `, בעוד ${r.days} ימים`}`;
  const subject = items.length === 1 ? `BlendIt: ${line(items[0])} מתחדש בקרוב` : `BlendIt: ${items.length} ביטוחים מתחדשים בקרוב`;
  const rows = items
    .map(
      (r) => `<tr><td style="padding:10px 0;border-bottom:1px solid #E4DED3;"><div style="font-size:16px;font-weight:700;color:#1C1B18;">${escape(line(r))}</div><div style="font-size:14px;color:#76706A;margin-top:2px;">${escape(when(r))}</div></td></tr>`,
    )
    .join('');
  const html = `<!doctype html>
<html dir="rtl" lang="he"><body style="margin:0;background:#F5F2EC;font-family:-apple-system,Segoe UI,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F2EC;padding:24px 12px;" dir="rtl">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFDF9;border-radius:12px;padding:20px 22px;text-align:right;" dir="rtl">
        <tr><td style="font-size:20px;font-weight:800;color:#1C1B18;padding-bottom:4px;">${items.length === 1 ? 'ביטוח מתחדש בקרוב' : 'ביטוחים מתחדשים בקרוב'}</td></tr>
        <tr><td style="font-size:14px;color:#76706A;padding-bottom:8px;">זה הזמן להשוות מחירים. פוליסה שלא בודקים מתחדשת לבד, לפעמים במחיר גבוה יותר.</td></tr>
        ${rows}
        <tr><td style="padding-top:14px;"><a href="${escape(url)}" style="display:inline-block;background:#1F4D3A;color:#FFFDF9;text-decoration:none;font-weight:700;font-size:14px;padding:9px 16px;border-radius:10px;">לביטוחים באפליקציה</a></td></tr>
        <tr><td style="font-size:12px;color:#A29B91;padding-top:16px;">קיבלת את המייל כי ביקשת תזכורות במייל. אפשר לכבות אותן ב<a href="${escape(settingsUrl)}" style="color:#1F4D3A;">הגדרות</a>.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  const text = [
    items.length === 1 ? 'ביטוח מתחדש בקרוב:' : 'ביטוחים מתחדשים בקרוב:',
    ...items.map((r) => `• ${line(r)}: ${when(r)}`),
    '',
    `לביטוחים: ${url}`,
    `לכיבוי התזכורות: ${settingsUrl}`,
  ].join('\n');
  return { subject, html, text };
}
