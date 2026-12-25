import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSignupEmail, supabaseUsersUrl, usersToNotify, type NewUser } from '../src/lib/signupNotice';

const now = new Date('2026-12-25T10:00:00Z');
const u = (id: string, created_at: string, confirmed = true): NewUser => ({ id, email: `${id}@example.com`, created_at, email_confirmed_at: confirmed ? created_at : null });

test('only confirmed, recent users nobody was told about', () => {
  const list = [u('new', '2026-12-25T08:00:00Z'), u('told', '2026-12-25T08:00:00Z'), u('old', '2026-12-01T08:00:00Z'), u('unconfirmed', '2026-12-25T09:00:00Z', false)];
  assert.deepEqual(usersToNotify(list, new Set(['told']), now).map((x) => x.id), ['new']);
});

test('the email names the new user and nothing about money; HTML is escaped', () => {
  const e = buildSignupEmail([{ id: 'x', email: 'a<b>@example.com', created_at: '2026-12-25T08:00:00Z' }], 'https://supabase.com/dashboard/project/abc/auth/users');
  assert.equal(e.subject, 'BlendIt: נרשם משתמש חדש');
  assert.ok(e.text.includes('a<b>@example.com'));
  assert.ok(e.html.includes('a&lt;b&gt;@example.com') && !e.html.includes('a<b>'));
  assert.ok(!/₪|\d{4,}\s?₪/.test(e.text));
  assert.equal(buildSignupEmail([u('a', '2026-12-25T08:00:00Z'), u('b', '2026-12-25T08:00:00Z')], '').subject, 'BlendIt: נרשמו 2 משתמשים חדשים');
});

test('dashboard link from the project URL', () => {
  assert.equal(supabaseUsersUrl('https://abcd1234.supabase.co'), 'https://supabase.com/dashboard/project/abcd1234/auth/users');
  assert.equal(supabaseUsersUrl(undefined), 'https://supabase.com/dashboard');
});
