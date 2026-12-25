// Asks the in-app assistant (api/chat.ts). The conversation lives only on this screen:
// nothing is saved, and only the last few turns are sent with each question.

import { HISTORY_LIMIT, isAllowedHref, type ChatAction, type ChatMessage } from './chat';
import { AI_TIMEOUT_MS, fetchWithTimeout } from './net';
import { supabase } from './supabase';

// Same origin on web (Vercel serves the app and /api). A native build sets EXPO_PUBLIC_API_URL.
const API_BASE = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';

export type AssistantReply = { text: string; action: ChatAction | null };

export async function askAssistant(messages: ChatMessage[]): Promise<AssistantReply> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('צריך להתחבר מחדש');
  const res = await fetchWithTimeout(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages: messages.slice(-HISTORY_LIMIT) }),
 }, AI_TIMEOUT_MS);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error ?? `שגיאת שרת (${res.status})`);
  const action = payload.action && isAllowedHref(payload.action.href) && typeof payload.action.label === 'string' ? (payload.action as ChatAction) : null;
  return { text: String(payload.text ?? ''), action };
}
