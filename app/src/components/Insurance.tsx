// Insurance pieces shared by the Accounts tab, Home and the insurance screens.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { formatDate, formatMoney, todayISO } from '@/lib/format';
import { daysUntil, monthlyPremium, monthlyTotal, nextRenewal, shortInsurer, typeLabel, type Policy } from '@/lib/insurance';
import { useHousehold } from '@/lib/session';
import { PrivateText } from './PrivateText';
import { colors, display, isDark, styles, Text } from './ui';

/** Whose policy it is: "שלי", the member's name, or the name typed for someone else. */
export function useInsuredName() {
  const { members, userId } = useHousehold();
  return (p: Pick<Policy, 'owner_user_id' | 'insured_label'>) => {
    if (p.owner_user_id) {
      if (p.owner_user_id === userId) return 'שלי';
      return members.find((m) => m.user_id === p.owner_user_id)?.display_name ?? 'חבר/ה לשעבר';
    }
    return p.insured_label?.trim() || 'לא צוין';
  };
}

/** "בעוד 12 ימים" / "היום" / "15/01/2027". */
export function renewalText(iso: string, today = todayISO()): string {
  const d = daysUntil(iso, today);
  if (d === 0) return 'מתחדש היום';
  if (d === 1) return 'מתחדש מחר';
  if (d > 1 && d <= 45) return `מתחדש בעוד ${d} ימים`;
  return `חידוש ${formatDate(iso)}`;
}

export function PolicyRow({ policy, first }: { policy: Policy; first?: boolean }) {
  const monthly = monthlyPremium(policy);
  const soon = policy.renewal_date ? daysUntil(policy.renewal_date, todayISO()) : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/insurance/policy', params: { id: policy.id } })}
      style={({ pressed }) => [
        styles.row,
        { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? colors.subtle : 'transparent' },
        !first && { borderTopWidth: 1, borderTopColor: colors.border },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700' }}>{typeLabel(policy.type)}</Text>
        <Text style={[styles.muted, { fontSize: 13 }]} numberOfLines={1}>
          {[shortInsurer(policy.insurer), policy.product].filter(Boolean).join(', ')}
        </Text>
        {policy.renewal_date && soon != null && soon >= 0 ? (
          <Text style={{ fontSize: 12, color: soon <= 30 ? colors.warning : colors.muted }}>{renewalText(policy.renewal_date)}</Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        {policy.premium != null ? (
          <>
            <PrivateText style={{ fontWeight: '700' }}>{formatMoney(monthly)}</PrivateText>
            <Text style={[styles.muted, { fontSize: 12 }]}>בחודש</Text>
          </>
        ) : (
          <Text style={[styles.muted, { fontSize: 13 }]}>בלי פרמיה</Text>
        )}
      </View>
      <Ionicons name="chevron-back" size={16} color={colors.muted} />
    </Pressable>
  );
}

/** The insurance card in the Accounts tab: monthly cost, count, the next renewal. */
export function InsuranceCard({ policies }: { policies: Policy[] }) {
  const total = monthlyTotal(policies);
  const next = nextRenewal(policies, todayISO());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="ביטוחים"
      onPress={() => router.push('/insurance')}
      style={({ pressed }) => ({
        backgroundColor: pressed ? colors.subtle : colors.card,
        borderRadius: 16,
        borderWidth: isDark() ? 1 : 0,
        borderColor: colors.border,
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 6,
      })}
    >
      <View style={[styles.row, { gap: 12 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ fontSize: 21, ...display }}>
            ביטוחים
          </Text>
          <Text style={[styles.muted, { fontSize: 13 }]}>
            {policies.length === 0 ? 'חיים, בריאות, סיעודי, דירה, רכב' : policies.length === 1 ? 'פוליסה אחת' : `${policies.length} פוליסות`}
          </Text>
        </View>
        {policies.length ? (
          <View style={{ alignItems: 'flex-end' }}>
            <PrivateText style={{ fontSize: 19, ...display }}>{formatMoney(total)}</PrivateText>
            <Text style={[styles.muted, { fontSize: 12 }]}>בחודש</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-back" size={18} color={colors.muted} />
      </View>
      {policies.length === 0 ? (
        <Text style={{ fontSize: 14, color: colors.primary, fontWeight: '700' }}>הוספה, או ייבוא כל הביטוחים מהר הביטוח</Text>
      ) : next?.renewal_date ? (
        <Text style={{ fontSize: 13, color: daysUntil(next.renewal_date, todayISO()) <= 30 ? colors.warning : colors.muted }}>
          {`${typeLabel(next.type)}: ${renewalText(next.renewal_date)}`}
        </Text>
      ) : null}
    </Pressable>
  );
}
