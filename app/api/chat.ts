// Vercel server function: POST /api/chat
//
// The in-app assistant. Answers questions about the family's own accounts, insurance and future
// plans, and explains where things are done in the app (with a button to open the screen).
//
// Guardrails:
// - The caller must be signed in; each question counts toward the same daily quota as /api/analyze.
// - Every database read uses the caller's own token, so the household rules (RLS) apply exactly as in
//   the app. No service key here.
// - The model has only fixed, read-only tools. It never writes SQL and can't change anything.
// - It gets only what a tool returns, trimmed in src/lib/chat.ts (no account names or numbers,
//   no notes, no ID or policy numbers). The conversation isn't stored: the phone sends the
//   last few turns with each question.

import Anthropic from '@anthropic-ai/sdk';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  accountFacts,
  planFacts,
  policyFacts,
  resolveScreen,
  SCREEN_IDS,
  screensForPrompt,
  trimHistory,
  type AccountRow,
  type ChatAction,
  type MemberLite,
  type PolicyRow,
} from '../src/lib/chat';
import type { Plan } from '../src/lib/plans';

/** One line to switch to Sonnet ('claude-sonnet-5-6') if the Hebrew answers aren't good enough. */
const CHAT_MODEL = 'claude-haiku-5-5';
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

/** Shared with /api/analyze (use_api_quota counts both). */
const DAILY_LIMIT = 100;
/** Model calls per question (a tool round or two, then the answer). */
const MAX_ROUNDS = 4;

const SYSTEM = `You are the assistant inside BlendIt, an Israeli family's personal-finance app. Answer in short, natural Hebrew.
Formatting: the chat shows plain text. You may use **bold** for a few key words and lines starting with "- " for a list; nothing else (no headings, tables, links or other markdown).

What you can do:
1. Answer questions about this family's own accounts, insurance policies and future plans. Always look them up with the tools; never guess.
   Amounts are in ILS: write them like "12,500 ₪". If something isn't in the app, say so and suggest uploading the report.
2. Explain where something is done in the app, and offer to open the screen with open_screen. Call open_screen at most once, for the single most useful screen.

How the app works:
- Bottom bar: בית, הון, + (middle), תזרים, ביטוחים. The ☰ menu at the top has תכניות לעתיד, בני משפחה, תזכורות, הגדרות.
- Uploading a report or file (pension, study fund, provident, investments, mortgage, bank or card Excel): tap + at the bottom,
  choose whose it is and what it is (or "זהה לבד"), then "העלאת קובץ". The app reads it and shows a card to confirm before saving.
  Each heading in the הון tab also has an upload button. To update one account, open it and use the ⋯ menu.
- Insurance report: export the Excel from the הר הביטוח site, then ביטוחים → ייבוא מהר הביטוח (screen insurance_import).
- Card / bank spending: upload the Excel in תזרים or with +. Recurring income: תזרים → הכנסה קבועה.
- Insights: monthly income / expense insights (savings rate, category jumps, recurring charges, bank fees) are in תזרים.
  The הון tab shows only the accounts. Savings insights (management fees, returns, study fund liquidity) are inside each account:
  open it from הון → "תובנות": what to improve (with the yearly cost of high fees), the report's own points ("מהדוח"), and one thing that's good. Insurance insights are in ביטוחים.
- ניהול (in the ☰ menu) exists only for the app's admin: a list of users with sign-up and last activity dates and counts. Other users don't have it.
- Credit cards are in תזרים, not in הון. Their balance is the month's charges, so it counts in neither the net worth nor התחייבויות
  (which holds only loans; mortgages are under נדל"ן ומשכנתאות).
- A red number on a bottom tab = updates waiting there, now or within days: bank and card statements on תזרים, refreshing the insurance list from הר הביטוח on ביטוחים, everything else on הון. The yellow / red card at the top of that tab (and of the home screen) lists them, each with an upload button.
- Reminders: ☰ → תזכורות (screen reminders). At the top, whether to also get them by email (each person for themselves).
  Below, every kind of report and insurance, each with "כל כמה זמן" (monthly / quarterly / yearly / no reminder) and
  "מתי להזכיר" (on the day, 3 days, a week, two weeks, a month, two months, 3 months before, or don't remind).
  Defaults: monthly reports 3 days before, quarterly a week, yearly a month, insurance once a year, two months before.
  The "!" next to the הדוחות title explains it. Email (if on): exactly one email per report, at the chosen time
  (e.g. 3 days before, a week before, or on the day), no repeats; "don't remind" sends nothing. Shared by the whole household.
- This assistant: the round button with the little robot (its name is בלנדי) at the bottom right, above the tab bar.
- Hiding amounts: the eye icon at the top. Light / dark mode: הגדרות → תצוגה.
- Family members: ☰ → הגדרות → משק הבית (screen household). Tap a member's circle to pick their color; colors are personal (only you see your choice, each member picks their own). Someone with no data of their own joins with an invite code (הוספת חבר).
- Merging two households (two user accounts that each already have data), on the same screen, card "מיזוג עם משק בית אחר":
  1. Whoever will manage the shared household, while alone in theirs, taps "יצירת קוד מיזוג": a one-time code, valid 30 minutes. They send it to the other person.
  2. The other person taps "יש לי קוד מיזוג", enters it and sees exactly what moves (each account, policy, income and plan by type and name, no amounts) and the inviter's email. To send the request they type "מיזוג" and their password.
  3. The inviter sees the request on the home screen and in משק הבית, and approves with their password (or declines). Only then does anything move. A full backup is kept first.
  After the merge there is one shared household: the inviter manages it, the other person is a member and no longer has a household of their own. A joint account that both had (same account number) becomes one, without duplicates.
  Either side can undo within 7 days (משק הבית → "ביטול המיזוג", type "ביטול" and the password): the other person gets their household back with everything they brought.
  A household holds up to 2 people for now.

Screens open_screen can open:
${screensForPrompt()}

Rules: you can only read; you can't change, delete or save anything, and nothing can be uploaded through the chat yet (send them to the right screen).
Stay on the family's finances and the app. This is general information, not regulated personal advice.
Never ask for or repeat passwords, ID numbers, account numbers or policy numbers.`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_accounts',
    description:
      'The family\'s accounts and products: type (e.g. קרן השתלמות, קרן פנסיה, עו"ש, משכנתא), institution, owner, latest balance and date, and figures from the latest report (deposits, fees, returns, liquidity date). Debts have is_debt. Each has a ref for open_screen.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_insurance',
    description: 'The family\'s insurance policies: type, insurer, product, who is insured, monthly premium, coverage and renewal date.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_plans',
    description: 'The family\'s future plans: goal, target amount and date, saved so far, monthly contribution vs what is needed, status.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'open_screen',
    description: 'Shows the user a button that opens a screen in the app. Use it when they ask where something is or how to do something.',
    input_schema: {
      type: 'object',
      properties: {
        screen: { type: 'string', enum: SCREEN_IDS },
        account_ref: { type: 'string', description: 'Only for screen "account": the ref from get_accounts.' },
      },
      required: ['screen'],
      additionalProperties: false,
    },
  },
];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Signed-in household member within the daily quota → a database client that acts as them. */
async function signedIn(request: Request): Promise<{ db: SupabaseClient; householdId: string }> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY?.trim();
  if (!url || !key) throw new HttpError(500, 'Supabase is not configured on the server.');
  if (!token) throw new HttpError(401, 'צריך להתחבר מחדש');
  const db = createClient(new URL(url).origin, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: quota, error } = await db.rpc('use_api_quota', { daily_limit: DAILY_LIMIT });
  if (error) throw new HttpError(401, 'צריך להתחבר מחדש');
  if (quota === 'not_member') throw new HttpError(403, 'רק בני משפחה יכולים להשתמש בעוזר.');
  if (quota === 'limit') throw new HttpError(429, 'הגעתם למכסה היומית. נסו שוב מחר.');
  const { data: user } = await db.auth.getUser(token);
  const userId = user.user?.id;
  if (!userId) throw new HttpError(401, 'צריך להתחבר מחדש');
  const { data: membership } = await db.from('household_members').select('household_id').eq('user_id', userId).order('joined_at').limit(1).maybeSingle();
  if (!membership) throw new HttpError(403, 'רק בני משפחה יכולים להשתמש בעוזר.');
  return { db, householdId: membership.household_id as string };
}

/** Runs the tools against the database as the caller. Loads members and accounts once per question. */
function toolRunner(db: SupabaseClient, householdId: string) {
  let members: Promise<MemberLite[]> | null = null;
  let accounts: Promise<AccountRow[]> | null = null;
  let refs: Record<string, string> = {};
  let action: ChatAction | null = null;

  const read = async <T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> => {
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as T;
  };
  const loadMembers = () =>
    (members ??= read<MemberLite[]>(db.from('household_members').select('user_id, display_name').eq('household_id', householdId)));
  const loadAccounts = () =>
    (accounts ??= read<AccountRow[]>(
      db
        .from('account_balances')
        .select('id, owner_user_id, kind, institution, is_liability, balance, balance_as_of, details')
        .eq('household_id', householdId)
        .eq('archived', false)
        .order('created_at'),
    ).then((rows) => rows.map((a) => ({ ...a, balance: a.balance == null ? null : Number(a.balance) }))));

  async function run(name: string, input: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'get_accounts': {
        const result = accountFacts(await loadAccounts(), await loadMembers());
        refs = result.refs;
        return result.facts;
      }
      case 'get_insurance': {
        const rows = await read<PolicyRow[]>(
          db
            .from('insurance_policies')
            .select('owner_user_id, insured_label, type, insurer, product, premium, premium_period, coverage, renewal_date')
            .eq('household_id', householdId)
            .order('type'),
        );
        return policyFacts(rows, await loadMembers());
      }
      case 'get_plans': {
        const rows = await read<Plan[]>(db.from('future_plans').select('*').eq('household_id', householdId).order('created_at'));
        const plans = rows.map((p) => ({
          ...p,
          target_amount: Number(p.target_amount),
          saved_amount: Number(p.saved_amount ?? 0),
          monthly_contribution: p.monthly_contribution == null ? null : Number(p.monthly_contribution),
        }));
        const balances: Record<string, number | null> = {};
        if (plans.some((p) => p.account_id)) for (const a of await loadAccounts()) balances[a.id] = a.balance;
        return planFacts(plans, balances, new Date().toISOString().slice(0, 10));
      }
      case 'open_screen': {
        if (input.screen === 'account' && !Object.keys(refs).length) refs = accountFacts(await loadAccounts(), await loadMembers()).refs;
        const found = resolveScreen(input.screen, input.account_ref, refs);
        if (!found) return { error: 'Not a screen this app has. Pick one from the list.' };
        action = found;
        return { shown: found.label };
      }
      default:
        return { error: 'Unknown tool.' };
    }
  }
  return { run, action: () => action };
}

export async function POST(request: Request): Promise<Response> {
  let body: { messages?: unknown };
  try {
    body = await request.json();
  } catch {
    return json(400, { error: 'Invalid JSON.' });
  }
  const history = trimHistory(body.messages);
  if (!history) return json(400, { error: 'No question.' });

  try {
    const { db, householdId } = await signedIn(request);
    const tools = toolRunner(db, householdId);
    const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.text }));

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const last = round === MAX_ROUNDS - 1;
      const response = await anthropic.messages.create({
        model: CHAT_MODEL,
        max_tokens: 4000,
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        tools: TOOLS,
        // The last round must answer in words.
        tool_choice: last ? { type: 'none' } : { type: 'auto' },
        output_config: { effort: 'low' },
        messages,
      });
      if (response.stop_reason === 'refusal') return json(200, { text: 'על זה אני לא יכול לענות. אפשר לשאול על החשבונות, הביטוחים והתכניות שלכם, או איפה עושים משהו באפליקציה.' });
      if (response.stop_reason === 'tool_use') {
        messages.push({ role: 'assistant', content: response.content });
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const block of response.content) {
          if (block.type !== 'tool_use') continue;
          try {
            const out = await tools.run(block.name, (block.input ?? {}) as Record<string, unknown>);
            results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out) });
          } catch {
            results.push({ type: 'tool_result', tool_use_id: block.id, content: 'Could not read this right now.', is_error: true });
          }
        }
        messages.push({ role: 'user', content: results });
        continue;
      }
      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      return json(200, { text: text || 'לא הצלחתי לענות על זה. נסו לנסח אחרת.', action: tools.action() });
    }
    return json(200, { text: 'לא הצלחתי לענות על זה. נסו לנסח אחרת.', action: tools.action() });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    if (e instanceof Anthropic.AuthenticationError) return json(500, { error: 'מפתח ה-AI בשרת לא תקין.' });
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'העוזר עמוס כרגע. נסו שוב בעוד דקה.' });
    console.error('chat failed', e);
    return json(500, { error: 'משהו השתבש. נסו שוב.' });
  }
}
