// Vercel server function: /api/reminders — email reminders for new reports.
//
// GET  – the daily job (Vercel Cron, see vercel.json). Vercel sends "Authorization: Bearer
//        <CRON_SECRET>"; anything else is refused. For every member who turned on email
//        reminders: what's due in their household → an email when a report becomes due,
//        then weekly while it's missing (lib/reminders.ts). reminder_log remembers what was sent.
// POST – "send a sample email" from Settings: the signed-in member only, right now, with
//        what's due in their household. Doesn't touch reminder_log.
//
// Environment (Vercel → Settings → Environment Variables; never in the code or the chat):
//   Sending through Gmail (the default here):
//     GMAIL_USER              – the Gmail address the emails come from
//     GMAIL_APP_PASSWORD      – a Google "app password" for that account (needs 2-Step Verification),
//                               never the account's real password
//   …or through Resend, if the Gmail pair isn't set:
//     RESEND_API_KEY          – Resend API key
//     EMAIL_FROM              – e.g. "BlendIt <reminders@your-domain.co.il>" (a domain verified in Resend)
//   CRON_SECRET               – any long random string; Vercel Cron sends it
//   SUPABASE_SERVICE_ROLE_KEY – Supabase secret key: the daily job reads every opted-in household
//   APP_URL (optional)        – the app's address for the links; default: the production URL
//   ADMIN_NOTIFY_MAIL (optional) – gets an email about every new user (api/signup.ts, and a daily catch-up here)
//
// What goes in an email: account names, which report is missing and links. Never amounts.
// Insurance renewals (migration 0012) go in their own email: a month and a week before the
// renewal date, with the type and company only.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { adminNotifyEmail, admin, appUrl, env, json, missingConfig, missingNames, sameSecret, sendEmail, supabaseUrl, todayInIsrael } from './_mail';
import { buildReminderEmail, EARLY_PREFIX, planReminder, type EmailLine, type LogRow, type PlannedItem } from '../src/lib/reminders';
import type { AccountKind } from '../src/lib/accountKinds';
import { reportGuide } from '../src/lib/reportGuide';
import { reportsDue, type KindFrequencies, type KindLeadDays } from '../src/lib/reportDue';
import { buildSignupEmail, supabaseUsersUrl, usersToNotify, type NewUser } from '../src/lib/signupNotice';
import { buildRenewalEmail, planRenewals, type Policy, type RenewalLogRow } from '../src/lib/insurance';

type Member = { user_id: string; household_id: string };
type AccountRow = { id: string; name: string; kind: string; institution: string | null; archived: boolean; details: { report_frequency?: string | null } | null };

/** What's due in one household, with the account names. */
async function householdDue(db: SupabaseClient, householdId: string, today: string) {
  const [h0, a, i] = await Promise.all([
    db.from('households').select('report_frequencies, report_lead_days').eq('id', householdId).maybeSingle(),
    db.from('accounts').select('id, name, kind, institution, archived, details').eq('household_id', householdId).eq('archived', false),
    db.from('imports').select('account_id, period_end, created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(500),
  ]);
  // Before migration 0020 there's no report_lead_days: the built-in lead times apply.
  const h = h0.error && /report_lead_days/.test(h0.error.message) ? await db.from('households').select('report_frequencies').eq('id', householdId).maybeSingle() : h0;
  for (const r of [h, a, i]) if (r.error) throw new Error(r.error.message);
  const accounts = (a.data ?? []) as AccountRow[];
  const row = (h.data ?? {}) as { report_frequencies?: KindFrequencies; report_lead_days?: KindLeadDays };
  const items = reportsDue(accounts as never, (i.data ?? []) as never, today, row.report_frequencies ?? {}, row.report_lead_days ?? {});
  const byId = new Map(accounts.map((x) => [x.id, x]));
  return { items, byId };
}

function lines(planned: PlannedItem[], byId: Map<string, AccountRow>): EmailLine[] {
  const base = appUrl();
  return planned.map(({ item, isNew, early }) => {
    const account = byId.get(item.accountId);
    const guide = account ? reportGuide(account.kind as AccountKind, account.institution) : null;
    return {
      accountName: account?.name ?? 'חשבון',
      label: item.label,
      availableFrom: item.availableFrom,
      isNew,
      early,
      url: `${base}/upload?accountId=${encodeURIComponent(item.accountId)}`,
      steps: guide?.steps,
      site: guide?.site,
    };
  });
}

async function emailOf(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw new Error(error.message);
  return data.user?.email ?? null;
}

/**
 * Insurance renewals for one household: an email to each opted-in member a month and a week
 * before a renewal. A household that hasn't run migration 0012 yet is skipped quietly.
 */
async function sendRenewals(db: SupabaseClient, householdId: string, list: Member[], today: string) {
  let sent = 0;
  let failed = 0;
  const p = await db.from('insurance_policies').select('id, type, insurer, renewal_date').eq('household_id', householdId).not('renewal_date', 'is', null);
  if (p.error) {
    if (/insurance_policies|schema cache|does not exist/i.test(p.error.message)) return { sent, failed };
    throw new Error(p.error.message);
  }
  const policies = (p.data ?? []) as Pick<Policy, 'id' | 'type' | 'insurer' | 'renewal_date'>[];
  if (!policies.length) return { sent, failed };
  for (const m of list) {
    try {
      const log = await db.from('renewal_log').select('policy_id, renewal_date, stage').eq('user_id', m.user_id);
      if (log.error) throw new Error(log.error.message);
      const plan = planRenewals(policies, (log.data ?? []) as RenewalLogRow[], today);
      if (!plan.length) continue;
      const to = await emailOf(db, m.user_id);
      if (!to) continue;
      await sendEmail(to, buildRenewalEmail(plan, `${appUrl()}/insurance`, `${appUrl()}/settings`));
      // A week reminder also covers the month one (no late "a month before" after it).
      const rows = plan.flatMap((r) => (r.stage === 'week' ? ['month', 'week'] : ['month']).map((stage) => ({ user_id: m.user_id, policy_id: r.policy.id, renewal_date: r.policy.renewal_date, stage })));
      const up = await db.from('renewal_log').upsert(rows, { onConflict: 'user_id,policy_id,renewal_date,stage', ignoreDuplicates: true });
      if (up.error) throw new Error(up.error.message);
      sent++;
    } catch (e) {
      failed++;
      console.error('renewal reminder failed for a member', (e as Error).message);
    }
  }
  return { sent, failed };
}

/**
 * New users the admin wasn't told about yet (e.g. the app's call right after sign-up failed, or
 * someone signed up outside the app): one email with all of them. Skipped quietly without
 * ADMIN_NOTIFY_MAIL or before migration 0015.
 */
async function notifyNewUsers(db: SupabaseClient): Promise<number> {
  const to = adminNotifyEmail();
  if (!to) return 0;
  const notices = await db.from('signup_notices').select('user_id');
  if (notices.error) return 0;
  const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(error.message);
  const fresh = usersToNotify((data.users ?? []) as NewUser[], new Set((notices.data ?? []).map((n) => n.user_id as string)), new Date());
  if (!fresh.length) return 0;
  const claim = await db.from('signup_notices').insert(fresh.map((u) => ({ user_id: u.id })));
  if (claim.error) throw new Error(claim.error.message);
  try {
    await sendEmail(to, buildSignupEmail(fresh, supabaseUsersUrl(env('EXPO_PUBLIC_SUPABASE_URL'))));
  } catch (e) {
    await db.from('signup_notices').delete().in('user_id', fresh.map((u) => u.id));
    throw e;
  }
  return fresh.length;
}

// --- daily job -------------------------------------------------------------------

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) return json(401, { error: 'Unauthorized' });
  const config = missingConfig();
  if (config) return json(500, { error: config });
  const db = admin()!;
  const today = todayInIsrael();

  const { data: members, error } = await db.from('household_members').select('user_id, household_id').eq('email_reminders', true);
  if (error) return json(500, { error: error.message });

  let sent = 0;
  let failed = 0;
  const byHousehold = new Map<string, Member[]>();
  for (const m of (members ?? []) as Member[]) byHousehold.set(m.household_id, [...(byHousehold.get(m.household_id) ?? []), m]);

  for (const [householdId, list] of byHousehold) {
    try {
      const r = await sendRenewals(db, householdId, list, today);
      sent += r.sent;
      failed += r.failed;
    } catch (e) {
      failed += list.length;
      console.error('renewal reminders failed for a household', (e as Error).message);
    }
    try {
      const { items, byId } = await householdDue(db, householdId, today);
      if (!items.some((x) => x.status !== 'ok')) continue;
      for (const m of list) {
        try {
          const log = await db.from('reminder_log').select('account_id, label, last_sent_at').eq('user_id', m.user_id);
          if (log.error) throw new Error(log.error.message);
          const plan = planReminder(items, (log.data ?? []) as LogRow[], today);
          if (!plan.send) continue;
          const to = await emailOf(db, m.user_id);
          if (!to) continue;
          await sendEmail(to, buildReminderEmail(lines(plan.items, byId), `${appUrl()}/settings`));
          const now = new Date().toISOString();
          const up = await db
            .from('reminder_log')
            .upsert(plan.items.map((p) => ({ user_id: m.user_id, account_id: p.item.accountId, label: (p.early ? EARLY_PREFIX : '') + p.item.label, last_sent_at: now })), {
              onConflict: 'user_id,account_id,label',
            });
          if (up.error) throw new Error(up.error.message);
          sent++;
        } catch (e) {
          failed++;
          console.error('reminder failed for a member', (e as Error).message);
        }
      }
    } catch (e) {
      failed += list.length;
      console.error('reminder failed for a household', (e as Error).message);
    }
  }
  let newUsers = 0;
  try {
    newUsers = await notifyNewUsers(db);
  } catch (e) {
    console.error('new-user notice failed', (e as Error).message);
  }
  // Household merges older than 7 days: the backup and the old empty household go (0019).
  let mergesFinished = 0;
  try {
    const r = await db.rpc('finish_old_merges');
    if (r.error) throw new Error(r.error.message);
    mergesFinished = (r.data as number) ?? 0;
  } catch (e) {
    console.error('merge cleanup failed', (e as Error).message);
  }
  // Counts only: no emails or names in the response or the logs.
  return json(200, { today, households: byHousehold.size, sent, failed, newUsers, mergesFinished });
}

// --- sample email from Settings ------------------------------------------------------

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Not signed in.' });
  if (!supabaseUrl() || !env('EXPO_PUBLIC_SUPABASE_KEY')) return json(500, { error: 'Supabase is not configured on the server.' });

  // Who is asking: checked with their own token (also enforces two-step and the daily quota).
  const user = createClient(supabaseUrl()!, process.env.EXPO_PUBLIC_SUPABASE_KEY!.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const quota = await user.rpc('use_api_quota', { daily_limit: 100 });
  if (quota.error) return json(401, { error: 'Not signed in.' });
  if (quota.data === 'not_member') return json(403, { error: 'Only household members can use this.' });
  if (quota.data === 'limit') return json(429, { error: 'הגעתם למכסה היומית. נסו שוב מחר.' });
  const me = await user.auth.getUser(token);
  if (me.error || !me.data.user?.email) return json(401, { error: 'Not signed in.' });
  // Only for a signed-in member: names only (never values), so it's clear what to add in Vercel.
  const missing = missingNames();
  if (missing.length) return json(500, { error: `חסר ב-Vercel (Environment Variables, ואז Redeploy): ${missing.join(', ')}` });

  const db = admin()!;
  const membership = await db.from('household_members').select('household_id').eq('user_id', me.data.user.id).limit(1).maybeSingle();
  if (membership.error || !membership.data) return json(403, { error: 'Only household members can use this.' });

  try {
    const { items, byId } = await householdDue(db, membership.data.household_id, todayInIsrael());
    const planned = items.filter((x) => x.status === 'due').map((item) => ({ item, isNew: true }));
    await sendEmail(me.data.user.email, buildReminderEmail(lines(planned, byId), `${appUrl()}/settings`, true));
    return json(200, { sentTo: me.data.user.email, items: planned.length });
  } catch (e) {
    console.error('sample reminder failed', (e as Error).message);
    // A failed Gmail sign-in is the usual cause; other details stay in the server log.
    const auth = /535|Invalid login|BadCredentials|Username and Password/i.test(String((e as Error).message));
    return json(502, { error: auth ? 'שליחת המייל נכשלה: Gmail דחה את סיסמת האפליקציה (GMAIL_APP_PASSWORD). צריך ליצור חדשה ולעדכן ב-Vercel.' : 'שליחת המייל נכשלה. נסו שוב מאוחר יותר.' });
  }
}
