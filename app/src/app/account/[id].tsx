import Ionicons from '@expo/vector-icons/Ionicons';
import { PrivateText } from '@/components/PrivateText';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Platform, Pressable, View, type ScrollViewInstance } from 'react-native';
import AppModal from '@/components/AppModal';
import { InsightList } from '@/components/InsightList';
import { ReportFigures } from '@/components/ReportFigures';
import { ReportHighlights } from '@/components/ReportHighlights';
import AccountAdvice, { accountCanAdvise } from '@/components/AccountAdvice';
import { PropertyCard } from '@/components/PropertyCards';
import { DueDot, dueLine, DUE_COLORS } from '@/components/DueReports';
import { OwnerBadge, OwnerStripe } from '@/components/Owner';
import { PrivacyToggle } from '@/components/PrivateText';
import { Button, Card, colors, display, Field, Loading, ErrorText, Screen, SectionTitle, styles, Text } from '@/components/ui';
import {
  deleteAccount,
  fetchAccount,
  fetchAccounts,
  fetchHistory,
  fetchTransactions,
  setArchived,
  setBalance,
  type Account,
  type Snapshot,
  type Transaction,
} from '@/lib/api';
import { institutionLabel, KINDS } from '@/lib/accountKinds';
import { useDueReports } from '@/lib/dueReports';
import { formatDate, formatMoney, parseAmount, todayISO } from '@/lib/format';
import { accountInsights } from '@/lib/insights';
import { propertyOfMortgage, unlinkedMortgages } from '@/lib/property';

export default function AccountDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [account, setAccount] = useState<Account | null>(null);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [txns, setTxns] = useState<Transaction[]>([]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [all, setAll] = useState<Account[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [adviceOpen, setAdviceOpen] = useState(false);
  const { byAccount } = useDueReports();
  const due = byAccount(id);

  const load = useCallback(async () => {
    try {
      const [a, h, t] = await Promise.all([fetchAccount(id), fetchHistory(id), fetchTransactions(id)]);
      setAccount(a);
      if (a && (a.kind === 'real_estate' || a.kind === 'mortgage')) setAll(await fetchAccounts(a.household_id));
      setHistory(h);
      setTxns(t);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  // Reload when coming back from the edit screen or a category change.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!account) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  const imported = account.source === 'import';
  const sign = account.is_liability ? -1 : 1;
  const insights = accountInsights({ name: account.name, kind: account.kind, balance: account.balance, details: account.details }, todayISO());
  const toImprove = insights.filter((i) => i.level !== 'good');
  const good = insights.filter((i) => i.level === 'good');
  const highlights = account.kind !== 'real_estate' ? (account.details?.highlights ?? []).filter((h) => h.trim()) : [];
  const editButton = (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    <PrivacyToggle />
    <Pressable accessibilityRole="button" accessibilityLabel="אפשרויות" onPress={() => setMenuOpen(true)} hitSlop={10} style={{ paddingHorizontal: 4 }}>
      <Ionicons name="ellipsis-horizontal-circle-outline" size={26} color={colors.primary} />
    </Pressable>
    </View>
  );

  async function saveBalance() {
    const amount = parseAmount(input);
    if (amount == null) return setError('היתרה לא תקינה');
    setError(null);
    setBusy(true);
    try {
      await setBalance(account!.id, amount, account!.is_liability);
      setInput('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    const run = async () => {
      await deleteAccount(account!.id);
      router.back();
    };
    const msg = imported ? 'החשבון, כל התנועות וההיסטוריה שלו יימחקו.' : 'החשבון וכל היסטוריית היתרות שלו יימחקו.';
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(msg)) run();
      return;
    }
    Alert.alert('למחוק את החשבון?', msg, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: run },
    ]);
  }

  return (
    <Screen scrollRef={scrollRef}>
      <Stack.Screen options={{ title: account.name, headerRight: () => editButton }} />
      <Card style={{ overflow: 'hidden', paddingStart: 22 }}>
        <OwnerStripe ownerUserId={account.owner_user_id} width={7} />
        <View style={[styles.row, { justifyContent: 'flex-start', flexWrap: 'wrap' }]}>
          <Text style={styles.muted}>{[KINDS[account.kind].label, institutionLabel(account.institution)].filter(Boolean).join(', ')}</Text>
          <OwnerBadge ownerUserId={account.owner_user_id} />
        </View>
        <PrivateText style={{ fontSize: 34, ...display, color: account.signed_balance < 0 ? colors.negative : colors.text }}>
          {account.balance == null ? '—' : formatMoney(account.signed_balance, account.currency)}
        </PrivateText>
        <Text style={styles.muted}>
          {account.balance_as_of ? `עודכן ${formatDate(account.balance_as_of)}` : 'עוד לא הוזנה יתרה'}
          {imported ? ', מתעדכן מקבצים' : ', הזנה ידנית'}
        </Text>
        {imported && account.kind === 'credit_card' ? (
          <Text style={styles.muted}>הסכום הוא החיובים שעוד לא ירדו מהבנק.</Text>
        ) : null}
      </Card>

      {account.kind === 'real_estate' ? (
        <>
          <SectionTitle>הנכס</SectionTitle>
          <PropertyCard property={account} accounts={all} />
          <Button
            title={account.details?.usage ? 'עריכת פרטי הנכס' : 'הוספת פרטי הנכס'}
            variant="secondary"
            onPress={() => router.push({ pathname: '/property', params: { id: account.id } })}
          />
        </>
      ) : null}

      {account.kind === 'mortgage' && propertyOfMortgage(all, account.id) ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/account/[id]', params: { id: propertyOfMortgage(all, account.id)!.id } })}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <Card style={[styles.row, { paddingVertical: 14 }] as never}>
            <Ionicons name="home" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.muted, { fontSize: 13 }]}>משכנתא על</Text>
              <Text style={{ fontWeight: '700' }}>{propertyOfMortgage(all, account.id)!.name}</Text>
            </View>
            <Ionicons name="chevron-back" size={18} color={colors.muted} />
          </Card>
        </Pressable>
      ) : null}

      {account.kind === 'mortgage' && all.length > 0 && unlinkedMortgages(all).includes(account.id) ? (
        <Button title="על איזו דירה המשכנתא? הוספת דירה" onPress={() => router.push({ pathname: '/property', params: { mortgageId: account.id } })} />
      ) : null}

      {account.details && account.kind !== 'real_estate' ? (
        <>
          <SectionTitle>נתונים מהדוח האחרון</SectionTitle>
          <ReportFigures account={account} />
        </>
      ) : null}

      {insights.length > 0 || highlights.length > 0 ? (
        <>
          <SectionTitle>תובנות</SectionTitle>
          {/* What to improve, then the report's own points, then the one thing that's good. */}
          <View style={{ gap: 8 }}>
            {toImprove.length ? <InsightList items={toImprove} grouped={false} /> : null}
            <ReportHighlights items={highlights} />
            {good.length ? <InsightList items={good} grouped={false} /> : null}
          </View>
        </>
      ) : null}

      {account.kind !== 'real_estate' ? (
        <AccountAdvice
          account={account}
          history={history}
          dialogOpen={adviceOpen}
          onCloseDialog={() => setAdviceOpen(false)}
          onShow={(y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true })}
        />
      ) : null}

      <AppModal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable accessibilityLabel="סגירה" onPress={() => setMenuOpen(false)} style={{ flex: 1 }}>
          {/* Under the "⋯" button: the header's end side, which is the left on screen in Hebrew. */}
          <View
            style={{
              position: 'absolute',
              top: 52,
              ...(Platform.OS === 'web' ? { left: 12 } : { end: 12 }),
              minWidth: 210,
              backgroundColor: colors.card,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              paddingVertical: 4,
              shadowColor: '#000',
              shadowOpacity: 0.18,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            {[
              ...(accountCanAdvise(account, history, txns.length)
                ? [{ icon: 'bulb-outline' as const, label: 'קבלת תובנות', onPress: () => setAdviceOpen(true) }]
                : []),
              { icon: 'create-outline' as const, label: 'עריכה', onPress: () => router.push({ pathname: '/account/edit', params: { id: account.id } }) },
            ].map((item, i) => (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                onPress={() => {
                  setMenuOpen(false);
                  item.onPress();
                }}
                style={({ pressed }) => [
                  styles.row,
                  { justifyContent: 'flex-start', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border },
                  pressed ? { backgroundColor: colors.subtle } : null,
                ]}
              >
                <Ionicons name={item.icon} size={19} color={colors.primary} />
                <Text style={{ fontSize: 15, fontWeight: '600' }}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </AppModal>

      {KINDS[account.kind].report ? (
        <>
          {due && due.status !== 'ok' ? (
            <View style={[styles.row, { justifyContent: 'flex-start', gap: 8 }]}>
              <DueDot status={due.status} />
              <Text style={{ fontWeight: '600', color: due.status === 'due' ? DUE_COLORS.due.dot : colors.warning }}>{dueLine(due)}</Text>
            </View>
          ) : null}
          <Button
            title="עדכון מדוח חדש"
            variant={due?.status === 'due' ? 'primary' : 'secondary'}
            onPress={() => router.push({ pathname: '/upload', params: { accountId: account.id } })}
          />
        </>
      ) : null}

      {account.kind !== 'credit_card' ? (
        <Card>
          <Field
            label={account.is_liability ? 'עדכון יתרת חוב' : 'עדכון יתרה'}
            value={input}
            onChangeText={setInput}
            keyboardType="numbers-and-punctuation"
            placeholder="₪"
            onSubmitEditing={saveBalance}
          />
          <ErrorText>{error}</ErrorText>
          <Button title="עדכון" onPress={saveBalance} loading={busy} disabled={!input.trim()} />
        </Card>
      ) : null}

      {txns.length > 0 ? (
        <>
          <SectionTitle>תנועות אחרונות</SectionTitle>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {txns.map((t, i) => (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityHint="שינוי סיווג"
                onPress={() =>
                  router.push({
                    pathname: '/category',
                    params: { description: t.description, category: t.category ?? '', amount: String(t.amount) },
                  })
                }
                style={({ pressed }) => [
                  styles.row,
                  { paddingVertical: 10, opacity: pressed ? 0.6 : 1 },
                  i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1}>{t.description}</Text>
                  <PrivateText style={[styles.muted, { fontSize: 12 }]}>
                    {[
                      formatDate(t.date),
                      t.category ?? 'לא מסווג',
                      t.status === 'pending' ? 'ממתין' : null,
                      t.installments ? `תשלום ${t.installments.number}/${t.installments.total}` : null,
                      t.original_currency && t.original_currency !== 'ILS' && t.original_amount != null
                        ? formatMoney(t.original_amount, t.original_currency, true)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </PrivateText>
                </View>
                <PrivateText style={{ fontWeight: '600', color: t.amount > 0 ? colors.positive : colors.text }}>
                  {formatMoney(t.amount, 'ILS', true)}
                </PrivateText>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      {history.length > 0 ? (
        <>
          <SectionTitle>היסטוריית יתרות</SectionTitle>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {history.map((s, i) => (
              <View
                key={s.as_of}
                style={[styles.row, { paddingVertical: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
              >
                <Text style={styles.muted}>{formatDate(s.as_of)}</Text>
                <PrivateText style={{ fontWeight: '600' }}>{formatMoney(sign * s.balance, account.currency)}</PrivateText>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Button title="עריכת פרטי החשבון" variant="secondary" onPress={() => router.push({ pathname: '/account/edit', params: { id: account.id } })} />
      <Button
        title="העברה לארכיון"
        variant="secondary"
        onPress={async () => {
          await setArchived(account.id, true);
          router.back();
        }}
      />
      <Button title="מחיקת החשבון" variant="danger" onPress={confirmDelete} />
    </Screen>
  );
}
