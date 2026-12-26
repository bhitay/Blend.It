// The assistant's button (app/chat.tsx): a round button floating at the bottom right, just above
// the tab bar, like the chat bubble on most sites and apps. Drawn by GlassTabBar, so it's on every
// tab and nowhere else; screens leave room for it at the bottom (styles.screenContent).
// The face on it is בלנדי, the assistant's mascot (components/BlendyBot.ts).

import { router } from 'expo-router';
import { Image, Pressable, View } from 'react-native';
import { BLENDY_DARK, BLENDY_LIGHT } from './BlendyBot';
import { isDark, Text } from './ui';

export const CHAT_BUTTON_SIZE = 56;

export default function ChatButton({ bottom }: { bottom: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="עוזר AI"
      onPress={() => router.push('/chat')}
      hitSlop={6}
      style={({ pressed }) => ({
        position: 'absolute',
        // The right side (RN-web doesn't flip left/right in RTL; see GlassTabBar).
        right: 16,
        bottom,
        width: CHAT_BUTTON_SIZE,
        height: CHAT_BUTTON_SIZE,
        borderRadius: CHAT_BUTTON_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.22,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Image source={{ uri: isDark() ? BLENDY_DARK : BLENDY_LIGHT }} style={{ width: CHAT_BUTTON_SIZE, height: CHAT_BUTTON_SIZE }} accessibilityIgnoresInvertColors />
    </Pressable>
  );
}

/** The chat screen's title: בלנדי on the right of "עוזר אישי - AI" (a flex row follows RTL). */
export function ChatTitle() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Image source={{ uri: isDark() ? BLENDY_DARK : BLENDY_LIGHT }} style={{ width: 28, height: 28 }} accessibilityIgnoresInvertColors />
      <Text style={{ fontSize: 17, fontWeight: '700' }}>עוזר אישי - AI</Text>
    </View>
  );
}
