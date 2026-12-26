// Browser smoke test of the built web app, against a mocked Supabase and a mocked /api.
// Walks the main screens and fails on any page error or Content-Security-Policy violation.
// Not part of `npm test` (it needs Playwright and a build):
//
//   EXPO_PUBLIC_SUPABASE_URL=https://mock.supabase.co EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_x npm run build:web
//   node e2e/serve.mjs 8081 &
//   node e2e/smoke.mjs [http://localhost:8081] [screenshots-dir]
//
// The mock Supabase host must match the CSP's connect-src (https://*.supabase.co).

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const XLSX = require('xlsx');

const BASE = process.argv[2] ?? 'http://localhost:8081';
const SHOTS = process.argv[3] ?? join(tmpdir(), 'blendit-smoke');
mkdirSync(SHOTS, { recursive: true });

// --- mock data --------------------------------------------------------------------
const UID = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const HID = '99999999-9999-9999-9999-999999999999';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: UID, aud: 'authenticated', role: 'authenticated', aal: 'aal1', amr: [{ method: 'password', timestamp: 1 }], exp: Math.floor(Date.now() / 1000) + 3600, session_id: 's1' })}.sig`;
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'me@example.com', factors: [], app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const household = { id: HID, name: 'הבית שלנו', invite_code: 'X', invite_open: false, invite_expires_at: null, max_members: 2, hidden_kinds: [], report_frequencies: {} };
const members = [
  { user_id: UID, display_name: 'איתי', role: 'owner', color: null, email_reminders: false },
  { user_id: U2, display_name: 'חלי', role: 'member', color: '#DB2777', email_reminders: false },
];
const base = { household_id: HID, currency: 'ILS', source: 'import', external_id: null, archived: false, created_at: '2026-01-01T00:00:00Z' };
const accounts = [
  { ...base, id: 'a-pension', kind: 'pension', institution: 'הראל', name: 'פנסיה הראל', owner_user_id: UID, is_liability: false, balance: 90000, signed_balance: 90000, balance_as_of: '2026-11-30', details: { fee_balance_pct: 0.2, return_12m_pct: 9.1 } },
  { ...base, id: 'a-bank', kind: 'bank', institution: 'mizrahi', name: 'עו"ש מזרחי', owner_user_id: null, is_liability: false, balance: 20000, signed_balance: 20000, balance_as_of: '2026-12-15', details: null },
  { ...base, id: 'a-mortgage', kind: 'mortgage', institution: 'mizrahi', name: 'משכנתא', owner_user_id: null, is_liability: true, balance: 500000, signed_balance: -500000, balance_as_of: '2026-11-01', details: { monthly_payment: 3900, tracks: [] } },
];
const months = ['2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31', '2026-11-30'];
const snapshots = months.flatMap((d, k) => [
  { account_id: 'a-pension', as_of: d, balance: 84000 + k * 1200 },
  { account_id: 'a-bank', as_of: d, balance: 15000 + k * 900 },
]);
const imports = [
  { id: 'i1', account_id: 'a-bank', kind: 'transactions', file_name: 'bank.xlsx', report_type: 'bank', period_start: '2026-11-01', period_end: '2026-11-30', rows: 12, new_rows: 12, created_at: '2026-12-02T10:00:00Z' },
  { id: 'i2', account_id: 'a-pension', kind: 'report', file_name: 'pension.pdf', report_type: 'pension', period_start: null, period_end: '2026-09-30', rows: 0, new_rows: 0, created_at: '2026-11-20T10:00:00Z' },
];
const transactions = Array.from({ length: 14 }, (_, i) => ({
  id: `t${i}`, account_id: 'a-bank', household_id: HID, date: `2026-11-${String(i + 1).padStart(2, '0')}`, description: i % 2 ? 'שופרסל' : 'משכורת', amount: i % 2 ? -350 : 9000,
  category: i % 2 ? 'מזון וסופר' : 'משכורת', is_fixed: false, is_transfer: false, import_id: 'i1', created_at: '2026-12-02T10:00:00Z',
}));
const advice = {
  title: 'תמונת מצב', summary: 'סיכום קצר', figures: [{ label: 'יתרה', value: '90,000 ₪' }],
  findings: [
    { level: 'warn', title: 'לשיפור', points: ['נקודה'], action: 'פעולה' },
    { level: 'good', title: 'טוב', points: ['נקודה'], action: null },
    { level: 'info', title: 'כדאי לדעת', points: ['נקודה'], action: null },
  ],
};

const policies = [];
const incomes = [];
const plans = [];
let saves = []; // writes that save an upload (account, transactions)
let policyWrites = '';
let householdReads = 0; // GET /households, to catch a refresh loop
let restCalls = 0; // every database call, to catch any screen that keeps reloading
const HAR = [
  ['פירוט הביטוחים שלך'],
  ['תעודת זהות', 'ענף ראשי', 'ענף (משני)', 'סוג מוצר', 'חברה', 'תקופת ביטוח', 'פרטים נוספים', 'פרמיה בש"ח', 'סוג פרמיה', 'מספר פוליסה', 'סיווג תכנית'],
  ['012345678', 'ביטוח בריאות', 'ניתוחים', 'פוליסת בריאות', 'הראל חברה לביטוח בע"מ', '01/03/2020 - 28/02/2080', '', '125.40', 'חודשית', '99887766', 'פרט'],
  ['012345678', 'ביטוח בריאות', 'ניתוחים', 'פוליסת בריאות', 'מגדל חברה לביטוח בע"מ', '01/06/2022 - 31/05/2082', '', '98', 'חודשית', '55443322', 'פרט'],
  ['087654321', 'ביטוח כללי', 'דירה', 'מבנה ותכולה', 'כלל חברה לביטוח בע"מ', '15/01/2027 - 14/01/2028', '', '1,320', 'שנתית', '77665544', 'פרט'],
];

// --- run ----------------------------------------------------------------------------
const problems = [];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on('console', (m) => {
  const t = m.text();
  if (/Content Security Policy|Refused to/i.test(t)) problems.push(`CSP: ${t.slice(0, 300)}`);
});

let tableRows = null;
/** When set, the AI "maps" the card file (to test the confirm card); otherwise mapping fails. */
let cardMapping = null;
/** When set, the products the AI "finds" in a PDF report. */
let docProducts = null;
/** PATCHes to accounts: [id, body]. */
const accountPatches = [];
await page.route('**/api/analyze', (route) => {
  const body = route.request().postDataJSON();
  if (body.task === 'table') tableRows = body.rows;
  const out = body.task === 'categorize' ? { items: [] } : body.task === 'advise' ? advice : body.task === 'table' ? cardMapping : { products: docProducts ?? [] };
  if (!out) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'not mocked' }) });
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
});
await page.route('**/api/reminders', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sentTo: 'me@example.com', items: 0 }) }));

/** Household merge mocks (migrations 0016–0017). */
const merge = {
  open: null,
  last: null,
  calls: [],
  notices: [],
  preview: {
    household_name: 'הבית של דנה',
    inviter_name: 'דנה',
    inviter_email: 'dana@example.com',
    expires_at: '2026-12-31T00:00:00Z',
    moves: { accounts: 3, snapshots: 5, transactions: 40, policies: 2, incomes: 1, plans: 0, imports: 1, joint_accounts: [{ source: 'x', target: 'y' }], review_policies: ['p1'], review_accounts: [],
      items: {
        accounts: [
          { id: 'x', kind: 'bank', name: 'עו"ש לאומי' },
          { id: 'k1', kind: 'study_fund', name: 'קרן השתלמות טסט 2' },
          { id: 'k2', kind: 'pension', name: 'פנסיה מגדל' },
        ],
        policies: [
          { id: 'p1', type: 'health', insurer: 'הראל', product: 'בריאות פלוס' },
          { id: 'p2', type: 'life', insurer: 'מנורה', product: null },
        ],
        incomes: [{ id: 'i1', type: 'salary', label: 'משכורת דנה' }],
        plans: [],
      } },
  },
};
// The admin endpoint: the server decides; by default this user is not the admin.
const adminApi = { isAdmin: false, calls: [] };
await page.route('**/api/admin', (route) => {
  const { action } = route.request().postDataJSON();
  adminApi.calls.push(action);
  if (action === 'me') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ admin: adminApi.isAdmin }) });
  if (!adminApi.isAdmin) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Admins only.' }) });
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ users: [
    { id: 'u1', email: 'itay@test.invalid', created_at: '2026-01-05T10:00:00Z', last_active_at: '2026-12-20T08:00:00Z', accounts: 7, files: 12 },
    { id: 'u2', email: 'new@test.invalid', created_at: '2026-12-24T10:00:00Z', last_active_at: null, accounts: 0, files: 0 },
  ] }) });
});
await page.route('**/api/merge', (route) => {
  merge.notices.push(route.request().postDataJSON());
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sent: 1 }) });
});

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
await page.route('https://mock.supabase.co/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const p = url.pathname;
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] ?? '');
  const json = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(x) });
  const rows = (list) => {
    if (!one) return json(list);
    return list.length ? json(list[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406);
  };
  const eq = (k) => url.searchParams.get(k)?.replace(/^eq\./, '');
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (p.startsWith('/rest/v1/')) restCalls++;
  if (p === '/auth/v1/token') return json({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user });
  if (p === '/auth/v1/user') return json(user);
  if (p.startsWith('/auth/v1/')) return json({});
  if (p === '/rest/v1/household_members') {
    if (req.method() !== 'GET') return json([]);
    return json((url.searchParams.get('select') ?? '').includes('households') ? [{ households: household }] : members);
  }
  if (p === '/rest/v1/households') {
    if (req.method() === 'GET') householdReads++;
    if (req.method() === 'PATCH') Object.assign(household, req.postDataJSON());
    return rows([household]);
  }
  if (p === '/rest/v1/account_balances') return rows(eq('id') ? accounts.filter((a) => a.id === eq('id')) : accounts);
  if (p === '/rest/v1/balance_snapshots') return rows(eq('account_id') ? snapshots.filter((s) => s.account_id === eq('account_id')) : snapshots);
  if (p === '/rest/v1/imports') return rows(req.method() === 'GET' ? imports : []);
  if (p === '/rest/v1/transactions') return rows(transactions.filter((t) => !eq('account_id') || t.account_id === eq('account_id')));
  if (p === '/rest/v1/account_insights') return rows([]);
  if (p === '/rest/v1/insurance_policies') {
    if (req.method() === 'POST') {
      policyWrites += req.postData() ?? '';
      for (const r of [req.postDataJSON()].flat()) policies.push({ previous_premium: null, premium_changed_at: null, coverage: null, notes: null, ...r, id: `pol${policies.length}` });
      return json([], 201);
    }
    if (req.method() === 'PATCH') {
      policyWrites += req.postData() ?? '';
      const target = policies.find((x) => x.id === eq('id'));
      if (target) Object.assign(target, req.postDataJSON());
      return json([]);
    }
    return rows(eq('id') ? policies.filter((x) => x.id === eq('id')) : policies);
  }
  if (p === '/rest/v1/recurring_incomes') {
    if (req.method() === 'POST') {
      const r = req.postDataJSON();
      incomes.push({ id: `inc${incomes.length}`, owner_user_id: null, end_month: null, start_month: '2026-12-01', ...r });
      return one ? json({ id: incomes.at(-1).id }, 201) : json([{ id: incomes.at(-1).id }], 201);
    }
    return rows(eq('id') ? incomes.filter((x) => x.id === eq('id')) : incomes);
  }
  if (p === '/rest/v1/income_months') return json([]);
  if (p === '/rest/v1/future_plans') {
    if (req.method() === 'POST') {
      plans.push({ id: `plan${plans.length}`, account_id: null, notes: null, ...req.postDataJSON() });
      return json([], 201);
    }
    return rows(eq('id') ? plans.filter((x) => x.id === eq('id')) : plans);
  }
  if (p === '/rest/v1/rpc/import_transactions') {
    saves.push('transactions');
    return json({ import_id: 'imp', rows: 2, new_rows: 2 });
  }
  if (p === '/rest/v1/accounts' && req.method() === 'POST') {
    saves.push('account');
    const b = req.postDataJSON();
    const row = Array.isArray(b) ? b[0] : b;
    // The first new apartment is a-home2 and the first new mortgage a-new; later ones are numbered.
    const id = row?.kind === 'real_estate'
      ? (accounts.some((a) => a.id === 'a-home2') ? `a-home${accounts.length}` : 'a-home2')
      : row?.kind === 'mortgage' && accounts.some((a) => a.id === 'a-new') ? `a-mortgage${accounts.length}` : 'a-new';
    if (row?.kind === 'real_estate' || row?.kind === 'mortgage') {
      const liab = row.kind === 'mortgage';
      accounts.push({ ...base, ...row, id, balance: row.balance ?? null, signed_balance: liab ? -(row.balance ?? 0) : row.balance ?? null, balance_as_of: null, details: row.details ?? null });
    }
    return one ? json({ id }, 201) : json([{ id }], 201);
  }
  if (p === '/rest/v1/accounts' && req.method() === 'PATCH') {
    const body = req.postDataJSON();
    accountPatches.push([eq('id'), body]);
    const a = accounts.find((x) => x.id === eq('id'));
    if (a) Object.assign(a, body);
    return json([]);
  }
  if (p === '/rest/v1/accounts' && req.method() === 'GET') return rows(accounts.filter((a) => !eq('id') || a.id === eq('id')));
  if (p === '/rest/v1/rpc/list_join_requests') return json([]);
  if (p === '/rest/v1/rpc/my_open_merge') return json(merge.open);
  if (p === '/rest/v1/rpc/preview_merge') {
    merge.calls.push(['preview', req.postDataJSON()]);
    if (req.postDataJSON().code !== 'ABCD-EFGH-1234-5678') return json({ code: 'P0001', message: 'invalid merge code' }, 400);
    return json(merge.preview);
  }
  if (p === '/rest/v1/rpc/request_merge') {
    merge.calls.push(['request', req.postDataJSON()]);
    return json('m1');
  }
  if (p === '/rest/v1/rpc/confirm_merge') {
    merge.calls.push(['confirm', req.postDataJSON()]);
    merge.open = null;
    return json(merge.preview.moves);
  }
  if (p === '/rest/v1/household_merges') return json(merge.last ? [merge.last] : []);
  if (p === '/rest/v1/rpc/undo_merge') {
    merge.calls.push(['undo', req.postDataJSON()]);
    merge.last = null;
    return json({ accounts: 3, policies: 2 });
  }
  if (p === '/rest/v1/rpc/cancel_merge') {
    merge.calls.push(['cancel', req.postDataJSON()]);
    merge.open = null;
    return json('cancelled');
  }
  return one ? json(null) : json([]);
});

/**
 * After every step, wherever it ended: sitting still must not keep calling the database.
 * (A refresh loop on one page froze the app on the iPhone.) Polls every 5-8 s are fine.
 */
const IDLE_MS = 2500;
const IDLE_MAX_CALLS = 3;
const idleCheck = async () => {
  await page.waitForTimeout(800);
  const before = restCalls;
  await page.waitForTimeout(IDLE_MS);
  const n = restCalls - before;
  if (n > IDLE_MAX_CALLS) throw new Error(`keeps loading while idle: ${n} database calls in ${IDLE_MS / 1000}s on ${new URL(page.url()).pathname}`);
};
const step = async (name, fn) => {
  try {
    await fn();
    await idleCheck();
    console.log(`ok    ${name}`);
  } catch (e) {
    problems.push(`${name}: ${e.message.split('\n')[0]}`);
    console.log(`FAIL  ${name}`);
  }
  await page.screenshot({ path: join(SHOTS, `${name.replace(/[^a-z0-9]+/gi, '-')}.png`) }).catch(() => {});
};
/** An extra screenshot inside a step (for reviewing the design). */
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
const tap = (text) => page.getByText(text, { exact: true }).locator('visible=true').last().click();
const settle = (ms = 900) => page.waitForTimeout(ms);
const dismissPrompts = async () => {
  for (const t of ['לא עכשיו', 'אחר כך']) {
    const b = page.getByRole('button', { name: t });
    if (await b.count()) await b.last().click().catch(() => {});
  }
};

await step('sign in', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const inputs = page.locator('input');
  await inputs.nth(0).fill('me@example.com');
  await inputs.nth(1).fill('password123');
  await tap('התחברות');
  await settle(1500);
  await dismissPrompts();
  await settle();
});
await step('home', async () => {
  await tap('בית');
  await settle();
  // Five places in the bar: בית, הון, +, תזרים, ביטוחים (settings moved to the menu).
  for (const t of ['בית', 'הון', 'תזרים', 'ביטוחים']) await page.getByText(t, { exact: true }).locator('visible=true').last().waitFor({ timeout: 3000 });
  await page.locator('[aria-label="הוספה"]:visible').last().waitFor();
  await shot('view-home');
});
const openMenu = async (item) => {
  await page.locator('[aria-label="תפריט"]:not([inert] *):visible').last().click();
  await settle(400);
  await tap(item);
  await settle(800);
};
await step('accounts', async () => {
  await tap('הון');
  await settle();
  await page.getByText('פנסיה הראל').locator('visible=true').last().waitFor();
});
await step('insights by subject: none on הון or תזרים, fund insights inside the account', async () => {
  const before = accounts[0].details;
  accounts[0].details = { ...before, fee_balance_pct: 0.4, highlights: ['דמי ניהול שנגבו השנה 2,683 ₪', 'קצבה חודשית צפויה בגיל 67: 8,305 ₪'] };
  // Only the active screen counts: inactive tabs stay mounted but inert.
  const leaked = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('div')]
        .filter((d) => d.childElementCount === 0 && /דמי ניהול|נזילה|לשיפור|המלצות|תובנות/.test(d.textContent ?? '') && !d.closest('[inert]'))
        .map((d) => d.textContent),
    );
  try {
    await tap('תזרים');
    await settle(900);
    await tap('הון');
    await settle(1200);
    const onWealth = await leaked();
    if (onWealth.length) throw new Error(`insights on הון: ${onWealth.join(' / ').slice(0, 200)}`);
    await tap('תזרים');
    await settle(1200);
    const onFlow = (await leaked()).filter((t) => /דמי ניהול|נזילה/.test(t ?? ''));
    if (onFlow.length) throw new Error(`fund insights on תזרים: ${onFlow.join(' / ').slice(0, 200)}`);
    await tap('הון');
    await settle(900);
    await page.getByText('פנסיה הראל').locator('visible=true').last().click();
    await settle(1200);
    await page.getByText('תובנות', { exact: true }).locator('visible=true').last().waitFor({ timeout: 4000 });
    // Amounts are hidden by default here: show them for these checks, hide them again after.
    await page.locator('[aria-label="הצגת סכומים"]:not([inert] *):visible').last().click();
    await settle(400);
    // 90,000 at 0.4% vs the usual 0.22% = 162 a year.
    await page.getByText('דמי ניהול גבוהים: כ-₪162 בשנה מעל המקובל', { exact: true }).locator('visible=true').last().waitFor({ timeout: 3000 });
    // The report's own points sit with the insights, figures in bold.
    await page.getByText('מהדוח', { exact: true }).locator('visible=true').last().waitFor({ timeout: 3000 });
    const fig = page.getByText('2,683 ₪', { exact: true }).locator('visible=true').last();
    await fig.waitFor({ timeout: 3000 });
    const weight = Number(await fig.evaluate((el) => getComputedStyle(el).fontWeight));
    if (weight < 700) throw new Error(`report figure not bold (${weight})`);
    await page.locator('[aria-label="הסתרת סכומים"]:not([inert] *):visible').last().click();
    await settle(400);
    await page.getByText('תשואה של 9.1% ב-12 חודשים', { exact: true }).locator('visible=true').last().waitFor({ timeout: 3000 });
    await shot('view-account-insights');
    await page.goBack();
    await settle(800);
  } finally {
    accounts[0].details = before;
  }
});
await step('a credit card is cash flow: not on הון, not in the home screen\'s התחייבויות', async () => {
  accounts.push({ ...accounts[1], id: 'a-card', kind: 'credit_card', institution: 'max', name: 'מקס', is_liability: true, balance: 574, signed_balance: -574, details: null });
  try {
    await tap('תזרים');
    await settle(700);
    await tap('הון');
    await settle(1200);
    const onWealth = await page.evaluate(() =>
      [...document.querySelectorAll('div')].some((d) => d.childElementCount === 0 && d.textContent === 'מקס' && !d.closest('[inert]')),
    );
    if (onWealth) throw new Error('credit card shown on הון');
    // The bug: התחייבויות showed the hidden card's -574 and "חשבון אחד". With no loan it is empty.
    const debtsCard = await page.evaluate(() => {
      const el = [...document.querySelectorAll('div, h1, h2, h3, [role="heading"]')].find((d) => d.childElementCount === 0 && d.textContent === 'התחייבויות' && !d.closest('[inert]'));
      return el?.parentElement?.textContent ?? null;
    });
    if (!debtsCard || !debtsCard.includes('עדיין ריק')) throw new Error(`התחייבויות on הון: ${debtsCard}`);
    // Home: debts are only the mortgage (500,000), the card's 574 isn't added.
    await page.locator('[aria-label="הצגת סכומים"]:not([inert] *):visible').last().click();
    await tap('בית');
    await settle(1200);
    const debts = await page.evaluate(() => {
      const label = [...document.querySelectorAll('div')].find((d) => d.childElementCount === 0 && d.textContent === 'התחייבויות' && !d.closest('[inert]'));
      return label?.parentElement?.textContent ?? null;
    });
    await page.locator('[aria-label="הסתרת סכומים"]:not([inert] *):visible').last().click();
    if (!debts || !debts.includes('500,000') || debts.includes('500,574')) throw new Error(`home התחייבויות: ${debts}`);
    await tap('הון');
    await settle(900);
  } finally {
    accounts.splice(accounts.findIndex((a) => a.id === 'a-card'), 1);
  }
});

await step('account page + AI insights', async () => {
  await page.getByText('פנסיה הראל').locator('visible=true').last().click();
  await settle(1200);
  if (!page.url().includes('/account/')) throw new Error(`the account page didn't open (${page.url()})`);
  await page.locator('[aria-label="אפשרויות"]:visible').last().click();
  await settle(400);
  await tap('קבלת תובנות');
  await settle(400);
  await tap('הפקת תובנות');
  await page.getByText('תמונת מצב').last().waitFor({ timeout: 5000 });
  await settle(600);
  await shot('view-insights');
  await page.goBack();
  await settle();
});
await step('settings pages', async () => {
  await page.locator('[aria-label="תפריט"]:not([inert] *):visible').last().click();
  await settle(400);
  await shot('view-menu');
  await tap('הגדרות');
  await settle();
  for (const section of ['משק הבית', 'תצוגה']) {
    await tap(section);
    await settle(700);
    await page.goBack();
    await settle(500);
  }
});
await step('reminders page: email on top, every report in full, how often + how early', async () => {
  await tap('תזכורות');
  await settle(900);
  await page.getByText('לשלוח תזכורות במייל').first().waitFor({ timeout: 4000 });
  // Sitting on the page must not keep reloading (a refresh loop freezes the phone).
  const before = householdReads;
  await settle(3000);
  if (householdReads - before > 2) throw new Error(`refresh loop: ${householdReads - before} household reads in 3s on an idle page`);
  if (await page.getByText('הצגת כל הסוגים', { exact: false }).count()) throw new Error('still has a "show all" button');
  // Every kind is listed (the fixture has no study fund or loan), and insurance too.
  for (const name of ['קרן השתלמות', 'הלוואה', 'ביטוחים (עדכון מהר הביטוח)']) {
    if (!(await page.getByText(name, { exact: true }).count())) throw new Error(`missing row: ${name}`);
  }
  if (!(await page.getByLabel('ביטוחים (עדכון מהר הביטוח): שנתי · חודשיים לפני', { exact: true }).count())) throw new Error('insurance default is not yearly, two months ahead');
  // The explanation is behind the "!" next to the title, as bullets, not a paragraph under the list.
  if (await page.getByText('"כל כמה זמן": מתי יוצא דוח חדש.', { exact: true }).locator('visible=true').count()) throw new Error('explanation still shown under the list');
  await shot('view-reminders');
  await page.getByLabel('הסבר על התזכורות', { exact: true }).click();
  await page.getByText('איך התזכורות עובדות').waitFor({ timeout: 3000 });
  if (!(await page.getByText('בלי תזכורות חוזרות', { exact: false }).count())) throw new Error('help does not explain short reminders and email');
  await settle(400);
  await shot('view-reminders-help');
  await tap('הבנתי');
  await settle(400);
  await page.getByLabel('קרן פנסיה: רבעוני · שבוע לפני', { exact: true }).click();
  await settle(600);
  await shot('view-reminders-picker');
  await page.getByRole('radio', { name: 'באותו יום' }).click();
  await settle(700);
  if (JSON.stringify(household.report_lead_days) !== '{"pension":0}') throw new Error(`saved: ${JSON.stringify(household.report_lead_days)}`);
  await tap('סיום');
  await settle(600);
  if (!(await page.getByLabel('קרן פנסיה: רבעוני · באותו יום', { exact: true }).count())) throw new Error('row did not update');
  await page.goBack();
  await settle(600);
});
await step('dark mode', async () => {
  await tap('תצוגה');
  await settle(600);
  await tap('כהה');
  await settle(800);
  await shot('view-dark-display');
  await page.goBack();
  await settle(600);
  await shot('view-dark-settings');
  await page.goBack();
  await settle(600);
  for (const [tab, name] of [['בית', 'home'], ['הון', 'accounts'], ['תזרים', 'cashflow'], ['ביטוחים', 'insurance']]) {
    await tap(tab);
    await settle(700);
    await shot(`view-dark-${name}`);
  }
  await openMenu('הגדרות');
  await tap('תצוגה');
  await settle(600);
  await tap('בהיר');
  await settle(600);
});
const harFile = () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(HAR), 'ביטוחים');
  const file = join(SHOTS, 'har-habituach.xlsx');
  writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return file;
};
await step('insurance: import from הר הביטוח', async () => {
  await page.goBack();
  await settle(500);
  await page.goBack();
  await settle(500);
  await tap('ביטוחים');
  await settle(900);
  if (!page.url().includes('/insurance')) throw new Error(`the insurance screen didn't open (${page.url()})`);
  await shot('view-insurance-empty');
  await tap('ייבוא מהר הביטוח');
  await settle(700);
  const chooser = page.waitForEvent('filechooser');
  await tap('בחירת קובץ');
  await (await chooser).setFiles(harFile());
  await page.getByText('שמירת הביטוחים').last().waitFor({ timeout: 5000 });
  await page.getByText('מבוטח עם ת"ז …678').last().waitFor();
  await shot('view-insurance-review');
  await tap('שמירת הביטוחים');
  await page.getByText('הביטוחים נשמרו').last().waitFor({ timeout: 5000 });
  if (policies.length !== 3) throw new Error(`expected 3 saved policies, got ${policies.length}`);
  if (/012345678|087654321|99887766|77665544/.test(policyWrites)) throw new Error('an ID or policy number was saved');
  await tap('לביטוחים');
  await settle(900);
  await page.getByText('ייתכן כפל בביטוח בריאות').last().waitFor({ timeout: 5000 });
  await page.getByText('לא נמצא ביטוח חיים למשכנתא').last().waitFor();
  await shot('view-insurance');
  // Amounts are hidden (privacy mode is on): no figure may show on the screen.
  const shown = (await page.locator('body').innerText()).match(/\d{1,3}(,\d{3})+|\d+\.\d{2}/);
  if (shown) throw new Error(`an amount is visible with amounts hidden: ${shown[0]}`);
  // A policy opens for editing.
  await tap('ביטוח דירה');
  await settle(900);
  await page.getByText('פרטי הביטוח').last().waitFor({ timeout: 5000 });
  await shot('view-insurance-policy');
  // Hebrew: the back arrow points right (the icon is mirrored), not left.
  // The header's back icon is mirrored and sits at the top right.
  const backPointsRight = await page.evaluate(() =>
    [...document.querySelectorAll('*')].some((n) => {
      const r = n.getBoundingClientRect();
      return getComputedStyle(n).transform.startsWith('matrix(-1') && r.top < 60 && r.left > innerWidth / 2;
    }),
  );
  if (!backPointsRight) throw new Error('the back arrow points left (should point right in Hebrew)');
  await page.goBack();
  await settle(600);
  await page.locator('[aria-label="הוספה"]:visible').last().waitFor({ timeout: 5000 }); // back at the tabs
});

/** "+" → an option, which only marks it (no file chooser yet) → "העלאת קובץ" → this file. */
const addFile = async (option, file) => {
  await page.locator('[aria-label="הוספה"]:visible').last().click();
  await settle(600);
  let early = false;
  const onChooser = () => (early = true);
  page.on('filechooser', onChooser);
  if (option === 'זהה לבד') await page.locator('[aria-label^="זהה לבד"]:visible').last().click();
  else await tap(option);
  await settle(500);
  page.off('filechooser', onChooser);
  if (early) throw new Error(`tapping "${option}" opened the file chooser before "העלאת קובץ"`);
  const marked = await page.locator('[aria-selected="true"]:visible, [aria-checked="true"]:visible').evaluateAll((els) => els.map((e) => e.textContent ?? '').join('|'));
  const want = option === 'זהה לבד' ? 'זהה לבד' : option;
  if (!marked.includes(want)) throw new Error(`"${option}" isn't marked as chosen (marked: ${marked})`);
  if (option !== 'זהה לבד') await shot('view-add-sheet-chosen');
  const chooser = page.waitForEvent('filechooser');
  await tap('העלאת קובץ');
  await (await chooser).setFiles(file);
};
await step('import an Excel file', async () => {
  await tap('בית');
  await settle();
  await page.locator('[aria-label="הוספה"]:visible').last().click();
  await settle(700);
  await shot('view-add-sheet');
  // A choice without a file: the button says "המשך", not "העלאת קובץ".
  await tap('הכנסה קבועה');
  await page.getByText('המשך', { exact: true }).last().waitFor({ timeout: 3000 });
  await page.locator('[aria-label="סגירה"]:visible').last().click();
  await settle(500);
  const ws = XLSX.utils.aoa_to_sheet([['תאריך', 'תיאור', 'סכום'], ['01/12/2026', 'שופרסל', -120], ['02/12/2026', 'משכורת', 9000]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'תנועות');
  const file = join(SHOTS, 'bank.xls');
  writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'biff8' })); // old .xls: needs the code-page tables chunk
  await addFile('עו"ש', file);
  await settle(2500);
  const crashed = await page.getByText(/utils|undefined is not/).count();
  if (crashed) throw new Error('the Excel file crashed the reader');
  // An unknown layout goes to the AI to map the columns: the rows it got show the file was read.
  if (!JSON.stringify(tableRows ?? '').includes('שופרסל')) throw new Error('the file was not read');
});
await step('a הר הביטוח file through "זהה לבד" goes to the insurance import, not to the AI', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  tableRows = null;
  await addFile('זהה לבד', harFile());
  await page.getByText('שמירת הביטוחים').last().waitFor({ timeout: 5000 });
  if (tableRows) throw new Error('the insurance file was sent to the AI');
});

await step('a card file: a confirm card first, nothing saved before "yes"', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  cardMapping = {
    source_type: 'credit_card', institution: 'max', account_hint: '1234', owner_name: 'חלי כהן', header_row: 0, date_col: 0, description_col: 1,
    processed_date_col: null, amount_col: 2, debit_col: null, credit_col: null, balance_col: null, original_amount_col: null, original_currency_col: null,
    installments_col: null, memo_col: null, date_format: 'DMY', expenses_are_negative: true, closing_balance: null, notes: '',
  };
  const ws = XLSX.utils.aoa_to_sheet([['תאריך', 'בית עסק', 'סכום'], ['03/12/2026', 'שופרסל', -220], ['05/12/2026', 'פז', -180]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'עסקאות');
  const file = join(SHOTS, 'max.xlsx');
  writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  saves = [];
  await addFile('כרטיס אשראי', file);
  await page.getByText('כן, לשמור').last().waitFor({ timeout: 8000 });
  await page.getByText(/נראה כמו פירוט כרטיס אשראי/).last().waitFor();
  await page.getByText(/בקובץ מופיע השם חלי/).last().waitFor(); // the uploader chose "mine", the file says חלי
  await shot('view-confirm-card');
  if (saves.length) throw new Error(`saved before confirming: ${saves.join(', ')}`);
  await tap('לא, לתקן');
  await page.getByText(/לאיזה חשבון/).last().waitFor({ timeout: 3000 });
  await tap('אישור ושמירה');
  await page.getByText(/נוספו/).last().waitFor({ timeout: 8000 });
  if (!saves.includes('transactions')) throw new Error('not saved after confirming');
  cardMapping = null;
});

await step('cash flow: a recurring income', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  await tap('תזרים');
  await settle(900);
  await page.getByText('נשאר החודש').last().waitFor({ timeout: 5000 });
  await shot('view-cashflow-empty');
  await tap('הוספת הכנסה קבועה');
  await settle(800);
  const amount = page.locator('input:visible').nth(1);
  await amount.fill('12000');
  await tap('הוספה');
  await settle(1200);
  if (incomes.length !== 1 || Number(incomes[0].amount) !== 12000 || incomes[0].owner_user_id !== UID) throw new Error(`income not saved right: ${JSON.stringify(incomes)}`);
  await page.getByText('משכורת', { exact: true }).last().waitFor({ timeout: 5000 });
  await shot('view-cashflow');
});

await step('future plans: from the menu, and a card on home', async () => {
  await openMenu('תכניות לעתיד');
  await page.getByText('מה אתם רוצים להשיג?').last().waitFor({ timeout: 5000 });
  await tap('תכנית חדשה');
  await settle(800);
  const inputs = page.locator('input:visible');
  await inputs.nth(1).fill('200000');
  await inputs.nth(2).fill('12/2028');
  await inputs.nth(3).fill('50000');
  await inputs.nth(4).fill('5000');
  await page.getByText(/חסרים/).last().waitFor();
  await shot('view-plan-edit');
  await tap('הוספה');
  await settle(1200);
  if (plans.length !== 1 || plans[0].title !== 'דירה' || plans[0].target_date !== '2028-12-01') throw new Error(`plan not saved right: ${JSON.stringify(plans)}`);
  await shot('view-plans');
  await page.goBack();
  await settle(800);
  await tap('בית');
  await settle(900);
  await page.getByText('תכניות לעתיד').last().waitFor({ timeout: 5000 });
  await shot('view-home-plans');
});


await step('a new apartment: another apartment’s mortgage is not offered, and its mortgage report is uploaded from its page', async () => {
  // Yoav St. already has the existing mortgage.
  accounts.push({ ...base, id: 'a-yoav', kind: 'real_estate', institution: null, name: 'דירה ברח׳ יואב', owner_user_id: null, is_liability: false, balance: 2000000, signed_balance: 2000000, balance_as_of: '2026-11-01', details: { usage: 'residence', street: 'יואב 5', mortgage_account_ids: ['a-mortgage'] } });
  await page.goto(`${BASE}/`);
  await settle(1500);
  await page.locator('[aria-label="הוספה"]:visible').last().click();
  await settle(600);
  await tap('דירה');
  await tap('המשך');
  await settle(900);
  if (!page.url().includes('/property')) throw new Error(`the property screen didn't open (${page.url()})`);
  const offered = await page.getByText(/משכנתא · /).count();
  if (offered) throw new Error("Yoav St.'s mortgage is offered for the new apartment");
  await page.getByText('יש משכנתא חדשה?').last().waitFor({ timeout: 3000 });
  const inputs = page.locator('input:visible');
  await inputs.nth(0).fill('1500000'); // value
  await inputs.nth(1).fill('הרצל 3');
  await inputs.nth(2).fill('חיפה');
  await shot('view-property-new');
  await tap('שמירה');
  await settle(1200);
  if (!page.url().includes('a-home2')) throw new Error(`didn't land on the new apartment (${page.url()})`);
  await page.getByText('יש משכנתא על הדירה?').last().waitFor({ timeout: 5000 });
  await shot('view-property-add-mortgage');
  // A mortgage at the same bank as Yoav's: must become a new account, linked to this apartment.
  docProducts = [{ report_type: 'mortgage', institution: 'מזרחי טפחות', product_name: 'משכנתא', owner_name: null, account_hint: null, as_of: '2026-12-01', balance: 800000, monthly_deposit: null, return_ytd_pct: null, return_12m_pct: null, fee_balance_pct: null, fee_deposit_pct: null, fund_avg_fee_balance_pct: null, liquidity_date: null, monthly_payment: 4200, end_date: '2050-01-01', tracks: [], highlights: [] }];
  const chooser = page.waitForEvent('filechooser');
  await tap('העלאת דוח משכנתא');
  const pdf = join(SHOTS, 'mortgage.pdf');
  writeFileSync(pdf, '%PDF-1.4\n%mock\n');
  await (await chooser).setFiles(pdf);
  await page.getByText('כן, לשמור').last().waitFor({ timeout: 8000 });
  await shot('view-mortgage-confirm');
  await tap('כן, לשמור');
  await settle(1500);
  const link = accountPatches.findLast(([id, b]) => id === 'a-home2' && b.details?.mortgage_account_ids?.length);
  if (!link) throw new Error(`the mortgage wasn't linked to the new apartment (${JSON.stringify(accountPatches.map(([id]) => id))})`);
  if (JSON.stringify(link[1].details.mortgage_account_ids) !== '["a-new"]') throw new Error(`linked the wrong mortgage: ${JSON.stringify(link[1].details.mortgage_account_ids)}`);
  if (accountPatches.some(([id, b]) => id === 'a-yoav' && b.details)) throw new Error("Yoav St.'s apartment was changed");
  if (!page.url().includes('a-home2')) throw new Error(`didn't go back to the apartment (${page.url()})`);
  await shot('view-property-with-mortgage');
});


await step('a mortgage from the "+" sheet asks which apartment, and offers only apartments without a mortgage', async () => {
  // Two apartments without a mortgage; Yoav St. and Herzl St. already have one.
  for (const [id, street] of [['a-ben', 'בן יהודה 4'], ['a-dizengoff', 'דיזנגוף 10']]) {
    accounts.push({ ...base, id, kind: 'real_estate', institution: null, name: `דירה ברח׳ ${street.split(' ').slice(0, -1).join(' ')}`, owner_user_id: null, is_liability: false, balance: 1800000, signed_balance: 1800000, balance_as_of: '2026-11-01', details: { usage: 'residence', street, mortgage_account_ids: [] } });
  }
  docProducts = [{ ...docProducts[0], institution: 'לאומי', balance: 650000 }];
  const before = accountPatches.length;
  const savesBefore = saves.length;
  await page.goto(`${BASE}/`);
  await settle(1500);
  await addFile('משכנתא', join(SHOTS, 'mortgage.pdf'));
  await page.getByText('על איזו דירה המשכנתא?').last().waitFor({ timeout: 8000 });
  await page.getByText(/נוסיף אותה כמשכנתא חדשה/).last().waitFor({ timeout: 3000 });
  for (const taken of ['דירה ברח׳ יואב', 'דירה ברח׳ הרצל']) {
    if (await page.getByText(taken, { exact: true }).locator('visible=true').count()) throw new Error(`"${taken}" already has a mortgage but is offered`);
  }
  await shot('view-mortgage-which-home');
  // Two free apartments: nothing is chosen, so "yes" doesn't save yet.
  await tap('כן, לשמור');
  await settle(500);
  if (saves.length !== savesBefore || accountPatches.length !== before) throw new Error('saved before choosing an apartment');
  await page.getByText('בחרו לאיזו דירה המשכנתא').last().waitFor({ timeout: 3000 });
  await tap('דירה ברח׳ דיזנגוף');
  await tap('כן, לשמור');
  await settle(1500);
  const link = accountPatches.slice(before).findLast(([id, b]) => b.details?.mortgage_account_ids?.length);
  if (!link || link[0] !== 'a-dizengoff') throw new Error(`not linked to Dizengoff: ${JSON.stringify(accountPatches.slice(before))}`);
  if (link[1].details.mortgage_account_ids.length !== 1 || ['a-mortgage', 'a-new'].includes(link[1].details.mortgage_account_ids[0])) throw new Error(`linked the wrong mortgage: ${JSON.stringify(link[1].details.mortgage_account_ids)}`);
  if (!page.url().includes('a-dizengoff')) throw new Error(`didn't open the apartment (${page.url()})`);
  await shot('view-mortgage-on-home');
});


await step('תזרים: "מה השתנה החודש" flags a subscription that went up and a new one', async () => {
  const now = new Date();
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const thisMonth = ym(now);
  const lastMonth = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const card = (id, month, day, amount, description, category) => ({
    id, account_id: 'a-card', household_id: HID, date: `${month}-${day}`, description, amount, category, is_fixed: false, is_transfer: false, import_id: 'i9', created_at: `${thisMonth}-02T10:00:00Z`,
  });
  transactions.push(
    card('c1', lastMonth, '05', -49.9, 'NETFLIX.COM 111', 'מנויים ודיגיטל'),
    card('c2', thisMonth, '05', -59.9, 'NETFLIX.COM 222', 'מנויים ודיגיטל'),
    card('c3', thisMonth, '08', -29.9, 'DISNEY PLUS', 'מנויים ודיגיטל'),
    card('c4', lastMonth, '09', -420, 'רמי לוי', 'מזון וסופר'),
    card('c5', thisMonth, '09', -610, 'רמי לוי', 'מזון וסופר'),
  );
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  await tap('תזרים');
  await settle(1200);
  await page.getByText('מה השתנה החודש').last().waitFor({ timeout: 5000 });
  await page.getByText('NETFLIX.COM 222').last().waitFor({ timeout: 3000 });
  await page.getByText('DISNEY PLUS').last().waitFor({ timeout: 3000 });
  await page.getByText('מנוי חדש: חויב לראשונה החודש').last().waitFor({ timeout: 3000 });
  const section = await page.evaluate(() => {
    const text = document.body.innerText;
    const start = text.lastIndexOf('מה השתנה החודש');
    return text.slice(start, text.indexOf('כדאי לבדוק שכל אחד', start));
  });
  if (section.includes('רמי לוי')) throw new Error(`the supermarket was flagged: ${section}`);
  if (!section.includes('התייקר')) throw new Error(`no price rise in the card: ${section}`);
  await page.getByText('מה השתנה החודש').last().scrollIntoViewIfNeeded();
  await shot('view-changes');
  transactions.splice(transactions.findIndex((t) => t.id === 'c1'), 5);
});

await step('the assistant: a question, an answer with a "פתח" button that opens the screen', async () => {
  const asked = [];
  await page.route('**/api/chat', (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    asked.push(body);
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ text: '**מעלים את הדוח** מהר הביטוח:\n- ביטוחים ← ייבוא מהר הביטוח.\n- שם גם רואים שאתם משלמים 450 ₪ בחודש.', action: { label: 'ייבוא מהר הביטוח', href: '/insurance/import' } }),
    });
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  await page.evaluate(() => {
    const vv = new EventTarget();
    vv.height = window.innerHeight;
    vv.offsetTop = 0;
    window.__fakeVV = vv;
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  });
  await page.getByLabel('עוזר AI', { exact: true }).locator('visible=true').last().click();
  await page.getByText('במה אפשר לעזור?').last().waitFor({ timeout: 5000 });
  // Header: בלנדי to the right of "עוזר אישי - AI".
  const head = await page.evaluate(() => {
    const t = [...document.querySelectorAll('div')].find((d) => d.childElementCount === 0 && d.textContent === 'עוזר אישי - AI' && !d.closest('[inert]'));
    const img = t?.parentElement?.querySelector('img');
    if (!t || !img) return null;
    return { textRight: t.getBoundingClientRect().right, imgLeft: img.getBoundingClientRect().left };
  });
  if (!head) throw new Error('chat header: no robot icon next to "עוזר אישי - AI"');
  if (head.imgLeft < head.textRight) throw new Error(`chat header: robot not on the right of the title ${JSON.stringify(head)}`);
  // The text box is right-to-left even while empty, so the placeholder's "?" ends the sentence (on the left).
  const box = await page.locator('textarea[aria-label="שאלה לעוזר"]').last().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { direction: cs.direction, bidi: cs.unicodeBidi, dir: el.getAttribute('dir') };
  });
  if (box.direction !== 'rtl' || box.bidi === 'plaintext') throw new Error(`chat input is not RTL: ${JSON.stringify(box)}`);
  await shot('view-chat-empty');
  await tap('איפה מעלים דוח ביטוח?');
  await page.getByText('פתח: ייבוא מהר הביטוח').last().waitFor({ timeout: 5000 });
  const sent = asked.at(-1)?.messages;
  if (!sent || sent.length !== 1 || sent[0].role !== 'user' || sent[0].text !== 'איפה מעלים דוח ביטוח?') throw new Error(`sent: ${JSON.stringify(asked)}`);
  // Markdown is rendered: no raw asterisks, the bullets are list rows, the bold is bold.
  const answer = await page.getByLabel('תשובה', { exact: true }).last().innerText();
  if (/\*/.test(answer) || !answer.includes('•')) throw new Error(`raw markdown in the answer: ${answer}`);
  const bold = await page.getByText('מעלים את הדוח', { exact: true }).last().evaluate((el) => getComputedStyle(el).fontWeight);
  if (Number(bold) < 600) throw new Error(`bold not rendered (${bold})`);
  await shot('view-chat-answer');
  // iPhone keyboard (web), as a real iPhone reports it: innerHeight shrinks too, and the page
  // scrolls. The input must sit right above the keyboard and the header stay on screen.
  const kb = await page.evaluate(async () => {
    const full = window.innerHeight;
    const vv = window.__fakeVV;
    const input = document.querySelector('textarea[aria-label="שאלה לעוזר"], input[aria-label="שאלה לעוזר"]');
    input.focus();
    vv.height = full - 340;
    Object.defineProperty(window, 'innerHeight', { value: full - 340, configurable: true });
    vv.dispatchEvent(new Event('resize'));
    await new Promise((r) => setTimeout(r, 800));
    const r = input.getBoundingClientRect();
    const out = { inputBottom: r.bottom, limit: full - 340, scrollY: window.scrollY };
    input.blur();
    vv.height = full;
    Object.defineProperty(window, 'innerHeight', { value: full, configurable: true });
    vv.dispatchEvent(new Event('resize'));
    await new Promise((r) => setTimeout(r, 800));
    return out;
  });
  if (kb.inputBottom > kb.limit || kb.inputBottom < kb.limit - 120 || kb.scrollY !== 0) throw new Error(`keyboard layout ${JSON.stringify(kb)}`);
  // Privacy mode hides the amount in the answer too (and shows it when amounts are shown).
  const hiding = (await page.getByLabel('הצגת סכומים', { exact: true }).locator('visible=true').count()) > 0;
  if (!hiding) await page.getByLabel('הסתרת סכומים', { exact: true }).locator('visible=true').last().click();
  await settle(300);
  if ((await page.evaluate(() => document.body.innerText)).includes('450')) throw new Error('the amount showed in privacy mode');
  await page.getByLabel('הצגת סכומים', { exact: true }).locator('visible=true').last().click();
  await settle(300);
  if (!(await page.evaluate(() => document.body.innerText)).includes('450')) throw new Error('the amount is missing with amounts shown');
  // A follow-up question sends the conversation so far.
  await page.fill('textarea[aria-label="שאלה לעוזר"], input[aria-label="שאלה לעוזר"]', 'ומה עם ביטוח רכב?');
  await page.getByLabel('שליחה', { exact: true }).locator('visible=true').last().click();
  await page.getByText('ומה עם ביטוח רכב?').last().waitFor({ timeout: 3000 });
  await settle(800);
  const roles = asked.at(-1).messages.map((m) => m.role).join(',');
  if (roles !== 'user,assistant,user') throw new Error(`history sent: ${roles}`);
  if (hiding) await page.getByLabel('הסתרת סכומים', { exact: true }).locator('visible=true').last().click();
  await tap('פתח: ייבוא מהר הביטוח');
  await settle(1200);
  if (!page.url().includes('/insurance/import')) throw new Error(`didn't open the import (${page.url()})`);
  await shot('view-chat-opened');
});

await step('tab badges: each due report counted on the tab where it is uploaded', async () => {
  // The bank statement is out in 9 days: past the built-in 3 days, so remind 2 weeks ahead for this check.
  household.report_lead_days = { bank: 14 };
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1200);
  const labels = await page.locator('[role="tab"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  console.log('      tabs:', JSON.stringify(labels));
  const cash = labels.find((l) => l?.startsWith('תזרים'));
  const acc = labels.find((l) => l?.startsWith('הון'));
  // Fixture: only the bank's monthly statement is due. It belongs to תזרים, not הון (where it used to count).
  if (cash !== 'תזרים, דוח אחד לעדכון') throw new Error(`תזרים tab: ${cash}`);
  if (acc !== 'הון') throw new Error(`הון tab: ${acc}`);
  await shot('view-tab-badges');
  await page.locator('[role="tab"][aria-label^="תזרים"]').click();
  await settle(1200);
  await page.getByText('לעדכון', { exact: false }).first().waitFor({ timeout: 3000 }).catch(() => {});
  await shot('view-cashflow-due');
  // Idle tabs don't keep reloading.
  for (const tab of ['תזרים', 'הון', 'ביטוחים', 'דף הבית']) {
    if (tab !== 'תזרים') await page.locator(`[role="tab"][aria-label^="${tab === 'דף הבית' ? 'דף הבית' : tab}"]`).click();
    await settle(1500);
    const before = restCalls;
    await settle(3000);
    if (restCalls - before > 3) throw new Error(`${tab}: ${restCalls - before} database calls in 3s while idle`);
  }
});

await step('household merge: enter a code, see who and what, confirm with the word and password; the inviter approves', async () => {
  const passwordGrants = [];
  const onReq = (r) => {
    if (r.url().includes('/auth/v1/token') && r.url().includes('grant_type=password')) passwordGrants.push(r.postDataJSON());
  };
  page.on('request', onReq);
  // The invitee.
  await page.goto(`${BASE}/settings/merge`, { waitUntil: 'networkidle' });
  await settle(800);
  await page.locator('input:visible').first().fill('wrong-code-0000');
  await tap('המשך');
  await page.getByText('הקוד לא תקין', { exact: false }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await page.locator('input:visible').first().fill('ABCD-EFGH-1234-5678');
  await tap('המשך');
  await page.getByText('dana@example.com', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await page.getByText('מכירים את הכתובת הזו', { exact: false }).locator('visible=true').last().waitFor();
  await page.getByText('חשבון משותף אחד', { exact: false }).locator('visible=true').last().waitFor();
  await page.getByText('קרן השתלמות טסט 2', { exact: true }).locator('visible=true').last().waitFor();
  await page.getByText('אחרי המיזוג לא יהיה לך יותר משק בית משלך', { exact: true }).locator('visible=true').last().waitFor();
  await shot('view-merge-preview');
  await page.screenshot({ path: `${SHOTS}/view-merge-preview-full.png`, fullPage: true });
  await page.locator('input:visible').nth(0).fill('מיזוג');
  await page.locator('input[type="password"]:visible').last().fill('password123');
  await tap('שליחת בקשת מיזוג');
  await page.getByText('הבקשה נשלחה', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  const req = merge.calls.find((c) => c[0] === 'request');
  if (req?.[1].confirmation !== 'מיזוג' || req?.[1].code !== 'ABCD-EFGH-1234-5678') throw new Error(`request_merge got ${JSON.stringify(req)}`);
  if (!passwordGrants.some((g) => g?.password === 'password123')) throw new Error('no fresh sign-in before the request');
  await settle(800);
  if (!merge.notices.some((n) => n.merge_id === 'm1' && n.event === 'requested')) throw new Error(`notices ${JSON.stringify(merge.notices)}`);

  // The inviter: the request shows on the household screen; approve with the password.
  merge.open = { id: 'm1', status: 'requested', role: 'inviter', code_expires_at: null, requested_at: '2026-12-25T10:00:00Z', summary: merge.preview.moves, household_name: 'הבית שלנו', other_email: 'dana@example.com', other_name: 'דנה' };
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(1000);
  await page.getByText('בקשת מיזוג מחכה לאישור שלך', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await shot('view-merge-home-banner');
  await page.getByText('בקשת מיזוג מחכה לאישור שלך', { exact: true }).locator('visible=true').last().click();
  await settle(1000);
  await page.getByText('בקשה למזג משקי בית', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await shot('view-merge-request');
  await page.locator('input[type="password"]:visible').last().fill('password123');
  await tap('אישור המיזוג');
  await page.getByText('משקי הבית מוזגו', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  if (!merge.calls.some((c) => c[0] === 'confirm' && c[1].merge_id === 'm1')) throw new Error('confirm_merge not called');
  await settle(800);
  if (!merge.notices.some((n) => n.merge_id === 'm1' && n.event === 'merged')) throw new Error(`notices ${JSON.stringify(merge.notices)}`);

  // Undo within 7 days: the word and the password; both sides are told.
  merge.last = { id: 'm1', target_household_id: HID, source_household_id: 'h-old', inviter_id: UID, invitee_id: U2, status: 'merged', code_expires_at: null, summary: merge.preview.moves, created_at: '2026-12-24T09:00:00Z', requested_at: '2026-12-24T09:30:00Z', merged_at: new Date(Date.now() - 86400000).toISOString() };
  await page.goto(`${BASE}/settings/household`, { waitUntil: 'networkidle' });
  await settle(1000);
  await page.getByText('אפשר לבטל את המיזוג עד', { exact: false }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await tap('ביטול המיזוג');
  await page.getByText('מה יקרה בביטול', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  await page.locator('input:not([type="password"]):visible').last().fill('ביטול');
  await page.locator('input[type="password"]:visible').last().fill('password123');
  await shot('view-merge-undo');
  await tap('ביטול המיזוג');
  await page.getByText('המיזוג בוטל', { exact: true }).locator('visible=true').last().waitFor({ timeout: 5000 });
  const undo = merge.calls.find((c) => c[0] === 'undo');
  if (undo?.[1].merge_id !== 'm1' || undo?.[1].confirmation !== 'ביטול') throw new Error(`undo_merge got ${JSON.stringify(undo)}`);
  await settle(800);
  if (!merge.notices.some((n) => n.merge_id === 'm1' && n.event === 'undone')) throw new Error(`notices ${JSON.stringify(merge.notices)}`);
  page.off('request', onReq);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await settle(800);
});

await step('sign-up: a code from the email, then a household of their own; the admin is told', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push(`page error (sign-up): ${e.message}`));
  const calls = { signup: null, verify: [], notice: 0 };
  const newUser = { id: 'u-new', aud: 'authenticated', role: 'authenticated', email: 'new@example.com', created_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} };
  await p2.route('**/api/signup', (route) => {
    calls.notice++;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ notified: true }) });
  });
  await p2.route('https://mock.supabase.co/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(x) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path === '/auth/v1/signup') {
      calls.signup = req.postDataJSON();
      return json(newUser); // email confirmation on: a user, no session
    }
    if (path === '/auth/v1/verify') {
      const body = req.postDataJSON();
      calls.verify.push(body);
      if (body.token !== '123456') return json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
      return json({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r2', user: newUser });
    }
    if (path === '/auth/v1/user') return json(newUser);
    if (path.startsWith('/auth/v1/')) return json({});
    return json([]); // a brand-new user: no household, no data
  });
  await p2.goto(BASE, { waitUntil: 'networkidle' });
  await p2.getByText('אין לך משתמש? הרשמה', { exact: true }).click();
  const inputs = p2.locator('input');
  await inputs.nth(0).fill('new@example.com');
  await inputs.nth(1).fill('a-long-password-1');
  await p2.getByText('יצירת משתמש', { exact: true }).click();
  await p2.getByText('אימות האימייל').waitFor({ timeout: 5000 });
  if (calls.signup?.email !== 'new@example.com') throw new Error(`sign-up sent: ${JSON.stringify(calls.signup)}`);
  await p2.screenshot({ path: `${SHOTS}/view-signup-code.png` });
  await p2.locator('input').first().fill('111111');
  await p2.getByText('אישור', { exact: true }).click();
  await p2.getByText('הקוד שגוי או שפג תוקפו').waitFor({ timeout: 5000 });
  await p2.locator('input').first().fill('123456');
  await p2.getByText('אישור', { exact: true }).click();
  await p2.waitForTimeout(2500);
  const last = calls.verify.at(-1);
  if (last?.type !== 'email' || last?.email !== 'new@example.com') throw new Error(`verify sent: ${JSON.stringify(last)}`);
  if (calls.notice !== 1) throw new Error(`admin notice calls: ${calls.notice}`);
  await p2.getByText('אימות האימייל').waitFor({ state: 'detached', timeout: 5000 });
  await p2.screenshot({ path: `${SHOTS}/view-signup-done.png` });
  // The name fields must not look like password fields to browsers / password managers.
  const nameInputs = await p2.locator('input:visible').evaluateAll((els) => els.map((e) => [e.type, e.autocomplete, e.dataset.lpignore]));
  if (!nameInputs.length || nameInputs.some(([type, ac, lp]) => type === 'password' || /password/.test(ac) || lp !== 'true'))
    throw new Error(`onboarding inputs look like passwords: ${JSON.stringify(nameInputs)}`);
  await ctx.close();
});

await step('admin screen: "ניהול" only for the admin, counts only', async () => {
  await page.goto(BASE, { waitUntil: 'load' });
  await settle(1500);
  await page.locator('[aria-label="תפריט"]:not([inert] *):visible').last().click();
  await settle(500);
  if (await page.getByRole('menuitem', { name: 'ניהול' }).count()) throw new Error('"ניהול" shown to a regular user');
  await page.getByLabel('סגירת התפריט').last().click({ position: { x: 20, y: 600 } });
  await settle(300);
  // A regular user who opens the address directly: the server says no.
  await page.goto(`${BASE}/admin`, { waitUntil: 'load' });
  await page.getByText('אין הרשאה.').last().waitFor({ timeout: 6000 });
  // The admin.
  adminApi.isAdmin = true;
  await page.goto(BASE, { waitUntil: 'load' });
  await settle(1500);
  await page.locator('[aria-label="תפריט"]:not([inert] *):visible').last().click();
  await settle(500);
  await page.getByRole('menuitem', { name: 'ניהול' }).last().waitFor({ timeout: 5000 });
  const order = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent.trim()));
  const at = (label) => order.findIndex((t) => t.includes(label));
  if (at('ניהול') !== at('הגדרות') + 1) throw new Error(`"ניהול" not right under "הגדרות": ${order.join(', ')}`);
  await page.getByRole('menuitem', { name: 'ניהול' }).last().click();
  await page.getByText('itay@test.invalid').last().waitFor({ timeout: 5000 });
  await page.getByText('7 חשבונות').last().waitFor({ timeout: 3000 });
  await page.getByText('עוד לא נכנס').last().waitFor({ timeout: 3000 });
  await page.getByText('פעילות אחרונה').last().waitFor({ timeout: 3000 });
  const text = await page.evaluate(() => document.body.innerText);
  if (/₪/.test(text.split('ניהול').slice(1).join(''))) throw new Error('an amount on the admin screen');
  if (!adminApi.calls.includes('users')) throw new Error('admin users not requested');
  await shot('view-admin');
  adminApi.isAdmin = false;
});

await step('popups close cleanly, also with Reduce Motion on (a stuck backdrop froze the app)', async () => {
  await page.goto(BASE, { waitUntil: 'load' });
  await settle(1500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (let i = 0; i < 3; i++) {
    await page.locator('[aria-label="תפריט"]:not([inert] *):visible').last().click();
    await settle(300);
    await page.getByLabel('סגירת התפריט').last().click({ position: { x: 20, y: 600 } });
    await settle(300);
  }
  // The + sheet: open, pick nothing, close; then the tab bar must still take taps.
  await page.locator('[aria-label="הוספה"]:visible').last().click();
  await settle(300);
  await page.getByRole('button', { name: 'סגירה' }).last().click();
  await settle(400);
  const blocking = await page.evaluate(() =>
    [...document.querySelectorAll('div')].filter((d) => {
      const st = getComputedStyle(d);
      return /rgba\(0, 0, 0, 0\.\d+\)/.test(st.backgroundColor) && d.getBoundingClientRect().height > 300 && st.display !== 'none' && st.visibility !== 'hidden';
    }).length,
  );
  if (blocking) throw new Error(`${blocking} dark backdrop(s) left on screen`);
  await page.locator('[role="tab"][aria-label^="הון"]').click({ timeout: 3000 });
  await settle(500);
  await page.locator('[role="tab"][aria-label^="דף הבית"]').click({ timeout: 3000 });
  await settle(500);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

await browser.close();

if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nall good (screenshots in ${SHOTS})`);
