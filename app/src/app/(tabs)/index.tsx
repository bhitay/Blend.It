import { PrivateText } from '@/components/PrivateText';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NetWorthTrend, PartsChart } from '@/components/Charts';
import { DueReportsCard } from '@/components/DueReports';
import { PropertyEquityCards } from '@/components/HomeProperty';
import MergeBanner from '@/components/MergeBanner';
import JoinRequests from '@/components/JoinRequests';
import { UnlinkedMortgageBanner } from '@/components/PropertyCards';
import { Button, Card, colors, display, isDark, Loading, ErrorText, SectionTitle, styles, Text } from '@/components/ui';
import { fetchHouseholdSnapshots, fetchRecentTransactions, type HouseholdSnapshot, type RecentTransaction } from '@/lib/api';
import { inNetWorth } from '@/lib/accountKinds';
import { assetAllocation, assetsByOwner, changesBetween, netWorthByMonth, recentActivity } from '@/lib/dashboard';
import { formatMoney, formatShortDate, todayISO } from '@/lib/format';
import { colorOf } from '@/lib/memberColors';
import { useHousehold } from '@/lib/session';
import { useAccounts } from '@/lib/useAccounts';
import { usePolicies } from '@/lib/usePolicies';
import { InsuranceCard } from '@/components/Insurance';
import { PlansCard } from '@/components/Plans';

/** Home: net worth and its trend, what happened lately, and how the money splits. */
export default function Home() {
  const { household, members, userId } = useHousehold();
  const { accounts, error, refreshing, refresh } = useAccounts();
  const { policies } = usePolicies();
  const [snapshots, setSnapshots] = useState<HouseholdSnapshot[]>([]);
  const [txns, setTxns] = useState<RecentTransaction[]>([]);

  const loadExtras = useCallback(async () => {
    // Charts are extras: if they fail, the rest of the screen still works.
    const [s, t] = await Promise.allSettled([fetchHouseholdSnapshots(household.id), fetchRecentTransactions(household.id)]);
    if (s.status === 'fulfilled') setSnapshots(s.value);
    if (t.status === 'fulfilled') setTxns(t.value);
  }, [household.id]);

  useFocusEffect(
    useCallback(() => {
      loadExtras();
    }, [loadExtras]),
  );

  if (!accounts) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  const today = todayISO();
  // Credit cards are cash flow, not net worth (inNetWorth).
  const owned = accounts.filter(inNetWorth);
  const assets = owned.filter((a) => !a.is_liability).reduce((s, a) => s + a.signed_balance, 0);
  const debts = owned.filter((a) => a.is_liability).reduce((s, a) => s + a.signed_balance, 0);
  const netWorth = assets + debts;
  const trend = netWorthByMonth(accounts, snapshots, today);
  const allocation = assetAllocation(accounts, isDark());
  const owners = members.length > 1 ? assetsByOwner(accounts, members, (id) => colorOf(members, id), userId) : [];
  const activity = recentActivity(txns, accounts);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.screenContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { refresh(); loadExtras(); }} />}
      >
        <JoinRequests />
        <MergeBanner />
        <UnlinkedMortgageBanner accounts={accounts} onRenamed={refresh} />
        <DueReportsCard accounts={accounts} compact policies />

        {/* The one bold element: the family's net worth on a solid pine panel. */}
        <View style={{ backgroundColor: colors.hero, borderRadius: 22, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20, gap: 16 }}>
          <View style={{ gap: 4 }}>
            <Text style={{ color: colors.onHeroMuted, fontSize: 15 }}>השווי הנקי של המשפחה</Text>
            <PrivateText
              style={{ fontSize: 46, lineHeight: 56, ...display, color: netWorth < 0 ? colors.onHeroNegative : colors.onHero }}
              accessibilityLabel={`שווי נקי ${formatMoney(netWorth)}`}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatMoney(netWorth)}
            </PrivateText>
          </View>
          <View style={[styles.row, { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.16)', paddingTop: 14 }]}>
            <Stat label="נכסים" value={assets} />
            <Stat label="התחייבויות" value={debts} />
          </View>
        </View>

        {accounts.length > 0 ? (
          <Card>
            {trend.length >= 2 ? (
              <NetWorthTrend points={trend} changesFor={(from, to) => changesBetween(accounts, snapshots, from, to)} />
            ) : (
              <Text style={[styles.muted, { fontSize: 14 }]}>גרף השינוי לאורך החודשים יתמלא עם הזמן, ככל שתעדכנו יתרות ודוחות.</Text>
            )}
          </Card>
        ) : null}

        {accounts.length === 0 ? (
          <Card>
            <Text style={{ fontWeight: '700', fontSize: 18 }}>בואו נתחיל</Text>
            <Text style={styles.muted}>הוסיפו את החשבונות שלכם: עו"ש, פנסיה, קרן השתלמות, גמל, דירה ומשכנתא.</Text>
            <Button title="הוספת חשבון ראשון" onPress={() => router.push('/account/new')} />
          </Card>
        ) : null}

        {activity.length > 0 ? (
          <View style={{ gap: 8 }}>
            <SectionTitle>פעולות אחרונות</SectionTitle>
            <View style={{ backgroundColor: colors.card, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 4 }}>
              {activity.map((a, k) => (
                <View key={a.key} style={[styles.row, { paddingVertical: 10, gap: 10 }, k > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                  <Text style={{ fontSize: 12, color: colors.muted, minWidth: 40 }}>{formatShortDate(a.date, today)}</Text>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 14 }}>
                      {a.title}
                    </Text>
                    {a.subtitle ? (
                      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>
                        {a.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <PrivateText
                    style={{
                      fontWeight: '700',
                      fontSize: 14,
                      color: a.kind === 'transaction' && a.amount > 0 ? colors.positive : a.kind === 'balance' ? colors.muted : colors.text,
                    }}
                  >
                    {a.kind === 'transaction' && a.amount > 0 ? '+' : ''}
                    {formatMoney(a.amount, 'ILS', a.kind === 'transaction')}
                  </PrivateText>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <PropertyEquityCards accounts={accounts} snapshots={snapshots} />

        <PlansCard accounts={accounts} />

        {policies?.length ? <InsuranceCard policies={policies} /> : null}

        {allocation.length > 0 ? (
          <Card>
            <Text style={{ fontSize: 18, ...display }}>איך מתחלקים הנכסים</Text>
            <PartsChart parts={allocation} onPressPart={(id) => router.push({ pathname: '/group/[id]', params: { id } })} />
          </Card>
        ) : null}

        {owners.length > 1 ? (
          <Card>
            <Text style={{ fontSize: 18, ...display }}>של מי הנכסים</Text>
            <PartsChart parts={owners} />
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: colors.onHeroMuted, fontSize: 14 }}>{label}</Text>
      <PrivateText style={{ fontSize: 19, ...display, color: value < 0 ? colors.onHeroNegative : colors.onHero }}>{formatMoney(value)}</PrivateText>
    </View>
  );
}
