// Email reminders for new reports. Pure (unit-tested); used by the daily job in api/reminders.ts.
//
// Rule: an email on the day a report becomes due, then a weekly reminder while it's still
// missing. When the household asked to be reminded a week or more ahead (Settings → תזכורות),
// also one early email when that time comes. Everything goes into one email, so a member gets
// at most one email a day, and usually one a week.

import { EARLY_EMAIL_MIN_DAYS, type DueItem } from './reportDue';

export const REMIND_EVERY_DAYS = 7;

export type LogRow = { account_id: string; label: string; last_sent_at: string };

/** `early`: not out yet, a heads-up (logged as "early:<label>", so it's sent once). */
export type PlannedItem = { item: DueItem; isNew: boolean; early?: boolean };
export const EARLY_PREFIX = 'early:';

/**
 * Whether to email this member today, and what to list. Only items that are already due count.
 * Sends when something became due since the last email, or the last email about a still-missing
 * report was a week ago or more.
 */
export function planReminder(items: DueItem[], log: LogRow[], today: string): { send: boolean; items: PlannedItem[] } {
  const sent = new Map(log.map((r) => [`${r.account_id}|${r.label}`, r.last_sent_at.slice(0, 10)]));
  const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - REMIND_EVERY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const due = items.filter((i) => i.status === 'due').map((item) => ({ item, isNew: !sent.has(`${item.accountId}|${item.label}`) }));
  const early = items
    .filter((i) => i.status === 'soon' && i.leadDays >= EARLY_EMAIL_MIN_DAYS && !sent.has(`${i.accountId}|${EARLY_PREFIX}${i.label}`))
    .map((item) => ({ item, isNew: true, early: true }));
  const send = early.length > 0 || due.some((p) => p.isNew || sent.get(`${p.item.accountId}|${p.item.label}`)! <= weekAgo);
  return { send, items: [...due, ...early] };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

function guideHtml(l: EmailLine): string {
  const steps = l.steps ?? [];
  if (!steps.length && !l.site) return '';
  const items = steps.map((st, i) => `<div style="font-size:13px;color:#344054;line-height:20px;">${i + 1}. ${escape(st)}</div>`).join('');
  const site = l.site ? `<div style="margin-top:4px;"><a href="${escape(l.site.url)}" style="font-size:13px;font-weight:700;color:#0F6E66;">${escape(l.site.label)} ←</a></div>` : '';
  return `<div style="margin-top:8px;background:#F4F5F7;border-radius:10px;padding:8px 12px;"><div style="font-size:12px;font-weight:700;color:#667085;margin-bottom:2px;">איך מוציאים את הדוח</div>${items}${site}</div>`;
}

export type EmailLine = {
  accountName: string;
  label: string;
  availableFrom: string;
  isNew: boolean;
  /** Not out yet: "יהיה זמין ב-…". */
  early?: boolean;
  url: string;
  /** Short "how to get this report" steps, and the company's site when known (lib/reportGuide.ts). */
  steps?: string[];
  site?: { label: string; url: string } | null;
};

/** The email: subject, HTML (RTL, works in Gmail / Apple Mail) and plain text. No amounts. */
export function buildReminderEmail(lines: EmailLine[], settingsUrl: string, sample = false): { subject: string; html: string; text: string } {
  const n = lines.length;
  if (n === 0) {
    // Only for the "send a sample email" button, when nothing is due right now.
    const msg = 'כרגע אין דוחות שמחכים להעלאה. כשיהיה, יגיע מייל כזה עם קישור להעלאה של כל דוח.';
    return {
      subject: 'BlendIt: מייל לדוגמה',
      html: `<!doctype html><html dir="rtl" lang="he"><body style="font-family:-apple-system,Segoe UI,Arial,sans-serif;background:#F4F5F7;padding:24px 12px;"><div dir="rtl" style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:20px 22px;text-align:right;"><div style="font-size:20px;font-weight:800;color:#14181F;">התזכורות במייל עובדות ✓</div><p style="font-size:15px;color:#344054;">${msg}</p><p style="font-size:12px;color:#98A2B3;">אפשר לכבות אותן ב<a href="${escape(settingsUrl)}" style="color:#0F6E66;">הגדרות</a>.</p></div></body></html>`,
      text: `התזכורות במייל עובדות.\n${msg}\n\nלכיבוי: ${settingsUrl}`,
    };
  }
  const ready = lines.filter((l) => !l.early).length;
  const heading = ready
    ? ready === 1
      ? 'יש דוח חדש להעלאה'
      : `יש ${ready} דוחות חדשים להעלאה`
    : n === 1
      ? 'דוח חדש יוצא בקרוב'
      : `${n} דוחות חדשים יוצאים בקרוב`;
  const subject =
    (sample ? '[לדוגמה] ' : '') +
    (n === 1 ? `BlendIt: ${ready ? 'דוח חדש להעלאה' : 'דוח חדש בקרוב'} – ${lines[0].accountName}` : `BlendIt: ${heading.replace(/^יש /, '')}`);
  const when = (l: EmailLine) => (l.early ? `יהיה זמין ב-${dmy(l.availableFrom)}` : `זמין מאז ${dmy(l.availableFrom)}`);
  const rows = lines
    .map(
      (l) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #E4E7EC;">
          <div style="font-size:16px;font-weight:700;color:#14181F;">${escape(l.accountName)}${
            l.early
              ? ' <span style="font-size:12px;font-weight:700;color:#B54708;background:#FFFAEB;border-radius:999px;padding:2px 8px;">בקרוב</span>'
              : l.isNew
                ? ' <span style="font-size:12px;font-weight:700;color:#B42318;background:#FEF3F2;border-radius:999px;padding:2px 8px;">חדש</span>'
                : ''
          }</div>
          <div style="font-size:14px;color:#667085;margin-top:2px;">${escape(l.label)} · ${when(l)}</div>
          ${guideHtml(l)}
          <div style="margin-top:10px;">
            <a href="${escape(l.url)}" style="display:inline-block;background:#0F6E66;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:9px 16px;border-radius:10px;">העלאת הדוח לאפליקציה</a>
          </div>
        </td>
      </tr>`,
    )
    .join('');
  const html = `<!doctype html>
<html dir="rtl" lang="he"><body style="margin:0;background:#F4F5F7;font-family:-apple-system,Segoe UI,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F5F7;padding:24px 12px;" dir="rtl">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:20px 22px;text-align:right;" dir="rtl">
        <tr><td style="font-size:20px;font-weight:800;color:#14181F;padding-bottom:4px;">${heading}</td></tr>
        <tr><td style="font-size:14px;color:#667085;padding-bottom:8px;">מורידים את הדוח מהאתר של החברה, ואז לוחצים "העלאת הדוח לאפליקציה" ובוחרים את הקובץ.</td></tr>
        ${rows}
        <tr><td style="font-size:12px;color:#98A2B3;padding-top:16px;">קיבלת את המייל כי ביקשת תזכורות על דוחות חדשים. אפשר לכבות אותן, או לשנות כל כמה זמן וכמה זמן מראש, ב<a href="${escape(settingsUrl)}" style="color:#0F6E66;">הגדרות</a>.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  const text = [
    `${heading}:`,
    ...lines.flatMap((l) => [
      '',
      `• ${l.accountName}: ${l.label} (${when(l)})`,
      ...(l.steps ?? []).map((st, i) => `  ${i + 1}. ${st}`),
      ...(l.site ? [`  ${l.site.label}: ${l.site.url}`] : []),
      `  העלאה: ${l.url}`,
    ]),
    '',
    `לכיבוי התזכורות: ${settingsUrl}`,
  ].join('\n');
  return { subject, html, text };
}
