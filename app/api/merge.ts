// Vercel server function: POST /api/merge — the emails of a household merge (migrations 0016–0017).
//
// Body: { merge_id, event }. The merge itself happens in the database (request_merge /
// confirm_merge); the app calls this right after, and it only sends emails:
//   event "requested" (caller = the invitee, status requested) → the inviter: a request waits for you.
//   event "merged"    (caller = the inviter, status merged)    → both, and the admin.
//   event "undone"    (caller = either side, status undone)    → both, and the admin.
// Each email goes out once (claim_merge_notice), however often it's called. No amounts in them.
//
// Environment: the email and Supabase settings at the top of api/reminders.ts; ADMIN_NOTIFY_MAIL (optional).

import { createClient } from '@supabase/supabase-js';
import { adminMergedEmail, mergedEmail, requestedEmail, undoneEmail, type MergeMoves } from '../src/lib/merge';
import { adminNotifyEmail, admin, appUrl, env, json, missingNames, sendEmail, supabaseUrl } from './_mail';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Not signed in.' });
  const url = supabaseUrl();
  if (!url || !env('EXPO_PUBLIC_SUPABASE_KEY')) return json(500, { error: 'Supabase is not configured on the server.' });
  const body = (await request.json().catch(() => null)) as { merge_id?: unknown; event?: unknown } | null;
  const mergeId = typeof body?.merge_id === 'string' && UUID.test(body.merge_id) ? body.merge_id : null;
  const event = body?.event === 'requested' || body?.event === 'merged' || body?.event === 'undone' ? body.event : null;
  if (!mergeId || !event) return json(400, { error: 'Bad request.' });

  const me = await createClient(url, env('EXPO_PUBLIC_SUPABASE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }).auth.getUser(token);
  const user = me.data.user;
  if (me.error || !user) return json(401, { error: 'Not signed in.' });
  if (missingNames().length) return json(200, { sent: 0 });
  const db = admin()!;

  const { data: m } = await db
    .from('household_merges')
    .select('id, status, inviter_id, invitee_id, target_household_id, summary')
    .eq('id', mergeId)
    .maybeSingle();
  // Only the right person, at the right moment: anything else looks the same as "nothing to send".
  const allowed =
    m &&
    ((event === 'requested' && m.status === 'requested' && m.invitee_id === user.id) ||
      (event === 'merged' && m.status === 'merged' && m.inviter_id === user.id) ||
      (event === 'undone' && m.status === 'undone' && (m.inviter_id === user.id || m.invitee_id === user.id)));
  if (!allowed || !m.inviter_id || !m.invitee_id) return json(200, { sent: 0 });

  const claimed = await db.rpc('claim_merge_notice', { mid: mergeId, event });
  if (claimed.error || claimed.data !== true) return json(200, { sent: 0 });

  try {
    const [inviter, invitee, household] = await Promise.all([
      db.auth.admin.getUserById(m.inviter_id),
      db.auth.admin.getUserById(m.invitee_id),
      db.from('households').select('name').eq('id', m.target_household_id).maybeSingle(),
    ]);
    const inviterEmail = inviter.data.user?.email ?? '';
    const inviteeEmail = invitee.data.user?.email ?? '';
    const link = appUrl();
    let sent = 0;
    if (event === 'requested') {
      if (inviterEmail) {
        await sendEmail(inviterEmail, requestedEmail(inviteeEmail, m.summary as MergeMoves, link));
        sent++;
      }
    } else {
      const name = household.data?.name ?? '';
      const build = event === 'undone' ? undoneEmail : mergedEmail;
      if (inviterEmail) {
        await sendEmail(inviterEmail, build('inviter', name, inviteeEmail, link));
        sent++;
      }
      if (inviteeEmail) {
        await sendEmail(inviteeEmail, build('invitee', name, inviterEmail, link));
        sent++;
      }
      const adminTo = adminNotifyEmail();
      if (adminTo) await sendEmail(adminTo, adminMergedEmail(inviterEmail, inviteeEmail, link, event === 'undone')).catch(() => {});
    }
    return json(200, { sent });
  } catch (e) {
    await db.rpc('release_merge_notice', { mid: mergeId, event });
    console.error('merge email failed', (e as Error).message);
    return json(200, { sent: 0 });
  }
}
