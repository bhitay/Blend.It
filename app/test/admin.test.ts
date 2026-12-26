import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAdmin, isAdmin, summarizeUsers, type AdminDeps } from '../src/lib/admin';

// A token whose payload says aal1 / aal2 (the server verified it with getUser before this).
const tok = (aal: string) => `x.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.y`;
const ADMIN = { id: 'u-admin', email: 'Owner@Example.com', email_confirmed_at: '2026-01-01T00:00:00Z', factors: [] };
const DEBUG = { id: 'u-debug', email: 'debug@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', factors: [] };

function deps(user: AdminDeps['getUser'] extends (t: string) => Promise<infer U> ? U : never, adminEmail = 'owner@example.com') {
  const calls = { overview: 0 };
  const d: AdminDeps = {
    adminEmail,
    getUser: async () => user,
    loadOverview: async () => {
      calls.overview++;
      return [];
    },
  };
  return { d, calls };
}

test('admin API: a regular user (e.g. the debug user) gets 403 and nothing is read', async () => {
  const { d, calls } = deps(DEBUG);
  assert.deepEqual(await handleAdmin(tok('aal1'), 'me', d), { status: 200, body: { admin: false } });
  assert.deepEqual(await handleAdmin(tok('aal1'), 'users', d), { status: 403, body: { error: 'Admins only.' } });
  assert.equal(calls.overview, 0);
});

test('admin API: no token or a bad token is 401; an unknown action is 400', async () => {
  const { d, calls } = deps(null);
  assert.equal((await handleAdmin(null, 'users', d)).status, 401);
  assert.equal((await handleAdmin(tok('aal1'), 'users', d)).status, 401);
  assert.equal((await handleAdmin(tok('aal1'), 'delete', deps(ADMIN).d)).status, 400);
  assert.equal(calls.overview, 0);
});

test('admin API: the admin gets the overview', async () => {
  const { d, calls } = deps(ADMIN);
  assert.deepEqual(await handleAdmin(tok('aal1'), 'me', d), { status: 200, body: { admin: true } });
  assert.deepEqual(await handleAdmin(tok('aal1'), 'users', d), { status: 200, body: { users: [] } });
  assert.equal(calls.overview, 1);
});

test('admin check: verified email only, 2FA must be passed, no admin email = nobody', () => {
  assert.equal(isAdmin({ ...ADMIN, email_confirmed_at: null }, 'owner@example.com', 'aal1'), false);
  assert.equal(isAdmin({ ...ADMIN, factors: [{ status: 'verified' }] }, 'owner@example.com', 'aal1'), false);
  assert.equal(isAdmin({ ...ADMIN, factors: [{ status: 'verified' }] }, 'owner@example.com', 'aal2'), true);
  assert.equal(isAdmin({ ...ADMIN, factors: [{ status: 'unverified' }] }, 'owner@example.com', 'aal1'), true);
  assert.equal(isAdmin(ADMIN, '', 'aal2'), false);
  assert.equal(isAdmin({ ...ADMIN, email: 'owner@example.com.evil' }, 'owner@example.com', 'aal2'), false);
  assert.equal(isAdmin(null, 'owner@example.com', 'aal2'), false);
});

test('admin overview: counts only, per user, newest first', () => {
  const rows = summarizeUsers(
    [
      { id: 'a', email: 'a@x', created_at: '2026-01-01', last_sign_in_at: '2026-12-01' },
      { id: 'b', email: 'b@x', created_at: '2026-06-01', last_sign_in_at: null },
    ],
    [{ household_id: 'h1', user_id: 'a' }, { household_id: 'h1', user_id: 'b' }, { household_id: 'h2', user_id: 'c' }],
    [{ household_id: 'h1' }, { household_id: 'h1' }, { household_id: 'h2' }],
    [{ created_by: 'a' }, { created_by: 'a' }, { created_by: null }],
  );
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a']);
  assert.deepEqual(rows.find((r) => r.id === 'a'), { id: 'a', email: 'a@x', created_at: '2026-01-01', last_sign_in_at: '2026-12-01', accounts: 2, files: 2 });
  assert.equal(rows.find((r) => r.id === 'b')!.files, 0);
  // Nothing but these fields leaves the server.
  for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ['accounts', 'created_at', 'email', 'files', 'id', 'last_sign_in_at']);
});
