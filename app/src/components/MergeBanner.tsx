import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { fetchOpenMerge, type OpenMerge } from '@/lib/api';
import { colors, Text } from './ui';

/** On the home screen: a merge request waiting (for me to approve, or for the other side). */
export default function MergeBanner() {
  const [open, setOpen] = useState<OpenMerge | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchOpenMerge()
        .then((m) => live && setOpen(m))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );
  if (!open || open.status !== 'requested') return null;
  const mine = open.role === 'inviter';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mine ? 'בקשת מיזוג מחכה לאישור שלך' : 'ממתין לאישור המיזוג'}
      onPress={() => router.push('/settings/household')}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: 16,
        borderWidth: 1,
        backgroundColor: mine ? colors.warnBg : colors.infoBg,
        borderColor: mine ? colors.warnBorder : colors.infoBg,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name="git-merge-outline" size={24} color={mine ? colors.warning : colors.info} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700', color: mine ? colors.warning : colors.info }}>
          {mine ? 'בקשת מיזוג מחכה לאישור שלך' : 'ממתין לאישור המיזוג'}
        </Text>
        <Text style={{ fontSize: 13, color: colors.secondaryText }}>{mine ? 'לפרטים ולאישור או דחייה' : 'אפשר לבטל במסך משק הבית'}</Text>
      </View>
      <Ionicons name="chevron-back" size={18} color={colors.muted} />
    </Pressable>
  );
}
