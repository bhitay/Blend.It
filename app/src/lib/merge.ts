// Merging two households (migrations 0016–0017): the words both sides see, and the emails.
// Pure: no I/O, shared by the app and api/merge.ts. Never amounts, only counts.

export const MERGE_WORD = 'מיזוג';
export const MERGE_CODE_MINUTES = 30;
export const UNDO_WORD = 'ביטול';
export const UNDO_DAYS = 7;

/** Until when a merge can be undone (ISO), or null if it can't anymore. */
export function undoUntil(mergedAt: string | null, now: Date = new Date()): string | null {
  if (!mergedAt) return null;
  const until = new Date(new Date(mergedAt).getTime() + UNDO_DAYS * 86400000);
  return until > now ? until.toISOString() : null;
}

export function isUndoWord(text: string): boolean {
  return text.trim() === UNDO_WORD;
}

/** What the server says would move (public.merge_summary). */
export type MergeMoves = {
  accounts: number;
  snapshots: number;
  transactions: number;
  policies: number;
  incomes: number;
  plans: number;
  imports: number;
  joint_accounts: { source: string; target: string }[];
  review_policies: string[];
  review_accounts: string[];
  /** Item by item, type and name only (0018; absent before it ran). */
  items?: unknown;
};

export type MergePreview = {
  household_name: string;
  inviter_name: string | null;
  inviter_email: string | null;
  expires_at: string;
  moves: MergeMoves;
};

export type MergeStatus = 'invited' | 'requested' | 'merged' | 'cancelled' | 'undone';

/** A row of household_merges as the app reads it (no code hash). */
export type MergeRow = {
  id: string;
  target_household_id: string;
  source_household_id: string | null;
  inviter_id: string | null;
  invitee_id: string | null;
  status: MergeStatus;
  code_expires_at: string | null;
  summary: MergeMoves | null;
  created_at: string;
  requested_at: string | null;
  merged_at: string | null;
};

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : `${n} ${many}`;
}

/** "3 חשבונות", "ביטוח אחד"… only what's there. */
export function moveLines(m: MergeMoves): string[] {
  const lines: string[] = [];
  if (m.accounts) lines.push(plural(m.accounts, 'חשבון אחד', 'חשבונות') + (m.snapshots ? ', עם היסטוריית היתרות' : ''));
  if (m.transactions) lines.push(plural(m.transactions, 'תנועה אחת', 'תנועות'));
  if (m.policies) lines.push(plural(m.policies, 'ביטוח אחד', 'ביטוחים'));
  if (m.incomes) lines.push(plural(m.incomes, 'הכנסה קבועה אחת', 'הכנסות קבועות'));
  if (m.plans) lines.push(plural(m.plans, 'תכנית עתידית אחת', 'תכניות עתידיות'));
  if (m.imports) lines.push(plural(m.imports, 'קובץ מיובא אחד', 'קבצים מיובאים'));
  return lines;
}

/** Things to know before confirming (joint accounts, look-alike policies, two homes). */
export function reviewLines(m: MergeMoves): string[] {
  const lines: string[] = [];
  const joint = m.joint_accounts?.length ?? 0;
  const policies = m.review_policies?.length ?? 0;
  const homes = m.review_accounts?.length ?? 0;
  if (joint) lines.push(`${plural(joint, 'חשבון אחד מופיע', 'חשבונות מופיעים')} אצל שניכם (אותו מספר חשבון), ויהיו חשבון משותף אחד בלי כפילויות.`);
  if (policies) lines.push(`${plural(policies, 'ביטוח אחד נראה', 'ביטוחים נראים')} כפול. הם לא יימחקו: יסומנו לבדיקה, ותחליטו מה להשאיר.`);
  if (homes) lines.push(`יש נכס או משכנתא אצל שניכם. אם זה אותו נכס, כדאי למחוק אחד אחרי המיזוג כדי שלא ייספר פעמיים.`);
  return lines;
}

export function isMergeWord(text: string): boolean {
  return text.trim() === MERGE_WORD;
}

/** Hebrew for the server's merge errors. */
export function mergeError(message: string): string {
  const m = message ?? '';
  if (/invalid merge code/i.test(m)) return 'הקוד לא תקין, פג תוקפו, או שכבר השתמשו בו. בקשו קוד חדש.';
  if (/sign in again/i.test(m)) return 'צריך להזין שוב את הסיסמה כדי לאשר.';
  if (/confirmation word/i.test(m)) return `צריך להקליד את המילה "${MERGE_WORD}".`;
  if (/too many merge/i.test(m)) return 'יותר מדי ניסיונות היום. נסו שוב מחר.';
  if (/only the sole owner/i.test(m)) return 'רק מי שמנהל לבד את משק הבית שלו יכול להזמין למיזוג.';
  if (/only the inviting owner/i.test(m)) return 'רק מי שהזמין יכול לאשר את המיזוג.';
  if (/not waiting|expired/i.test(m)) return 'הבקשה כבר לא בתוקף. אפשר להתחיל מחדש.';
  if (/households changed/i.test(m)) return 'משהו השתנה במשקי הבית מאז הבקשה. התחילו מחדש.';
  if (/would be lost|merge check failed/i.test(m)) return 'המיזוג נעצר כדי לא לאבד נתונים. שום דבר לא השתנה. כתבו לנו.';
  if (/not your merge/i.test(m)) return 'אין לך הרשאה לבקשה הזו.';
  if (/type the word/i.test(m)) return `צריך להקליד את המילה "${UNDO_WORD}".`;
  if (/undo window has passed/i.test(m)) return `עברו ${UNDO_DAYS} ימים מהמיזוג, ואי אפשר כבר לבטל אותו.`;
  if (/cannot be undone|backup for this merge is gone/i.test(m)) return 'אי אפשר לבטל את המיזוג הזה.';
  if (/only the two sides/i.test(m)) return 'רק שני הצדדים של המיזוג יכולים לבטל אותו.';
  if (/changed since the merge/i.test(m)) return 'משהו השתנה במשקי הבית מאז המיזוג, ואי אפשר לבטל אותו אוטומטית. כתבו לנו.';
  if (/undo check failed/i.test(m)) return 'הביטול נעצר כדי לא לאבד נתונים. שום דבר לא השתנה. כתבו לנו.';
  return m || 'משהו השתבש. נסו שוב.';
}

// --- emails (api/merge.ts) ---------------------------------------------------------

export type MergeEmail = { subject: string; html: string; text: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function render(title: string, paragraphs: string[], appUrl: string): MergeEmail {
  const text = [title, '', ...paragraphs, ...(appUrl ? ['', appUrl] : [])].join('\n');
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
<h2 style="margin:0 0 12px">${esc(title)}</h2>
${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n')}
${appUrl ? `<p><a href="${esc(appUrl)}">פתיחת BlendIt</a></p>` : ''}
</div>`;
  return { subject: `BlendIt: ${title}`, html, text };
}

/** To the inviter: someone entered the code and confirmed; it waits for you. */
export function requestedEmail(inviteeEmail: string, moves: MergeMoves, appUrl: string): MergeEmail {
  const what = moveLines(moves);
  return render('בקשה למזג משקי בית', [
    `${inviteeEmail} הזין/ה את קוד המיזוג שיצרת ואישר/ה את המיזוג.`,
    what.length ? `מה יעבור למשק הבית שלך: ${what.join(', ')}.` : 'במשק הבית שלו/ה אין עדיין נתונים.',
    'כדי שהמיזוג יקרה, צריך לאשר באפליקציה: תפריט ← הגדרות ← משק הבית. הבקשה בתוקף 24 שעות.',
    'אם לא יצרת קוד מיזוג, אפשר לדחות את הבקשה באותו מסך.',
  ], appUrl);
}

/** To both: it happened. */
export function mergedEmail(role: 'inviter' | 'invitee', householdName: string, otherEmail: string, appUrl: string): MergeEmail {
  return render('משקי הבית מוזגו', [
    role === 'inviter'
      ? `${otherEmail} הצטרף/ה למשק הבית "${householdName}", וכל הנתונים שלו/ה עברו אליו. את/ה נשאר/ת המנהל/ת.`
      : `משק הבית שלך מוזג לתוך "${householdName}" של ${otherEmail}. כל הנתונים שלך עברו לשם, ושניכם רואים אותם.`,
    `לפני המיזוג נשמר גיבוי מלא. כל אחד מכם יכול לבטל את המיזוג בתוך ${UNDO_DAYS} ימים: תפריט ← הגדרות ← משק הבית.`,
    'אם לא אישרת את המיזוג, השיבו למייל הזה מיד.',
  ], appUrl);
}

/** To both: the merge was undone. */
export function undoneEmail(role: 'inviter' | 'invitee', householdName: string, otherEmail: string, appUrl: string): MergeEmail {
  return render('המיזוג בוטל', [
    role === 'inviter'
      ? `המיזוג עם ${otherEmail} בוטל. הנתונים שלו/ה חזרו למשק הבית הנפרד שלו/ה, ו"${householdName}" חזר להיות כמו לפני המיזוג.`
      : `המיזוג עם "${householdName}" של ${otherEmail} בוטל. משק הבית שלך חזר, עם כל הנתונים שלך.`,
    'מה שנוסף למשק הבית המשותף אחרי המיזוג נשאר שם.',
    'אם לא ביקשת לבטל, השיבו למייל הזה מיד.',
  ], appUrl);
}

/** To the admin (ADMIN_NOTIFY_MAIL): a merge happened. Emails only. */
export function adminMergedEmail(inviterEmail: string, inviteeEmail: string, appUrl: string, undone = false): MergeEmail {
  return undone
    ? render('בוטל מיזוג משקי בית', [`המיזוג של ${inviteeEmail} לתוך משק הבית של ${inviterEmail} בוטל.`], appUrl)
    : render('בוצע מיזוג משקי בית', [`${inviteeEmail} מוזג/ה לתוך משק הבית של ${inviterEmail}.`], appUrl);
}
