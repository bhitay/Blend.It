// Where to get each kind of report: a few short steps and, when known, the company's site.
// Used in the reminder email. Menu names differ between companies, so the steps stay general.

import { institutionLabel, type AccountKind } from './accountKinds';

export type ReportGuide = { steps: string[]; site: { label: string; url: string } | null };

/** Official sites of the institutions in the app's list. */
const SITES: Record<string, string> = {
  mizrahi: 'https://www.mizrahi-tefahot.co.il',
  discount: 'https://www.discountbank.co.il',
  otsarHahayal: 'https://www.bankotsar.co.il',
  max: 'https://www.max.co.il',
  isracard: 'https://www.isracard.co.il',
  amex: 'https://www.americanexpress.co.il',
  visaCal: 'https://www.cal-online.co.il',
};

const HAR_HAKESEF = { label: 'הר הכסף', url: 'https://www.harhakesef.gov.il' };

const STEPS: Partial<Record<AccountKind, string[]>> = {
  bank: ['נכנסים לאתר הבנק', 'עו"ש ← תנועות בחשבון, ובוחרים את החודש', 'ייצוא ל-Excel'],
  credit_card: ['נכנסים לאתר חברת האשראי', 'פירוט חיובים, ובוחרים את החודש', 'ייצוא ל-Excel'],
  pension: ['נכנסים לאזור האישי באתר הקרן', 'דוחות ← הדוח הרבעוני או השנתי', 'הורדה כ-PDF'],
  study_fund: ['נכנסים לאזור האישי באתר הקרן', 'דוחות ← הדוח הרבעוני', 'הורדה כ-PDF'],
  provident: ['נכנסים לאזור האישי באתר הקופה', 'דוחות ← הדוח הרבעוני', 'הורדה כ-PDF'],
  investment_provident: ['נכנסים לאזור האישי באתר הקופה', 'דוחות ← הדוח הרבעוני', 'הורדה כ-PDF'],
  managers_insurance: ['נכנסים לאזור האישי באתר חברת הביטוח', 'דוחות ← הדוח השנתי', 'הורדה כ-PDF'],
  insurance: ['נכנסים לאזור האישי באתר חברת הביטוח', 'דוחות ← הדוח השנתי', 'הורדה כ-PDF'],
  child_savings: ['נכנסים לאזור האישי באתר הגוף שמנהל את החיסכון (או בביטוח לאומי)', 'הדוח השנתי או דוח יתרה', 'הורדה כ-PDF'],
  investment: ['נכנסים לאתר הבנק או בית ההשקעות', 'ניירות ערך ← דוח אחזקות (תיק)', 'הורדה כ-PDF או Excel'],
  mortgage: ['נכנסים לאתר הבנק', 'משכנתאות ← דוח יתרות לסילוק (או הדוח השנתי)', 'הורדה כ-PDF'],
  loan: ['נכנסים לאתר הבנק', 'הלוואות ← פירוט ויתרות', 'הורדה כ-PDF'],
};

export function reportGuide(kind: AccountKind, institution: string | null | undefined): ReportGuide {
  const steps = STEPS[kind] ?? [];
  const url = institution ? SITES[institution] : undefined;
  if (url) return { steps, site: { label: `לאתר ${institutionLabel(institution)}`, url } };
  // Pension, study fund and provident funds: Har HaKesef (Ministry of Finance) links to every fund you have.
  if (kind === 'pension' || kind === 'study_fund' || kind === 'provident') {
    return { steps: [...steps, 'לא זוכרים באיזו קרן? בהר הכסף רואים את כל הקרנות שלכם'], site: HAR_HAKESEF };
  }
  return { steps, site: null };
}
