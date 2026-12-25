// The assistant's button (app/chat.tsx): a round button floating at the bottom right, just above
// the tab bar, like the chat bubble on most sites and apps. Drawn by GlassTabBar, so it's on every
// tab and nowhere else; screens leave room for it at the bottom (styles.screenContent).

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { colors } from './ui';

export const CHAT_BUTTON_SIZE = 52;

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
        backgroundColor: colors.primary,
        shadowColor: '#000',
        shadowOpacity: 0.22,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
    </Pressable>
  );
}
