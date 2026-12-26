// Vercel server function: POST /api/admin — the admin screen's data (src/lib/admin.ts).
//
//   { action: 'me' }    → { admin: true | false }: whether to show "ניהול" in the menu.
//   { action: 'users' } → every user: email, sign-up date, last activity, number of accounts and files.
//                         Anyone but the admin gets 403, and nothing is read.
//
// The admin is the signed-in user whose verified email is ADMIN_NOTIFY_MAIL (Vercel settings),
// with two-step verification passed if it's on. Reads with SUPABASE_SERVICE_ROLE_KEY, ids and
// dates only: no amounts, account names, file names or anything from the files.

import { createClient } from '@supabase/supabase-js';
import { handleAdmin, summarizeUsers } from '../src/lib/admin';
import { admin, adminNotifyEmail, env, json, supabaseUrl } from './_mail';

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
  const url = supabaseUrl();
  const db = admin();
  if (!url || !env('EXPO_PUBLIC_SUPABASE_KEY') || !db) return json(500, { error: 'Supabase is not configured on the server.' });
  let action: unknown = null;
  try {
    action = ((await request.json()) as { action?: unknown }).action;
  } catch {
    return json(400, { error: 'Bad request.' });
  }

  const anon = createClient(url, env('EXPO_PUBLIC_SUPABASE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await handleAdmin(token, action, {
    adminEmail: adminNotifyEmail(),
    getUser: async (t) => {
      const { data, error } = await anon.auth.getUser(t);
      return error || !data.user ? null : data.user;
    },
    loadOverview: async () => {
      const users: { id: string; email?: string | null; created_at: string; last_sign_in_at?: string | null }[] = [];
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        users.push(...data.users);
        if (data.users.length < 1000) break;
      }
      const [members, accounts, imports, activity] = await Promise.all([
        db.from('household_members').select('household_id, user_id'),
        db.from('accounts').select('household_id').eq('archived', false),
        db.from('imports').select('created_by, created_at'),
        // Session refresh times (migration 0022, service role only). Before the migration: skipped.
        db.rpc('admin_last_activity'),
      ]);
      const err = members.error ?? accounts.error ?? imports.error;
      if (err) throw err;
      if (activity.error) console.warn('admin_last_activity unavailable', activity.error.message);
      return summarizeUsers(users, members.data ?? [], accounts.data ?? [], imports.data ?? [], activity.error ? [] : activity.data ?? []);
    },
  }).catch((e: Error) => {
    console.error('admin overview failed', e.message);
    return { status: 500, body: { error: 'Could not load.' } };
  });
  return json(result.status, result.body);
}
