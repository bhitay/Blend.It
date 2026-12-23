// Home screen: how much of each property is already the family's, and how that grew.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { Account, HouseholdSnapshot } from '@/lib/api';
import { equityProgress, HEBREW_MONTHS_FULL } from '@/lib/dashboard';
import { formatMoney, todayISO } from '@/lib/format';
import { EquityBar } from './PropertyMortgage';
import { PrivateText } from './PrivateText';
import { Card, colors, display, styles, Text } from './ui';

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;

export function PropertyEquityCards({ accounts, snapshots }: { accounts: Account[]; snapshots: HouseholdSnapshot[] }) {
  const today = todayISO();
  const mortgages = accounts.filter((a) => a.kind === 'mortgage');
  const cards = accounts
    .filter((a) => a.kind === 'real_estate')
    .map((p) => ({ p, e: equityProgress(p, mortgages, snapshots, today) }))
    .filter((x): x is { p: Account; e: NonNullable<typeof x.e> } => x.e != null);
  if (cards.length === 0) return null;

  return (
    <>
      {cards.map(({ p, e }) => {
        const [sy, sm] = (e.since ?? '').split('-').map(Number);
        const sinceLabel = e.since ? `מאז ${HEBREW_MONTHS_FULL[sm - 1]}${sy !== Number(today.slice(0, 4)) ? ` ${sy}` : ''}` : null;
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityHint="פתיחת פרטי הדירה"
            onPress={() => router.push({ pathname: '/account/[id]', params: { id: p.id } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Card style={{ gap: 12 }}>
              <View style={[styles.row, { gap: 8 }]}>
                <Ionicons name="home-outline" size={18} color={colors.primary} />
                <Text style={{ flex: 1, fontWeight: '700', fontSize: 17 }} numberOfLines={1}>
                  {p.name}
                </Text>
                <Ionicons name="chevron-back" size={18} color={colors.muted} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text style={{ fontSize: 30, ...display, color: colors.primary }}>{`${Math.round(e.share * 100)}%`}</Text>
                <Text style={{ color: colors.muted }}>{e.mortgage > 0 ? 'מהדירה כבר שלכם' : 'מהדירה שלכם, בלי משכנתא'}</Text>
              </View>
              <EquityBar value={e.value} mortgage={e.mortgage} />
              {e.equityGain != null && sinceLabel ? (
                <View style={{ backgroundColor: colors.primarySoft, borderRadius: 10, padding: 10, gap: 2 }}>
                  <PrivateText style={{ fontWeight: '700', color: e.equityGain >= 0 ? colors.positive : colors.negative }}>
                    {`החלק שלכם ${e.equityGain >= 0 ? 'גדל' : 'קטן'} ב-${formatMoney(Math.abs(e.equityGain))} ${sinceLabel}`}
                  </PrivateText>
                  {e.paidDown ? <PrivateText style={[styles.muted, { fontSize: 13 }]}>{`${signed(e.paidDown)} מתשלומי המשכנתא`}</PrivateText> : null}
                  {e.valueChange ? <PrivateText style={[styles.muted, { fontSize: 13 }]}>{`${signed(e.valueChange)} משינוי בשווי הדירה`}</PrivateText> : null}
                </View>
              ) : null}
              {e.mortgageEnd && e.mortgage > 0 ? (
                <Text style={[styles.muted, { fontSize: 13 }]}>{`המשכנתא מסתיימת ב-${e.mortgageEnd.slice(0, 4)}`}</Text>
              ) : null}
            </Card>
          </Pressable>
        );
      })}
    </>
  );
}
