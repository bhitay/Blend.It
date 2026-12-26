// The assistant: ask about the family's accounts, insurance and plans, or where something is done
// in the app. Answers come from api/chat.ts; a "פתח" button opens a screen from a fixed list.
// Nothing here is saved: closing the screen clears the conversation.

import Ionicons from '@expo/vector-icons/Ionicons';
import { parseChatMarkdown } from '@/lib/chatMarkdown';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardInset } from '@/lib/keyboardInset';
import { PrivateText } from '@/components/PrivateText';
import { colors, fonts, styles, Text } from '@/components/ui';
import { askAssistant } from '@/lib/assistant';
import { MESSAGE_MAX_CHARS, type ChatAction, type ChatMessage } from '@/lib/chat';

type Entry = ChatMessage & { action?: ChatAction | null; error?: boolean };

const SUGGESTIONS = ['יש לנו קרן השתלמות? באיזו חברה?', 'איפה מעלים דוח ביטוח?', 'כמה אנחנו משלמים על ביטוחים בחודש?', 'איך מתקדמות התכניות שלנו?'];

export default function ChatScreen() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const keyboard = useKeyboardInset(); // web only: the input sits right above the keyboard

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const next: Entry[] = [...entries, { role: 'user', text: question }];
    setEntries(next);
    setDraft('');
    setBusy(true);
    try {
      // Failed answers aren't part of the conversation the model sees.
      const history = next.filter((e) => !e.error).map(({ role, text: t }) => ({ role, text: t }));
      const reply = await askAssistant(history);
      setEntries((cur) => [...cur, { role: 'assistant', text: reply.text, action: reply.action }]);
    } catch (e) {
      setEntries((cur) => [...cur, { role: 'assistant', text: (e as Error).message || 'משהו השתבש. נסו שוב.', error: true }]);
    } finally {
      setBusy(false);
    }
  }

  function open(action: ChatAction) {
    router.back();
    router.push(action.href as Href);
  }

  return (
    <SafeAreaView style={[styles.screen, keyboard ? { paddingBottom: keyboard } : null]} edges={keyboard ? [] : ['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {!entries.length && (
            <View style={{ gap: 12, paddingTop: 8 }}>
              <Text style={{ fontFamily: fonts.display, fontWeight: '600', fontSize: 20 }}>במה אפשר לעזור?</Text>
              <Text style={styles.muted}>
                אפשר לשאול על החשבונות, הביטוחים והתכניות שלכם, או איפה עושים משהו באפליקציה. העוזר רק קורא, לא משנה כלום, והשיחה לא נשמרת.
              </Text>
              <View style={{ gap: 8 }}>
                {SUGGESTIONS.map((s) => (
                  <Pressable
                    key={s}
                    accessibilityRole="button"
                    onPress={() => send(s)}
                    style={({ pressed }) => ({
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: pressed ? colors.subtle : colors.card,
                    })}
                  >
                    <Text>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          {entries.map((e, i) => (
            <View
              key={i}
              accessibilityLabel={e.role === 'user' ? 'השאלה שלך' : 'תשובה'}
              style={{
                alignSelf: e.role === 'user' ? 'flex-start' : 'flex-end',
                maxWidth: '88%',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 18,
                backgroundColor: e.role === 'user' ? colors.primarySoft : colors.card,
                borderWidth: e.role === 'user' ? 0 : 1,
                borderColor: colors.border,
              }}
            >
              {e.role === 'user' || e.error ? (
                <PrivateText style={{ lineHeight: 22, color: e.error ? colors.negative : colors.text }}>{e.text}</PrivateText>
              ) : (
                <AssistantText text={e.text} />
              )}
              {e.action && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`פתח: ${e.action.label}`}
                  onPress={() => open(e.action!)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    alignSelf: 'flex-start',
                    gap: 6,
                    paddingVertical: 8,
                    paddingHorizontal: 14,
                    borderRadius: 999,
                    backgroundColor: colors.primary,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>פתח: {e.action.label}</Text>
                  <Ionicons name="chevron-back" size={16} color={colors.onPrimary} />
                </Pressable>
              )}
            </View>
          ))}
          {busy && (
            <View style={{ alignSelf: 'flex-end', padding: 10 }} accessibilityLabel="העוזר כותב">
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        </ScrollView>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="מה תרצו לדעת?"
            placeholderTextColor={colors.muted}
            accessibilityLabel="שאלה לעוזר"
            multiline
            maxLength={MESSAGE_MAX_CHARS}
            onSubmitEditing={() => send(draft)}
            blurOnSubmit
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderRadius: 22,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.border,
              color: colors.text,
              fontFamily: fonts.body,
              fontSize: 16,
              textAlign: 'right',
              // Hebrew direction even while empty: otherwise the browser lays the placeholder out
              // left-to-right and its "?" lands on the right, before the sentence.
              writingDirection: 'rtl',
              ...(Platform.OS === 'web' ? ({ unicodeBidi: 'isolate' } as object) : null),
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="שליחה"
            onPress={() => send(draft)}
            disabled={busy || !draft.trim()}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.primary,
              opacity: busy || !draft.trim() ? 0.4 : pressed ? 0.85 : 1,
            })}
          >
            <Ionicons name="arrow-back" size={22} color={colors.onPrimary} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}


/** The assistant's answer: bold and bullet lists rendered, no raw markdown symbols. Amounts stay in PrivateText. */
function AssistantText({ text }: { text: string }) {
  const lines = parseChatMarkdown(text);
  return (
    <View style={{ gap: 4 }}>
      {lines.map((line, i) => {
        if (!line.spans.length) return <View key={i} style={{ height: 6 }} />;
        const body = (
          <Text style={{ flex: line.kind === 'text' ? undefined : 1, lineHeight: 22, color: colors.text }}>
            {line.spans.map((sp, j) => (
              <PrivateText key={j} style={{ lineHeight: 22, color: colors.text, fontWeight: sp.bold ? '700' : undefined }}>
                {sp.text}
              </PrivateText>
            ))}
          </Text>
        );
        if (line.kind === 'text') return <View key={i}>{body}</View>;
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Text style={{ lineHeight: 22, color: colors.muted, minWidth: 12 }}>{line.kind === 'bullet' ? '•' : line.marker}</Text>
            {body}
          </View>
        );
      })}
    </View>
  );
}
