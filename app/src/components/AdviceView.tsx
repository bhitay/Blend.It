// AI insights view: the bottom line, key figures as tiles, the spending breakdown (for a bank /
// card digest), then grouped bullets. Used for a file (import screen) and for a saved account.

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { InsightCounts, InsightList, type InsightItem } from './InsightList';
import { PrivateText } from './PrivateText';
import { Card, colors, Text, styles } from './ui';
import { formatDate, formatMoney } from '@/lib/format';
import type { Advice, SpendingDigest } from '@/lib/quickInsights';

type IconName = keyof typeof Ionicons.glyphMap;

/** Insights on a file: header with the bottom line, key figures as tiles, then grouped bullets. */
export default function AdviceView({ advice, digest, note }: { advice: Advice; digest: SpendingDigest | null; note: { icon: IconName; text: string } }) {
  const top = digest?.by_category.slice(0, 5) ?? [];
  const maxCat = Math.max(1, ...top.map((c) => c.amount));
  const items: InsightItem[] = advice.findings.map((f) => ({ level: f.level, title: f.title, points: f.points ?? [], action: f.action }));
  return (
    <>
      <Card style={{ gap: 10 }}>
        <View style={[styles.row, { gap: 8, justifyContent: 'flex-start' }]}>
          <Ionicons name="bulb-outline" size={18} color={colors.primary} />
          <Text style={{ fontSize: 19, fontWeight: '800', flex: 1 }}>{advice.title}</Text>
        </View>
        <PrivateText style={{ fontSize: 15, lineHeight: 22, color: colors.secondaryText }}>{advice.summary}</PrivateText>
        <InsightCounts items={items} />
        <View style={[styles.row, { gap: 6, justifyContent: 'flex-start' }]}>
          <Ionicons name={note.icon} size={14} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: 12, flex: 1 }]} numberOfLines={2}>
            {note.text}
          </Text>
        </View>
      </Card>

      {advice.figures.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {advice.figures.map((f, i) => (
            <View key={f.label + i} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 2 }}>
              <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={2}>
                {f.label}
              </Text>
              <PrivateText style={{ fontSize: 18, fontWeight: '800' }}>{f.value}</PrivateText>
            </View>
          ))}
        </View>
      ) : null}

      {digest && top.length > 0 ? (
        <Card style={{ gap: 10 }}>
          <View style={styles.row}>
            <Text style={{ fontWeight: '700' }}>{digest.source === 'credit_card' ? 'לאן הלכו החיובים' : 'לאן הלך הכסף'}</Text>
            <PrivateText style={{ fontWeight: '800' }}>{formatMoney(digest.expenses)}</PrivateText>
          </View>
          {top.map((c) => (
            <View key={c.category} style={{ gap: 4 }}>
              <View style={styles.row}>
                <Text style={{ flex: 1, fontSize: 14 }}>{c.category}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{`${Math.round(c.share * 100)}%`}</Text>
                <PrivateText style={{ fontWeight: '600', fontSize: 14, minWidth: 80, textAlign: 'left' }}>{formatMoney(c.amount)}</PrivateText>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.subtle, overflow: 'hidden', flexDirection: 'row' }}>
                <View style={{ width: `${(c.amount / maxCat) * 100}%`, backgroundColor: c.is_fixed ? colors.primary : colors.barSoft, borderRadius: 3 }} />
              </View>
            </View>
          ))}
          <Text style={[styles.muted, { fontSize: 12 }]}>
            {`${formatDate(digest.period_from)} עד ${formatDate(digest.period_to)} · ${digest.transactions} תנועות${digest.income > 0 ? ` · הכנסות ${formatMoney(digest.income)}` : ''}`}
          </Text>
        </Card>
      ) : null}

      <InsightList items={items} />
      <Text style={[styles.muted, { fontSize: 12 }]}>נוצר ב-AI. זה מידע כללי ולא ייעוץ פיננסי אישי.</Text>
    </>
  );
}
