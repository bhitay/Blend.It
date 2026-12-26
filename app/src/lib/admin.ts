// The admin screen (app/admin.tsx, server: api/admin.ts): who signed up, when they last signed in,
// and how many accounts and files each one has. Counts only: no amounts, account names or file names.
//
// Who is the admin is decided on the server only: the signed-in user whose verified email is
// ADMIN_NOTIFY_MAIL (the address that already gets the new-user emails), with two-step verification
// passed if they turned it on. Everyone else gets 403 and nothing is read.

export type AdminCaller = {
  email?: string | null;
  email_confirmed_at?: string | null;
  factors?: { status: string }[] | null;
};

/** The admin: email matches ADMIN_NOTIFY_MAIL (case-insensitive), confirmed, and aal2 if 2FA is on. */
export function isAdmin(user: AdminCaller | null, adminEmail: string, aal: string | null): boolean {
  const want = adminEmail.trim().toLowerCase();
  if (!user || !want || !user.email || !user.email_confirmed_at) return false;
  if (user.email.trim().toLowerCase() !== want) return false;
  const has2fa = (user.factors ?? []).some((f) => f.status === 'verified');
  return !has2fa || aal === 'aal2';
}

/** The "aal" claim of a token that the server already verified (getUser). */
export function aalOf(token: string): string | null {
  try {
    const part = token.split('.')[1] ?? '';
    const json = typeof atob === 'function' ? atob(part.replace(/-/g, '+').replace(/_/g, '/')) : '';
    return (JSON.parse(json) as { aal?: string }).aal ?? null;
  } catch {
    return null;
  }
}

export type AdminUserRow = {
  id: string;
  email: string | null;
  created_at: string;
  /** Latest of: sign-in, session refresh (the app open, 0022), file upload. */
  last_active_at: string | null;
  /** Accounts in the user's household (not archived). */
  accounts: number;
  /** Files the user uploaded (statements and reports). */
  files: number;
};

/** One row per user, newest sign-up first. Inputs are ids only, so nothing else can leak. */
export function summarizeUsers(
  users: { id: string; email?: string | null; created_at: string; last_sign_in_at?: string | null }[],
  members: { household_id: string; user_id: string }[],
  accounts: { household_id: string }[],
  imports: { created_by: string | null; created_at?: string | null }[],
  activity: { user_id: string; last_active_at: string | null }[] = [],
): AdminUserRow[] {
  // last_sign_in_at alone changes only on a fresh sign-in, not when a saved session is refreshed.
  const latest = new Map<string, number>();
  const bump = (id: string | null | undefined, at: string | null | undefined) => {
    const t = at ? Date.parse(at) : NaN;
    if (id && !Number.isNaN(t) && t > (latest.get(id) ?? -Infinity)) latest.set(id, t);
  };
  for (const u of users) bump(u.id, u.last_sign_in_at);
  for (const a of activity) bump(a.user_id, a.last_active_at);
  for (const i of imports) bump(i.created_by, i.created_at);
  const perHousehold = new Map<string, number>();
  for (const a of accounts) perHousehold.set(a.household_id, (perHousehold.get(a.household_id) ?? 0) + 1);
  const perUser = new Map<string, number>();
  for (const i of imports) if (i.created_by) perUser.set(i.created_by, (perUser.get(i.created_by) ?? 0) + 1);
  return users
    .map((u) => ({
      id: u.id,
      email: u.email ?? null,
      created_at: u.created_at,
      last_active_at: latest.has(u.id) ? new Date(latest.get(u.id)!).toISOString() : null,
      accounts: members.filter((m) => m.user_id === u.id).reduce((s, m) => s + (perHousehold.get(m.household_id) ?? 0), 0),
      files: perUser.get(u.id) ?? 0,
    }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export type AdminDeps = {
  adminEmail: string;
  /** Verifies the token with Supabase; null when it isn't valid. */
  getUser: (token: string) => Promise<(AdminCaller & { id: string }) | null>;
  /** Reads the overview (service role). Called only after the caller passed isAdmin. */
  loadOverview: () => Promise<AdminUserRow[]>;
};

/** The whole request, without Vercel or Supabase, so the tests can drive it. */
export async function handleAdmin(token: string | null, action: unknown, deps: AdminDeps): Promise<{ status: number; body: unknown }> {
  if (!token) return { status: 401, body: { error: 'Not signed in.' } };
  const user = await deps.getUser(token);
  if (!user) return { status: 401, body: { error: 'Not signed in.' } };
  const ok = isAdmin(user, deps.adminEmail, aalOf(token));
  if (action === 'me') return { status: 200, body: { admin: ok } };
  if (action !== 'users') return { status: 400, body: { error: 'Unknown action.' } };
  if (!ok) return { status: 403, body: { error: 'Admins only.' } };
  return { status: 200, body: { users: await deps.loadOverview() } };
}
