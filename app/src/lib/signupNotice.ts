// The admin's email about new users (api/signup.ts right after sign-up, and the daily catch-up in
// api/reminders.ts). Pure (unit-tested). It holds the new user's email address and when they signed
// up, nothing else: the admin can't see anyone's finances, and neither can this email.

export type NewUser = { id: string; email: string | null; created_at: string; email_confirmed_at?: string | null };

/** How far back the daily job looks for users nobody was told about. */
export const CATCH_UP_DAYS = 3;

/** Confirmed users from the last few days that the admin wasn't told about yet. */
export function usersToNotify(users: NewUser[], notified: Set<string>, now: Date): NewUser[] {
  const since = now.getTime() - CATCH_UP_DAYS * 86_400_000;
  return users.filter((u) => !notified.has(u.id) && u.email_confirmed_at && Date.parse(u.created_at) >= since);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function when(iso: string): string {
  return new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}

export function buildSignupEmail(users: NewUser[], supabaseUsersUrl: string): { subject: string; html: string; text: string } {
  const subject = users.length === 1 ? 'BlendIt: נרשם משתמש חדש' : `BlendIt: נרשמו ${users.length} משתמשים חדשים`;
  const rows = users.map((u) => ({ email: u.email ?? '(בלי אימייל)', at: when(u.created_at) }));
  const note = 'משתמש חדש מקבל משק בית ריק משלו, ולא רואה שום נתון של משפחה אחרת. אם לא מכירים אותו, אפשר למחוק אותו ב-Supabase.';
  const text = [subject, '', ...rows.map((r) => `${r.email} · ${r.at}`), '', note, supabaseUsersUrl].join('\n');
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
<p><b>${escapeHtml(subject)}</b></p>
<ul>${rows.map((r) => `<li>${escapeHtml(r.email)} · ${escapeHtml(r.at)}</li>`).join('')}</ul>
<p style="color:#555">${escapeHtml(note)}</p>
${supabaseUsersUrl ? `<p><a href="${escapeHtml(supabaseUsersUrl)}">המשתמשים ב-Supabase</a></p>` : ''}
</div>`;
  return { subject, html, text };
}

/** The dashboard's user list for the project (from the Supabase URL, e.g. https://abcd.supabase.co). */
export function supabaseUsersUrl(supabaseUrl: string | undefined): string {
  const ref = supabaseUrl?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}/auth/users` : 'https://supabase.com/dashboard';
}
