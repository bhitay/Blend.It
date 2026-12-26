export type AccountKind =
  | 'bank'
  | 'credit_card'
  | 'savings'
  | 'child_savings'
  | 'pension'
  | 'managers_insurance'
  | 'insurance'
  | 'study_fund'
  | 'provident'
  | 'investment_provident'
  | 'investment'
  | 'rsu'
  | 'crypto'
  | 'real_estate'
  | 'mortgage'
  | 'loan'
  | 'other';

export type AccountGroup = 'cash' | 'pension' | 'study' | 'provident' | 'investments' | 'property' | 'debts' | 'cards';

type KindInfo = {
  label: string;
  /** Heading in the product catalog (plural where it reads better). */
  heading: string;
  group: AccountGroup;
  liability: boolean;
  /** Where to get the report, shown under an empty heading. */
  hint: string;
  /** Usually one per person (shows "X doesn't have one yet"). */
  perPerson?: boolean;
  /** Has an uploadable report (PDF / Excel). */
  report?: boolean;
};

export const KINDS: Record<AccountKind, KindInfo> = {
  bank: { label: 'עו"ש', heading: 'חשבונות עו"ש', group: 'cash', liability: false, report: true, hint: 'קובץ Excel של התנועות מאתר הבנק' },
  savings: { label: 'פיקדון / חיסכון', heading: 'פיקדונות וחסכונות', group: 'cash', liability: false, hint: 'היתרה מופיעה באתר הבנק, תחת פיקדונות' },
  child_savings: { label: 'חיסכון לכל ילד', heading: 'חיסכון לכל ילד', group: 'cash', liability: false, report: true, hint: 'באתר ביטוח לאומי, או בדוח השנתי מהגוף שמנהל את החיסכון' },
  pension: { label: 'קרן פנסיה', heading: 'קרן פנסיה', group: 'pension', liability: false, perPerson: true, report: true, hint: 'הדוח הרבעוני או השנתי מאתר הקרן, או מהר הכסף' },
  managers_insurance: { label: 'ביטוח מנהלים', heading: 'ביטוח מנהלים', group: 'pension', liability: false, report: true, hint: 'הדוח השנתי מאתר חברת הביטוח' },
  insurance: { label: 'פוליסת חיסכון', heading: 'פוליסות חיסכון', group: 'pension', liability: false, report: true, hint: 'הדוח השנתי מאתר חברת הביטוח' },
  study_fund: { label: 'קרן השתלמות', heading: 'קרן השתלמות', group: 'study', liability: false, perPerson: true, report: true, hint: 'הדוח הרבעוני מאתר הקרן, או מהר הכסף' },
  provident: { label: 'קופת גמל', heading: 'קופת גמל', group: 'provident', liability: false, report: true, hint: 'הדוח הרבעוני מאתר הקופה, או מהר הכסף' },
  investment_provident: { label: 'גמל להשקעה', heading: 'גמל להשקעה', group: 'provident', liability: false, report: true, hint: 'הדוח הרבעוני מאתר הקופה' },
  investment: { label: 'תיק השקעות', heading: 'תיק ני"ע', group: 'investments', liability: false, report: true, hint: 'דוח אחזקות מאתר הבנק או בית ההשקעות' },
  rsu: { label: 'מניות / אופציות מהעבודה', heading: 'מניות ואופציות מהעבודה', group: 'investments', liability: false, hint: 'השווי מופיע באתר של תוכנית המניות (למשל ESOP)' },
  crypto: { label: 'קריפטו', heading: 'קריפטו', group: 'investments', liability: false, hint: 'השווי מופיע באפליקציה של הבורסה או הארנק' },
  real_estate: { label: 'נדל"ן', heading: 'דירות', group: 'property', liability: false, hint: 'מזינים שווי מוערך, כתובת ושכירות' },
  mortgage: { label: 'משכנתא', heading: 'משכנתאות', group: 'property', liability: true, report: true, hint: 'דוח יתרות מאתר הבנק' },
  credit_card: { label: 'כרטיס אשראי', heading: 'כרטיסי אשראי', group: 'cards', liability: true, report: true, hint: 'קובץ Excel של החיובים מאתר חברת האשראי' },
  loan: { label: 'הלוואה', heading: 'הלוואות', group: 'debts', liability: true, report: true, hint: 'דוח יתרות מאתר הבנק' },
  other: { label: 'אחר', heading: 'אחר', group: 'cash', liability: false, hint: '' },
};

/** Display order of kinds in pickers and in the catalog. */
export const KIND_ORDER: AccountKind[] = [
  'bank',
  'savings',
  'child_savings',
  'pension',
  'managers_insurance',
  'insurance',
  'study_fund',
  'provident',
  'investment_provident',
  'investment',
  'rsu',
  'crypto',
  'real_estate',
  'mortgage',
  'credit_card',
  'loan',
  'other',
];

export const GROUPS: { id: AccountGroup; label: string }[] = [
  { id: 'cash', label: 'עו"ש וחסכונות' },
  { id: 'pension', label: 'פנסיה' },
  { id: 'study', label: 'קרן השתלמות' },
  { id: 'provident', label: 'קופות גמל' },
  { id: 'investments', label: 'השקעות' },
  { id: 'property', label: 'נדל"ן ומשכנתאות' },
  { id: 'debts', label: 'התחייבויות' },
  { id: 'cards', label: 'כרטיסי אשראי' },
];

/**
 * A credit card's balance is this month's charges: they are paid from the current account and
 * belong to the cash flow (תזרים), not to what the family owns or owes. So cards count in neither
 * the net worth nor התחייבויות (only loans and mortgages do).
 */
export function inNetWorth(a: { kind: AccountKind }): boolean {
  return KINDS[a.kind].group !== 'cards';
}

/** Kinds that hold long-term savings (fees, returns, deposits). */
export const SAVINGS_KINDS: AccountKind[] = [
  'pension', 'managers_insurance', 'insurance', 'study_fund', 'provident', 'investment_provident', 'child_savings', 'investment',
];

/** Institutions with automatic sync planned (ids match israeli-bank-scrapers). */
export const INSTITUTIONS: { id: string; label: string; kinds: AccountKind[] }[] = [
  { id: 'mizrahi', label: 'מזרחי טפחות', kinds: ['bank', 'savings', 'mortgage', 'loan', 'investment'] },
  { id: 'discount', label: 'דיסקונט', kinds: ['bank', 'savings', 'loan', 'investment'] },
  { id: 'otsarHahayal', label: 'אוצר החייל', kinds: ['bank', 'savings', 'loan', 'investment'] },
  { id: 'max', label: 'מקס', kinds: ['credit_card'] },
  { id: 'isracard', label: 'ישראכרט', kinds: ['credit_card'] },
  { id: 'amex', label: 'אמריקן אקספרס', kinds: ['credit_card'] },
  { id: 'visaCal', label: 'כאל', kinds: ['credit_card'] },
];

export function institutionLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return INSTITUTIONS.find((i) => i.id === id)?.label ?? id;
}
