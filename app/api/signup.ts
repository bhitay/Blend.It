// Vercel server function: POST /api/signup — tells the admin that a new user signed up.
//
// The app calls it right after a new user confirms the code from their email. It's for the
// signed-in caller only, and sends at most one email per user ever (public.signup_notices,
// migration 0015). The daily job (api/reminders.ts) sends the same email for anyone this missed,
// e.g. someone who signed up outside the app.
//
// Environment (Vercel → Settings → Environment Variables):
//   ADMIN_NOTIFY_MAIL – where the email goes (the admin's own address). Not set → nothing is sent.
//   plus the email and Supabase settings listed at the top of api/reminders.ts.

import { createClient } from '@supabase/supabase-js';
import { buildSignupEmail, supabaseUsersUrl } from '../src/lib/signupNotice';
import { adminNotifyEmail, admin, env, json, missingNames, sendEmail, supabaseUrl } from './_mail';

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Not signed in.' });
  const url = supabaseUrl();
  if (!url || !env('EXPO_PUBLIC_SUPABASE_KEY')) return json(500, { error: 'Supabase is not configured on the server.' });

  const me = await createClient(url, env('EXPO_PUBLIC_SUPABASE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }).auth.getUser(token);
  const user = me.data.user;
  if (me.error || !user) return json(401, { error: 'Not signed in.' });

  const to = adminNotifyEmail();
  if (!to || missingNames().length) return json(200, { notified: false });
  const db = admin()!;

  // Claim the notice first: a second call for the same user finds the row and sends nothing.
  const claim = await db.from('signup_notices').insert({ user_id: user.id });
  if (claim.error) return json(200, { notified: false });

  try {
    await sendEmail(to, buildSignupEmail([{ id: user.id, email: user.email ?? null, created_at: user.created_at }], supabaseUsersUrl(env('EXPO_PUBLIC_SUPABASE_URL'))));
    return json(200, { notified: true });
  } catch (e) {
    // Let the daily job try again.
    await db.from('signup_notices').delete().eq('user_id', user.id);
    console.error('signup notice failed', (e as Error).message);
    return json(200, { notified: false });
  }
}
