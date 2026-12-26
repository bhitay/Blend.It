// A report's free-text points: which icon fits each one, and where its figures are (shown in bold).

export type HighlightIcon =
  | 'cash-outline'
  | 'shield-checkmark-outline'
  | 'calendar-outline'
  | 'trending-up-outline'
  | 'arrow-down-circle-outline'
  | 'document-text-outline';

/** An icon by subject, from the wording of the point. */
export function highlightIcon(text: string): HighlightIcon {
  if (/דמי ניהול|עמל/.test(text)) return 'cash-outline';
  if (/ביטוח|נכות|מוות|שארים|אובדן/.test(text)) return 'shield-checkmark-outline';
  if (/קצבה|פרישה|גיל|צפוי/.test(text)) return 'calendar-outline';
  if (/תשואה|רווח/.test(text)) return 'trending-up-outline';
  if (/הפקד/.test(text)) return 'arrow-down-circle-outline';
  return 'document-text-outline';
}

// Figures: "2,683 ₪", "₪2,683", "6.00%", "8,305 ש"ח".
const FIGURE = /(₪\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:%|₪|ש"ח|שקל(?:ים)?))/;

/** Split a point into plain text and figures (figures are shown in bold). */
export function splitFigures(text: string): { text: string; figure: boolean }[] {
  return text
    .split(new RegExp(FIGURE.source, 'g'))
    .filter((p) => p !== '')
    .map((p) => ({ text: p, figure: FIGURE.test(p) && p.match(FIGURE)![0] === p }));
}
