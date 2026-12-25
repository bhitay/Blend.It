// Shared by the server functions that send email (api/reminders.ts, api/signup.ts):
// the Supabase admin client and sending through Gmail (or Resend). Not a route itself (the "_").
// The settings it reads are listed at the top of api/reminders.ts.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Today's date in Israel (the job runs early in the morning UTC). */
export function todayInIsrael(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

export function appUrl(): string {
  const explicit = process.env.APP_URL?.trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return prod ? `https://${prod}` : '';
}

export function supabaseUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  return url ? new URL(url).origin : null;
}

export function admin(): SupabaseClient | null {
  const url = supabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Constant-time comparison (through hashes, so the lengths don't matter either). */
export function sameSecret(a: string, b: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

export const env = (k: string) => process.env[k]?.trim() ?? '';
/** Where new-user notices go: ADMIN_NOTIFY_MAIL (the name in Vercel), or ADMIN_NOTIFY_EMAIL. Empty → none sent. */
export const adminNotifyEmail = () => env('ADMIN_NOTIFY_MAIL') || env('ADMIN_NOTIFY_EMAIL');
export const useGmail = () => Boolean(env('GMAIL_USER') && env('GMAIL_APP_PASSWORD'));

export function missingNames(): string[] {
  const mail = env('RESEND_API_KEY') && !env('GMAIL_USER') && !env('GMAIL_APP_PASSWORD') ? ['EMAIL_FROM'] : ['GMAIL_USER', 'GMAIL_APP_PASSWORD'];
  return [...mail, 'SUPABASE_SERVICE_ROLE_KEY', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY'].filter((k) => !env(k));
}

export function missingConfig(): string | null {
  const missing = missingNames();
  return missing.length ? `Missing on the server: ${missing.join(', ')}` : null;
}

export type Email = { subject: string; html: string; text: string };

let gmail: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendEmail(to: string, email: Email): Promise<void> {
  if (useGmail()) {
    // Google's SMTP over TLS, signed in with an app password.
    gmail ??= nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: env('GMAIL_USER'), pass: env('GMAIL_APP_PASSWORD').replace(/\s+/g, '') } });
    await gmail.sendMail({ from: { name: 'BlendIt', address: env('GMAIL_USER') }, to, subject: email.subject, html: email.html, text: email.text });
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

