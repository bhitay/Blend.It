// Future plans: the progress row (list and home card) and the card on the home screen.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { fetchPlans, isMissingTable, type Account } from '@/lib/api';
import { formatMoney, todayISO } from '@/lib/format';
import { planProgress, type Plan, type PlanProgress } from '@/lib/plans';
import { monthTitle } from '@/lib/cashflow';
import { useHousehold } from '@/lib/session';
import { PrivateText } from './PrivateText';
import { Card, colors, display, styles, Text } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;

/** The household's plans, reloaded on focus. `missing`: migration 0013 not run yet. */
export function usePlans() {
  const { household } = useHousehold();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setPlans(await fetchPlans(household.id));
      setMissing(false);
      setError(null);
    } catch (e) {
      if (isMissingTable(e)) setMissing(true);
      else setError((e as Error).message);
      setPlans([]);
    }
  }, [household.id]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  return { plans, missing, error, reload: load };
}

export function progressOf(plan: Plan, accounts: Pick<Account, 'id' | 'balance'>[]): PlanProgress {
  const balance = plan.account_id ? (accounts.find((a) => a.id === plan.account_id)?.balance ?? null) : null;
  return planProgress(plan, balance, todayISO());
}

export function statusText(p: PlanProgress, plan: Plan): { text: string; color: string } {
  switch (p.status) {
    case 'done':
      return { text: 'הושג', color: colors.positive };
    case 'on_track':
      return { text: plan.target_date ? `בדרך, עד ${monthTitle(plan.target_date.slice(0, 8) + '01')}` : 'בדרך', color: colors.positive };
    case 'behind':
      return { text: `כדי להגיע בזמן: ${formatMoney(p.monthlyNeeded ?? 0)} בחודש`, color: colors.warning };
    default:
      return { text: p.reachedBy ? `בקצב הזה: ${monthTitle(p.reachedBy)}` : 'בלי תאריך יעד', color: colors.muted };
  }
}

export function PlanRow({ plan, progress, first, onPress }: { plan: Plan; progress: PlanProgress; first?: boolean; onPress?: () => void }) {
  const status = statusText(progress, plan);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress ?? (() => router.push({ pathname: '/plans/edit', params: { id: plan.id } }))}
      style={({ pressed }) => ({ padding: 14, gap: 8, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border, backgroundColor: pressed ? colors.subtle : 'transparent' })}
    >
      <View style={[styles.row, { gap: 10 }]}>
        <Ionicons name={(plan.icon as IconName) || 'flag-outline'} size={20} color={colors.primary} />
        <Text style={{ flex: 1, fontWeight: '600', fontSize: 16 }} numberOfLines={1}>
          {plan.title}
        </Text>
        <PrivateText style={{ fontWeight: '600' }}>{`${formatMoney(progress.saved)} / ${formatMoney(plan.target_amount)}`}</PrivateText>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.subtleStrong, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(progress.ratio * 100)}%`, height: 8, borderRadius: 4, backgroundColor: progress.status === 'behind' ? colors.warning : colors.primary }} />
      </View>
      <PrivateText style={{ fontSize: 12, color: status.color }}>{status.text}</PrivateText>
    </Pressable>
  );
}

/** Home: the plans at a glance (or an invitation to add the first one). Opens the plans screen. */
export function PlansCard({ accounts }: { accounts: Pick<Account, 'id' | 'balance'>[] }) {
  const { plans, missing } = usePlans();
  if (!plans || missing) return null;
  return (
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="תכניות לעתיד"
        onPress={() => router.push('/plans')}
        style={({ pressed }) => [styles.row, { padding: 14, paddingBottom: plans.length ? 4 : 14, backgroundColor: pressed ? colors.subtle : 'transparent' }]}
      >
        <Text style={{ fontSize: 18, ...display }}>תכניות לעתיד</Text>
        <Ionicons name="chevron-back" size={18} color={colors.muted} />
      </Pressable>
      {plans.length ? (
        plans.slice(0, 3).map((p, i) => <PlanRow key={p.id} plan={p} progress={progressOf(p, accounts)} first={i === 0} />)
      ) : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/plans/edit')} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 4 }}>
          <Text style={styles.muted}>דירה, רכב, לימודים או קרן חירום: כמה צריך, עד מתי, וכמה לשים בצד כל חודש.</Text>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>הוספת תכנית ראשונה</Text>
        </Pressable>
      )}
    </Card>
  );
}
