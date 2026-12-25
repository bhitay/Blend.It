// AI insights on an account's page, built from what the app saved for it (the latest report's
// figures, the balance over time, the saved transactions). No new file needed.
//
// Started from the "⋯" menu in the header: a dialog explains and asks; the result is saved
// (account_insights, migration 0010) and stays on the page until the next refresh, for every
// household member. Saving them means the AI isn't asked again each time the page opens.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import AppModal from '@/components/AppModal';
import AdviceView from './AdviceView';
import { Button, colors, ErrorText, SectionTitle, Text, styles } from './ui';
import { accountSnapshot, canAdvise } from '@/lib/accountAdvice';
import { fetchAccountInsight, fetchCategorizedTransactions, saveAccountInsight, type Account, type AccountInsight, type Snapshot } from '@/lib/api';
import { formatDate, todayISO } from '@/lib/format';
import { adviseAccount } from '@/lib/imports';
import { spendingDigest, type MerchantCategory, type SpendingDigest } from '@/lib/quickInsights';

const SPENDING_MONTHS = 6;

/** Whether the "AI insights" menu item makes sense for this account. */
export function accountCanAdvise(account: Account, history: Snapshot[], transactions: number): boolean {
  return account.kind !== 'real_estate' && canAdvise(accountSnapshot(account, history, todayISO()), transactions);
}

/** The date of the data the insights are built from. */
function dataDate(account: Account): string | null {
  return account.details?.as_of ?? account.balance_as_of ?? null;
}

export default function AccountAdvice({
  account,
  history,
  dialogOpen,
  onCloseDialog,
  onShow,
}: {
  account: Account;
  history: Snapshot[];
  dialogOpen: boolean;
  onCloseDialog: () => void;
  /** New insights are on the page: scroll to this y (the section's top inside the page). */
  onShow?: (y: number) => void;
}) {
  const [saved, setSaved] = useState<AccountInsight | null>(null);
  const sectionY = useRef<number | null>(null);
  const scrollWhenLaidOut = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchAccountInsight(account.id).then((x) => alive && setSaved(x));
    return () => {
      alive = false;
    };
  }, [account.id]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const today = todayISO();
      let digest: SpendingDigest | null = null;
      if (account.kind === 'bank' || account.kind === 'credit_card') {
        const since = new Date(Date.parse(`${today}T00:00:00Z`) - SPENDING_MONTHS * 31 * 86_400_000).toISOString().slice(0, 10);
        const txns = await fetchCategorizedTransactions(account.id, since);
        if (txns.length >= 10) {
          const cats = new Map<string, MerchantCategory>();
          for (const t of txns) if (t.category) cats.set(t.description, { category: t.category, is_fixed: t.is_fixed, is_transfer: t.is_transfer });
          digest = spendingDigest(txns, (d) => cats.get(d), account.kind);
        }
      }
      const advice = await adviseAccount(accountSnapshot(account, history, today), digest);
      const next: AccountInsight = { advice, digest, data_as_of: dataDate(account), created_at: new Date().toISOString() };
      setSaved(next); // shown right away, even if saving fails
      onCloseDialog();
      // Take the user to the new insights (the section may not be laid out yet the first time).
      if (sectionY.current != null) onShow?.(sectionY.current);
      else scrollWhenLaidOut.current = true;
      await saveAccountInsight({ accountId: account.id, householdId: account.household_id, advice, digest, dataAsOf: next.data_as_of }).catch(() =>
        setError('התובנות לא נשמרו (צריך להריץ את מיגרציה 0010). הן יוצגו עד שתצאו מהדף.'),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const latest = dataDate(account);
  const stale = saved && latest && saved.data_as_of && latest > saved.data_as_of;

  return (
    <>
      {saved ? (
        <View
          style={{ gap: 16 }}
          onLayout={(e) => {
            sectionY.current = e.nativeEvent.layout.y;
            if (scrollWhenLaidOut.current) {
              scrollWhenLaidOut.current = false;
              onShow?.(sectionY.current);
            }
          }}
        >
          <SectionTitle>תובנות</SectionTitle>
          <AdviceView
            advice={saved.advice}
            digest={saved.digest}
            note={{
              icon: 'time-outline',
              text: `נוצרו ב-${formatDate(saved.created_at.slice(0, 10))}${saved.data_as_of ? `, לפי נתונים מ-${formatDate(saved.data_as_of)}` : ''}`,
            }}
          />
          {stale ? (
            <View style={[styles.row, { justifyContent: 'flex-start', gap: 6 }]}>
              <Ionicons name="refresh-circle-outline" size={16} color={colors.warning} />
              <Text style={{ flex: 1, fontSize: 13, color: colors.warning }}>יש נתונים חדשים מאז. אפשר לרענן את התובנות מהתפריט ⋯ למעלה.</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {!dialogOpen ? <ErrorText>{error}</ErrorText> : null}

      <AppModal visible={dialogOpen} transparent animationType="fade" onRequestClose={() => { if (!busy) onCloseDialog(); }}>
        <Pressable
          accessibilityLabel="סגירה"
          onPress={() => { if (!busy) onCloseDialog(); }}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}
        >
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
            <View style={[styles.row, { justifyContent: 'flex-start', gap: 8 }]}>
              <Ionicons name="bulb-outline" size={20} color={colors.primary} />
              <Text style={{ fontSize: 17, fontWeight: '800', flex: 1 }}>המלצות מעודכנות בלי להעלות קובץ</Text>
            </View>
            <Text style={{ fontSize: 14, lineHeight: 21, color: colors.secondaryText }}>
              {account.kind === 'bank' || account.kind === 'credit_card'
                ? `ניתוח של התנועות שנשמרו ב-${SPENDING_MONTHS} החודשים האחרונים ושל היתרה לאורך זמן.`
                : account.kind === 'investment'
                  ? 'ניתוח של הנתונים שנשמרו מהדוח האחרון ושל השווי לאורך זמן. הקובץ עצמו לא נשמר, ולכן כל נייר בתיק לא נכלל. לניתוח מלא של האחזקות: "רק לתובנות" בייבוא.'
                  : 'ניתוח של הנתונים שנשמרו מהדוח האחרון ושל היתרה לאורך זמן.'}
            </Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>
              {saved
                ? `התובנות יחליפו את הקודמות (מ-${formatDate(saved.created_at.slice(0, 10))}) ויישמרו בדף החשבון.`
                : 'התובנות יישמרו בדף החשבון, וגם בני הבית האחרים יראו אותן.'}
            </Text>
            {busy ? (
              <View style={[styles.row, { justifyContent: 'center', gap: 8, paddingVertical: 10 }]}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.muted}>מכין תובנות… (עד דקה)</Text>
              </View>
            ) : (
              <Button title={saved ? 'הפקת תובנות חדשות' : 'הפקת תובנות'} onPress={run} />
            )}
            {dialogOpen ? <ErrorText>{error}</ErrorText> : null}
          </Pressable>
        </Pressable>
      </AppModal>
    </>
  );
}
