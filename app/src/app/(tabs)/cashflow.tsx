// תזרים: the money that moves each month (in, out, left), separate from the net worth.
// In: recurring incomes (entered once, counted every month by themselves) and rent.
// Out: fixed costs (insurance, mortgage, a rented property's costs) and the credit cards.
// The rules are in lib/cashflow.ts.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DueDot } from '@/components/DueReports';
import { MonthlyInsights } from '@/components/MonthlyInsights';
import { OwnerBadge } from '@/components/Owner';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, colors, display, ErrorText, isDark, Loading, SectionTitle, styles, Text } from '@/components/ui';
import { DueReportsCard } from '@/components/DueReports';
import { fetchAccounts, fetchCardTransactions, fetchIncomeMonths, fetchIncomes, isMissingTable, type Account } from '@/lib/api';
import { tabOfKind } from '@/lib/reportDue';
import { monthChanges, type MonthChanges } from '@/lib/changes';
import { addMonths, monthFlow, monthOf, monthTitle, type FlowLine, type IncomeLine, type IncomeMonth, type RecurringIncome } from '@/lib/cashflow';
import { useDueReports } from '@/lib/dueReports';
import { formatMoney, formatShortDate, todayISO } from '@/lib/format';
import { useHousehold } from '@/lib/session';
import { usePolicies } from '@/lib/usePolicies';

type Data = { accounts: Account[]; incomes: RecurringIncome[]; incomeMonths: IncomeMonth[]; cardTransactions: Awaited<ReturnType<typeof fetchCardTransactions>> };

export default function CashFlow() {
  const { household } = useHousehold();
  const { policies } = usePolicies();
  const due = useDueReports();
  const today = todayISO();
  const [month, setMonth] = useState(monthOf(today));
  const [data, setData] = useState<Data | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const from = addMonths(monthOf(todayISO()), -12);
    try {
      const [accounts, cardTransactions] = await Promise.all([fetchAccounts(household.id), fetchCardTransactions(household.id, from)]);
      let incomes: RecurringIncome[] = [];
      let incomeMonths: IncomeMonth[] = [];
      try {
        [incomes, incomeMonths] = await Promise.all([fetchIncomes(household.id), fetchIncomeMonths(household.id, from)]);
        setMissing(false);
      } catch (e) {
        if (!isMissingTable(e)) throw e;
        setMissing(true); // migration 0013 not run yet: the rest still works
      }
      setData({ accounts, incomes, incomeMonths, cardTransactions });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [household.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  const flow = monthFlow({ month, today, ...data, policies: policies ?? [] });
  const cards = data.accounts.filter((a) => a.kind === 'credit_card' && !a.archived);
  const isThisMonth = month === monthOf(today);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <ErrorText>{error}</ErrorText>
        <DueReportsCard accounts={data.accounts.filter((a) => tabOfKind(a.kind) === 'cashflow')} />

        {/* Month: older on the right (start of a Hebrew line), newer on the left. */}
        <View style={[styles.row, { justifyContent: 'center', gap: 18 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="החודש הקודם" onPress={() => setMonth(addMonths(month, -1))} hitSlop={10}>
            <Ionicons name="chevron-forward" size={22} color={colors.primary} />
          </Pressable>
          <Text style={{ fontSize: 18, minWidth: 130, textAlign: 'center', ...display }}>{isThisMonth ? `החודש, ${monthTitle(month)}` : monthTitle(month)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="החודש הבא"
            onPress={() => setMonth(addMonths(month, 1))}
            disabled={month >= addMonths(monthOf(today), 1)}
            hitSlop={10}
            style={{ opacity: month >= addMonths(monthOf(today), 1) ? 0.3 : 1 }}
          >
            <Ionicons name="chevron-back" size={22} color={colors.primary} />
          </Pressable>
        </View>

        <Card style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <Text style={styles.muted}>{isThisMonth ? 'נשאר החודש' : 'נשאר בחודש'}</Text>
            <PrivateText style={{ fontSize: 40, lineHeight: 48, color: flow.left < 0 ? colors.negative : colors.text, ...display }}>{formatMoney(flow.left)}</PrivateText>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Total label="נכנס" amount={flow.totalIn} color={colors.positive} icon="arrow-down" />
            <Total label="יצא" amount={flow.totalOut} color={colors.negative} icon="arrow-up" />
          </View>
          <Text style={[styles.muted, { fontSize: 12 }]}>התזרים לא משנה את השווי הנקי. הוא מראה רק את מה שזז החודש.</Text>
        </Card>

        {missing ? (
          <Card style={{ backgroundColor: colors.warnBg, borderColor: colors.warnBorder }}>
            <Text style={{ fontWeight: '700' }}>ההכנסות הקבועות עוד לא הופעלו בשרת</Text>
            <Text style={styles.muted}>צריך להריץ פעם אחת את מיגרציה 0013 ב-Supabase (SQL Editor). עד אז מוצגות רק ההוצאות.</Text>
          </Card>
        ) : null}

        <SectionTitle>נכנס</SectionTitle>
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          {flow.incomes.map((l, i) => (
            <IncomeRow key={l.income.id} line={l} month={month} first={i === 0} />
          ))}
          {flow.rent.map((l, i) => (
            <LineRow key={l.key} line={l} first={i === 0 && flow.incomes.length === 0} icon="key-outline" positive />
          ))}
          {flow.incomes.length + flow.rent.length === 0 ? (
            <View style={{ padding: 16, gap: 4 }}>
              <Text style={{ fontWeight: '600' }}>עוד אין הכנסות</Text>
              <Text style={styles.muted}>מזינים פעם אחת משכורת, ביטוח לאומי או שכירות, והן נרשמות כל חודש לבד.</Text>
            </View>
          ) : null}
        </Card>
        {missing ? null : <Button title="הוספת הכנסה קבועה" variant="secondary" onPress={() => router.push('/income')} />}

        {flow.fixed.length ? (
          <>
            <SectionTitle>הוצאות קבועות</SectionTitle>
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              {flow.fixed.map((l, i) => (
                <LineRow
                  key={l.key}
                  line={l}
                  first={i === 0}
                  icon={l.key === 'insurance' ? 'shield-checkmark-outline' : l.key.startsWith('mortgage') ? 'business-outline' : 'home-outline'}
                  onPress={l.key === 'insurance' ? () => router.navigate('/insurance') : undefined}
                />
              ))}
            </Card>
          </>
        ) : null}

        <SectionTitle>כרטיסי אשראי</SectionTitle>
        {cards.length ? (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {cards.map((c, i) => {
              const line = flow.cards.find((x) => x.key === `card-${c.id}`);
              const item = due.byAccount(c.id);
              const day = c.details?.billing_day;
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/account/[id]', params: { id: c.id } })}
                  style={({ pressed }) => [styles.row, { padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.subtle : 'transparent' }]}
                >
                  <Ionicons name="card-outline" size={20} color={colors.primary} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontWeight: '600' }} numberOfLines={1}>
                        {c.name}
                      </Text>
                      <OwnerBadge ownerUserId={c.owner_user_id} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {item && item.status !== 'ok'
                        ? item.status === 'due'
                          ? `${item.label}: הגיע הזמן להעלות את הקובץ`
                          : `${item.label} ב-${formatShortDate(item.availableFrom, today)}`
                        : day
                          ? `יום חיוב: ${day} בחודש`
                          : 'בלי יום חיוב: אפשר להוסיף בעריכת הכרטיס, ותגיע תזכורת'}
                    </Text>
                  </View>
                  {item && item.status !== 'ok' ? <DueDot status={item.status} /> : null}
                  <PrivateText style={{ fontWeight: '600' }}>{formatMoney(line?.amount ?? 0)}</PrivateText>
                </Pressable>
              );
            })}
          </Card>
        ) : (
          <Card style={{ gap: 6 }}>
            <Text style={{ fontWeight: '600' }}>עוד אין כרטיסי אשראי</Text>
            <Text style={styles.muted}>מעלים את קובץ החיובים מאתר חברת האשראי (Excel), והחיובים מסווגים לבד.</Text>
          </Card>
        )}
        <Button title="העלאת קובץ אשראי" variant="secondary" onPress={() => router.push({ pathname: '/upload', params: { kind: 'credit_card' } })} />

        <ChangesCard changes={monthChanges(data.cardTransactions, month)} />

        <MonthlyInsights />
      </ScrollView>
    </SafeAreaView>
  );
}

function Total({ label, amount, color, icon }: { label: string; amount: number; color: string; icon: 'arrow-down' | 'arrow-up' }) {
  return (
    <View style={{ flex: 1, gap: 2, padding: 12, borderRadius: 12, backgroundColor: isDark() ? colors.subtleStrong : colors.subtle }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name={icon} size={14} color={color} />
        <Text style={[styles.muted, { fontSize: 13 }]}>{label}</Text>
      </View>
      <PrivateText style={{ fontSize: 20, ...display }}>{formatMoney(amount)}</PrivateText>
    </View>
  );
}

function IncomeRow({ line, month, first }: { line: IncomeLine; month: string; first: boolean }) {
  const { income } = line;
  const note = [line.fromPayslip ? 'מהתלוש' : line.changed ? 'שונה החודש' : null, line.arrived ? `נכנס ב-${line.date.slice(8)}` : `ייכנס ב-${line.date.slice(8)}`]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/income', params: { id: income.id, month } })}
      style={({ pressed }) => [styles.row, { padding: 14, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border, backgroundColor: pressed ? colors.subtle : 'transparent' }]}
    >
      <Ionicons name="repeat-outline" size={20} color={colors.positive} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontWeight: '600' }} numberOfLines={1}>
            {income.label}
          </Text>
          <OwnerBadge ownerUserId={income.owner_user_id} />
        </View>
        <Text style={[styles.muted, { fontSize: 12 }]}>{note}</Text>
      </View>
      <PrivateText style={{ fontWeight: '600', color: line.arrived ? colors.text : colors.muted }}>{formatMoney(line.amount)}</PrivateText>
      <Ionicons name="chevron-back" size={16} color={colors.muted} />
    </Pressable>
  );
}

function LineRow({
  line,
  first,
  icon,
  positive,
  onPress,
}: {
  line: FlowLine;
  first: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  positive?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { padding: 14, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border, backgroundColor: pressed ? colors.subtle : 'transparent' }]}
    >
      <Ionicons name={icon} size={20} color={positive ? colors.positive : colors.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '600' }} numberOfLines={1}>
          {line.label}
        </Text>
        {line.note ? <Text style={[styles.muted, { fontSize: 12 }]}>{line.note}</Text> : null}
      </View>
      <PrivateText style={{ fontWeight: '600' }}>{formatMoney(line.amount)}</PrivateText>
    </Pressable>
  );
}

/** "מה השתנה החודש": card charges that went up, and new subscriptions, vs the month before. */
function ChangesCard({ changes }: { changes: MonthChanges }) {
  if (!changes.comparedTo) return null;
  const vs = monthTitle(changes.comparedTo).split(' ')[0];
  const rows = [...changes.up, ...changes.added];
  return (
    <>
      <SectionTitle>מה השתנה החודש</SectionTitle>
      <Card style={rows.length ? { padding: 0, gap: 0, overflow: 'hidden' } : { gap: 4 }}>
        {rows.length === 0 ? (
          <>
            <Text style={{ fontWeight: '600' }}>אין שינויים בחיובים הקבועים</Text>
            <Text style={[styles.muted, { fontSize: 13 }]}>{`בדקנו את המנויים והחיובים החוזרים בכרטיסי האשראי לעומת ${vs}. לא התייקר כלום, ולא נוסף מנוי חדש.`}</Text>
          </>
        ) : (
          rows.map((r, i) => (
            <View key={`${r.kind}-${r.name}`} style={[styles.row, { padding: 14, gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}>
              <Ionicons name={r.kind === 'up' ? 'trending-up' : 'sparkles-outline'} size={20} color={r.kind === 'up' ? colors.warning : colors.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: '600' }} numberOfLines={1}>
                  {r.name}
                </Text>
                {r.kind === 'up' ? (
                  <PrivateText style={[styles.muted, { fontSize: 12 }]}>{`התייקר: ${formatMoney(r.from)} ב${vs}, עכשיו ${formatMoney(r.to)}`}</PrivateText>
                ) : (
                  <Text style={[styles.muted, { fontSize: 12 }]}>מנוי חדש: חויב לראשונה החודש</Text>
                )}
              </View>
              <PrivateText style={{ fontWeight: '600', color: r.kind === 'up' ? colors.warning : colors.text }}>
                {r.kind === 'up' ? `+${formatMoney(r.to - r.from)}` : formatMoney(r.amount)}
              </PrivateText>
            </View>
          ))
        )}
      </Card>
      {rows.length ? (
        <Text style={[styles.muted, { fontSize: 12 }]}>{`לעומת ${vs}, מכרטיסי האשראי. כדאי לבדוק שכל אחד מהם בשימוש, ולבטל מה שלא.`}</Text>
      ) : null}
    </>
  );
}

