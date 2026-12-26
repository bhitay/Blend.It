// Vercel server function: POST /api/analyze
//
// The only place that talks to Claude. The Anthropic API key lives in the
// ANTHROPIC_API_KEY environment variable on Vercel and never reaches the phone.
// Callers must be signed in to BlendIt (Supabase access token in Authorization).
//
// Tasks:
//   table       – first rows of a bank / card Excel export → how to read its columns
//   document    – a PDF report (pension, study fund, mortgage …) → the figures in it
//   categorize  – merchant names → category, fixed/variable, transfer
//   advise      – "analyze only": insights on a file the user does NOT save (a PDF report, or a
//                 spending digest computed on the device from a bank / card export). Nothing is stored.

import Anthropic from '@anthropic-ai/sdk';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { createClient } from '@supabase/supabase-js';
import { adviceSchema, categorizeSchema, documentSchema, emptyStringsToNull, scrubReport, tableSchema } from './_schemas';

const MODEL = 'claude-opus-5-5';
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

// --- prompts -------------------------------------------------------------------

const SYSTEM = `You help an Israeli family's personal-finance app read their own financial files.
Files come from Israeli banks, credit-card companies, pension funds and insurers, mostly in Hebrew.
Be precise with numbers and column positions; never invent values — use null when something is not in the input.`;

const TABLE_PROMPT = `Below are the first rows of a spreadsheet the user exported (each row is a JSON array of cell values; empty cells are "").
Identify what the file is and how to read every transaction row from it: the header row, which column (0-based) holds each field,
the date format, and the sign convention for amounts. For credit cards, use the charged amount in ILS (סכום חיוב) as the amount column,
and the original amount/currency columns for foreign transactions.`;

const DOCUMENT_PROMPT = `This is a financial report the user downloaded (e.g. a quarterly pension / study-fund report, a mortgage balance statement,
a loan statement or a payslip). Extract the figures. If the report covers several separate products or accounts (e.g. a pension fund
and a study fund from the same company, or two policies), return one entry per product; otherwise return exactly one entry.
report_type: provident = קופת גמל (תגמולים / פיצויים), investment_provident = קופת גמל להשקעה, child_savings = חיסכון לכל ילד,
managers_insurance = ביטוח מנהלים, insurance = פוליסת חיסכון or other insurance product. Percentages as numbers (0.22 means 0.22%). Amounts in ILS.
Privacy: the app stores what you return. Do not copy personal details into any text field — no names of people, employers or
agents, no ID / account / policy / phone numbers, no addresses, no salary amounts. Only owner_name and account_hint may hold the
holder's name and the last 4 digits of the account.`;

const CATEGORIZE_PROMPT = `Categorize each merchant / transaction description from Israeli bank and credit-card statements.
- category: the best fit from the allowed list.
- is_fixed: true for recurring fixed costs (rent, mortgage, arnona, utilities, insurance, phone/internet, subscriptions, kindergarten, loans, standing orders).
- is_transfer: true when the line is not real spending or income — a credit-card bill paid from the bank account (ישראכרט, מקס, כאל, אמריקן אקספרס, לאומי קארד),
  a transfer between the family's own accounts, or a deposit into savings/investments. Use a transfer category for these.
Return one item per input merchant, with the merchant string copied exactly.`;

const ADVISE_PROMPT = `The user uploaded this file only to get your insights; the app does not save it.
Act as a careful, independent Israeli personal-finance advisor talking to a family. Write everything in natural, plain Hebrew.
- Pension / study fund / provident / insurance reports: management fees vs. what is common and negotiable in Israel today
  (e.g. pension fund fees on balance around 0.1%–0.3% and on deposits around 1%–2%), returns vs. the track's peers, the investment track
  vs. age and risk, insurance coverage in pension, liquidity dates, deposits that look missing or irregular.
- Investment portfolio / holdings (תיק ני"ע, דוח אחזקות): diversification and concentration (single stocks, sectors, issuers
  over ~10% of the portfolio), Israel vs. global exposure and currency (USD) exposure, cash sitting idle, the cost of each holding
  (fund / ETF expense ratios — an index fund or ETF around 0.1%–0.3% vs. active funds of 0.5%–1.5%+), bank custody / management
  fees (דמי ניהול / דמי משמרת, often negotiable or avoidable at a cheaper broker), holdings with large gains or losses and the 25% capital
  gains tax (losses can offset gains in the same year), overlapping funds that hold the same index, and the overall risk vs. stocks / bonds mix.
  Compute shares of the total yourself from the values in the file.
- Mortgage / loan statements: the mix of tracks, interest rates vs. today's market, indexation risk, whether refinancing (מחזור) may be worth checking.
- Bank / card spending digests: where the money goes, fixed vs. variable, subscriptions and fees that can be cut, savings rate, anything unusual.
Focus on what matters most: 3–6 findings, each about one specific topic. People don't read long text: write like a dashboard, short bullets with the numbers from the file, no filler or general explanations. Give both strengths (good) and
things to improve (warn), each improvement with one clear next step. When unsure, say what to check instead of guessing.
This is general information, not regulated personal advice: suggest consulting a licensed advisor before big moves, briefly, at most once.
Privacy: never repeat names of people, employers or agents, ID / account / policy / phone numbers, or addresses.`;

/** Same advice, for an account saved earlier: built from the figures the app kept, not the original file. */
const ACCOUNT_ADVISE_PROMPT = ADVISE_PROMPT.replace(
  'The user uploaded this file only to get your insights; the app does not save it.',
  `The family asks for fresh insights on one of their saved accounts. The original report file is not stored: you get the figures
the app saved from the latest report, the balance over time and, for a bank account or card, a digest of the saved transactions.
Use the balance history for trends (growth, deposits that seem to have stopped, debt paid down). If something important can't be
judged from these figures (e.g. single holdings of a portfolio), say briefly what to check in the next report instead of guessing.`,
);

// --- handler -------------------------------------------------------------------

type Body =
  | { task: 'table'; fileName: string; rows: string[][] }
  | { task: 'document'; fileName: string; pdfBase64?: string; sheets?: { name: string; rows: string[][] }[]; expected?: string }
  | { task: 'categorize'; merchants: { name: string; source: string }[] }
  | { task: 'advise'; fileName: string; pdfBase64?: string; sheets?: { name: string; rows: string[][] }[]; digest?: unknown; account?: unknown };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Calls per user per day. A month's uploads take a few dozen at most. */
const DAILY_LIMIT = 100;

/**
 * Only members of a household may use the AI, and only up to DAILY_LIMIT calls a day.
 * The check runs in the database with the caller's own token (use_api_quota, migration 0003),
 * so an invalid or expired token, a user without a household, or a session that still owes
 * the two-step code is refused.
 */
async function checkAccess(request: Request): Promise<Response | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY?.trim();
  if (!url || !key) return json(500, { error: 'Supabase is not configured on the server.' });
  if (!token) return json(401, { error: 'Not signed in.' });
  const supabase = createClient(new URL(url).origin, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.rpc('use_api_quota', { daily_limit: DAILY_LIMIT });
  if (error) return json(401, { error: 'Not signed in.' });
  if (data === 'not_member') return json(403, { error: 'Only household members can use this.' });
  if (data === 'limit') return json(429, { error: 'הגעתם למכסת הניתוחים היומית. נסו שוב מחר.' });
  return null;
}

async function ask<T>(
  content: Anthropic.Beta.Messages.BetaContentBlockParam[],
  schema: Parameters<typeof betaJSONSchemaOutputFormat>[0],
  effort: 'low' | 'medium' | 'high',
): Promise<T> {
  const response = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: betaJSONSchemaOutputFormat(schema) },
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason === 'refusal') throw new HttpError(422, 'Claude declined to process this file.');
  if (response.stop_reason === 'max_tokens') throw new HttpError(422, 'The file is too large to analyze in one go.');
  if (!response.parsed_output) throw new HttpError(502, 'Could not parse the model response.');
  return emptyStringsToNull(response.parsed_output) as T;
}

/**
 * The user uploaded this from a specific product's heading. A hint only: the report decides,
 * and the app asks the user about anything that doesn't match.
 */
function expectedLine(expected: string | undefined): string {
  const label = expected && EXPECTED_LABELS[expected];
  return label ? `\nThe user uploaded this as a ${label} report. Still classify each product by what the report actually shows.` : '';
}

const EXPECTED_LABELS: Record<string, string> = {
  pension: 'pension fund (קרן פנסיה)',
  managers_insurance: 'managers insurance (ביטוח מנהלים)',
  insurance: 'savings policy (פוליסת חיסכון)',
  study_fund: 'study fund (קרן השתלמות)',
  provident: 'provident fund (קופת גמל)',
  investment_provident: 'investment provident fund (קופת גמל להשקעה)',
  child_savings: 'child savings (חיסכון לכל ילד)',
  investment: 'investment portfolio (תיק השקעות)',
  mortgage: 'mortgage (משכנתא)',
  loan: 'loan (הלוואה)',
};

/** An Excel report as text for the model: up to 4 sheets, 400 rows each, cells cut to a sane length. */
function sheetsText(sheets: { name: string; rows: string[][] }[] | undefined): string {
  if (!Array.isArray(sheets) || sheets.length === 0) return '';
  return sheets
    .slice(0, 4)
    .map((sh) => {
      const rows = (sh.rows ?? []).slice(0, 400).map((r) => (r ?? []).slice(0, 40).map((c) => String(c ?? '').slice(0, 200)));
      return `## Sheet: ${String(sh.name ?? '').slice(0, 60)}\n${rows.map((r) => r.join(' | ')).join('\n')}`;
    })
    .join('\n\n');
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json(500, { error: 'ANTHROPIC_API_KEY is not set on the server.' });
  const denied = await checkAccess(request);
  if (denied) return denied;

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return json(400, { error: 'Invalid JSON body.' });
  }
  if (!body || typeof body !== 'object') return json(400, { error: 'Invalid JSON body.' });

  const fileName = 'fileName' in body ? String(body.fileName ?? '').slice(0, 120) : '';

  try {
    switch (body.task) {
      case 'table': {
        const rows = (body.rows ?? []).slice(0, 40).map((r) => r.slice(0, 30).map((c) => String(c ?? '').slice(0, 120)));
        const result = await ask(
          [{ type: 'text', text: `${TABLE_PROMPT}\n\nFile name: ${fileName}\n\n${rows.map((r, i) => `${i}: ${JSON.stringify(r)}`).join('\n')}` }],
          tableSchema,
          'medium',
        );
        return json(200, result);
      }
      case 'document': {
        // The report as a PDF, or as an Excel export (e.g. holdings from a bank's site) sent as tables.
        const table = sheetsText(body.sheets);
        if (!body.pdfBase64 && !table) return json(400, { error: 'Missing PDF.' });
        const prompt = `${DOCUMENT_PROMPT}${expectedLine(body.expected)}\n\nFile name: ${fileName}`;
        const result = await ask(
          body.pdfBase64
            ? [
                { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.pdfBase64 } },
                { type: 'text', text: prompt },
              ]
            : [{ type: 'text', text: `${prompt}\n\nThe report is a spreadsheet export. Its sheets, one row per line:\n\n${table}` }],
          documentSchema,
          'high',
        );
        const products = ((result as { products?: Record<string, unknown>[] }).products ?? []).map((p) => scrubReport(p));
        return json(200, { products });
      }
      case 'categorize': {
        const merchants = (body.merchants ?? []).slice(0, 300);
        if (merchants.length === 0) return json(200, { items: [] });
        const list = merchants.map((m) => `${m?.source === 'bank' ? '[bank]' : '[card]'} ${String(m?.name ?? '').slice(0, 120)}`).join('\n');
        const result = await ask(
          [{ type: 'text', text: `${CATEGORIZE_PROMPT}\n\nMerchants (prefix shows where the line came from; do not include the prefix in "merchant"):\n${list}` }],
          categorizeSchema,
          'low',
        );
        return json(200, result);
      }
      case 'advise': {
        const fileLine = `File name: ${fileName}`;
        let content: Anthropic.Beta.Messages.BetaContentBlockParam[];
        if (body.pdfBase64) {
          content = [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.pdfBase64 } },
            { type: 'text', text: `${ADVISE_PROMPT}\n\n${fileLine}` },
          ];
        } else if (sheetsText(body.sheets)) {
          // A report exported as Excel (e.g. holdings), sent as tables.
          content = [{ type: 'text', text: `${ADVISE_PROMPT}\n\nThe file is a spreadsheet export of a report. Its sheets, one row per line:\n\n${sheetsText(body.sheets)}\n\n${fileLine}` }];
        } else if (body.account && typeof body.account === 'object') {
          // An account the family saved earlier: the original file isn't stored, only what the app kept.
          const account = JSON.stringify(body.account).slice(0, 12000);
          const digest = body.digest && typeof body.digest === 'object' ? JSON.stringify(body.digest).slice(0, 20000) : null;
          content = [
            {
              type: 'text',
              text: `${ACCOUNT_ADVISE_PROMPT}\n\nWhat the app saved for this account (amounts in ILS):\n${account}${
                digest ? `\n\nSpending digest of the saved transactions (expenses positive):\n${digest}` : ''
              }`,
            },
          ];
        } else if (body.digest && typeof body.digest === 'object') {
          const digest = JSON.stringify(body.digest).slice(0, 20000);
          content = [
            {
              type: 'text',
              text: `${ADVISE_PROMPT}\n\nThis is a summary the app computed on the device from a bank / credit-card export (amounts in ILS, expenses positive):\n${digest}\n\n${fileLine}`,
            },
          ];
        } else {
          return json(400, { error: 'Missing file.' });
        }
        const result = await ask(content, adviceSchema, 'high');
        return json(200, result); // shown once to the user, never stored
      }
      default:
        return json(400, { error: 'Unknown task.' });
    }
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'Too many requests to Claude, try again in a minute.' });
    if (e instanceof Anthropic.AuthenticationError) return json(500, { error: 'The ANTHROPIC_API_KEY on the server is invalid.' });
    // Details stay in the server log; the browser gets a short message (no internals).
    console.error('analyze failed', body.task, e instanceof Anthropic.APIError ? e.status : '', (e as Error)?.message);
    if (e instanceof Anthropic.APIError) return json(502, { error: `שגיאה בשירות ה-AI (${e.status ?? '?'}). נסו שוב בעוד רגע.` });
    return json(500, { error: 'משהו השתבש בניתוח. נסו שוב.' });
  }
}
