// Insights grouped by kind: "לשיפור" first, then "מה טוב", then "כדאי לדעת".
// Short bullets instead of paragraphs; an improvement ends with one clear next step.
// Used for the AI insights on a file and for the family's monthly insights.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, Pressable, View } from 'react-native';
import { PrivateText } from './PrivateText';
import { colors, Text } from './ui';

export { toPoints } from '@/lib/quickInsights';

export type InsightItem = { level: 'warn' | 'good' | 'info'; title: string; points: string[]; action?: string | null };

type ListProps = { items: InsightItem[]; onPress?: (item: InsightItem) => void; grouped?: boolean };

type IconName = keyof typeof Ionicons.glyphMap;

function groupStyle(level: InsightItem['level']): { label: string; icon: IconName; color: string; tint: string } {
  if (level === 'warn') return { label: 'לשיפור', icon: 'trending-up', color: colors.warning, tint: colors.warnBg };
  if (level === 'good') return { label: 'מה טוב', icon: 'checkmark-circle', color: colors.positive, tint: colors.goodBg };
  return { label: 'כדאי לדעת', icon: 'information-circle', color: colors.info, tint: colors.infoBg };
}

const ORDER: InsightItem['level'][] = ['warn', 'good', 'info'];

/** "2 לשיפור · 3 חיוביים": counters for a summary header. */
export function InsightCounts({ items }: { items: InsightItem[] }) {
  const warn = items.filter((i) => i.level === 'warn').length;
  const good = items.filter((i) => i.level === 'good').length;
  const chips = [
    warn ? { level: 'warn' as const, text: warn === 1 ? 'נקודה אחת לשיפור' : `${warn} נקודות לשיפור` } : null,
    good ? { level: 'good' as const, text: good === 1 ? 'נקודה חיובית אחת' : `${good} נקודות חיוביות` } : null,
  ].filter((c): c is NonNullable<typeof c> => c != null);
  if (chips.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {chips.map((c) => {
        const st = groupStyle(c.level);
        return (
          <View key={c.level} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: st.tint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Ionicons name={st.icon} size={14} color={st.color} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: st.color }}>{c.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function InsightList({ items, onPress, grouped = true }: ListProps) {
  if (!grouped) {
    return (
      <View style={{ gap: 8 }}>
        {ORDER.flatMap((level) => items.filter((i) => i.level === level)).map((item, k) => {
          const st = groupStyle(item.level);
          return <InsightCard key={item.title + k} item={item} color={st.color} tint={st.tint} onPress={onPress} />;
        })}
      </View>
    );
  }
  return (
    <View style={{ gap: 18 }}>
      {ORDER.map((level) => {
        const group = items.filter((i) => i.level === level);
        if (group.length === 0) return null;
        const st = groupStyle(level);
        return (
          <View key={level} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name={st.icon} size={18} color={st.color} />
              <Text style={{ fontSize: 16, fontWeight: '800', color: st.color }}>{st.label}</Text>
              <Text style={{ fontSize: 13, color: colors.muted }}>{`(${group.length})`}</Text>
            </View>
            {group.map((item, k) => (
              <InsightCard key={item.title + k} item={item} color={st.color} tint={st.tint} onPress={onPress} />
            ))}
          </View>
        );
      })}
    </View>
  );
}

function InsightCard({ item, color, tint, onPress }: { item: InsightItem; color: string; tint: string; onPress?: (item: InsightItem) => void }) {
  // Accent bar on the start (right) edge; RN-web doesn't flip logical insets.
  const edge = Platform.OS === 'web' ? { right: 0 } : { start: 0 };
  const Box = onPress ? Pressable : View;
  return (
    <Box
      {...(onPress ? { accessibilityRole: 'button' as const, onPress: () => onPress(item) } : {})}
      style={{
        backgroundColor: colors.card,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
        paddingVertical: 12,
        paddingStart: 18,
        paddingEnd: 14,
        gap: 6,
      }}
    >
      <View style={{ position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: color, ...edge }} />
      <PrivateText style={{ fontWeight: '700', fontSize: 15 }}>{item.title}</PrivateText>
      {item.points.map((p, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.muted, marginTop: 8 }} />
          <PrivateText style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.secondaryText }}>{p}</PrivateText>
        </View>
      ))}
      {item.action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: tint, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginTop: 2 }}>
          <Ionicons name="arrow-back-circle" size={16} color={color} />
          <PrivateText style={{ flex: 1, fontSize: 13, fontWeight: '700', color }}>{item.action}</PrivateText>
        </View>
      ) : null}
      {onPress ? (
        <View style={{ position: 'absolute', top: 12, ...(Platform.OS === 'web' ? { left: 12 } : { end: 12 }) }}>
          <Ionicons name="chevron-back" size={16} color={colors.muted} />
        </View>
      ) : null}
    </Box>
  );
}
