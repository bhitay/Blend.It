// The chat button in the tab headers, next to the eye: opens the assistant (app/chat.tsx).

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { colors } from './ui';

export default function ChatButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="עוזר"
      onPress={() => router.push('/chat')}
      hitSlop={10}
      style={({ pressed }) => ({ paddingHorizontal: 6, opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name="chatbubble-ellipses-outline" size={22} color={colors.primary} />
    </Pressable>
  );
}
