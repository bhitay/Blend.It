// "תובנות AI עדכניות" on an account's page: fresh insights from what the app saved for it
// (the latest report's figures, the balance over time, the saved transactions). No new file needed.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import AdviceView from './AdviceView';
import { Button, Card, colors, ErrorText, SectionTitle, Text, styles } from './ui';
import { accountSnapshot, canAdvise } from '@/lib/accountAdvice';
import { fetchCategorizedTransactions, type Account, type Snapshot } from '@/lib/api';
import { formatDate, todayISO } from '@/lib/format';
import { adviseAccount } from '@/lib/imports';
import { spendingDigest, type Advice, type MerchantCategory, type SpendingDigest } from '@/lib/quickInsights';

const SPENDING_MONTHS = 6;

export default function AccountAdvice({ account, history, transactions }: { account: Account; history: Snapshot[]; transactions: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ advice: Advice; digest: SpendingDigest | null } | null>(null);

  const today = todayISO();
  const snapshot = accountSnapshot(account, history, today);
  if (!canAdvise(snapshot, transactions)) return null;

  async function run() {
    setBusy(true);
    setError(null);
    try {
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
      setResult({ advice: await adviseAccount(snapshot, digest), digest });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const asOf = account.details?.as_of ?? account.balance_as_of;
  return (
    <>
      <SectionTitle>תובנות AI</SectionTitle>
      {result ? (
        <AdviceView
          advice={result.advice}
          digest={result.digest}
          note={{ icon: 'time-outline', text: `מבוסס על הנתונים שנשמרו${asOf ? `, מעודכנים ל-${formatDate(asOf)}` : ''}` }}
        />
      ) : (
        <Card style={{ gap: 10 }}>
          <View style={[styles.row, { justifyContent: 'flex-start', gap: 8 }]}>
            <Ionicons name="sparkles" size={18} color={colors.primary} />
            <Text style={{ fontWeight: '700', flex: 1 }}>המלצות מעודכנות בלי להעלות קובץ</Text>
          </View>
          <Text style={[styles.muted, { fontSize: 13 }]}>
            {account.kind === 'bank' || account.kind === 'credit_card'
              ? `ניתוח של התנועות שנשמרו ב-${SPENDING_MONTHS} החודשים האחרונים ושל היתרה לאורך זמן.`
              : account.kind === 'investment'
                ? 'ניתוח של הנתונים שנשמרו מהדוח האחרון ושל השווי לאורך זמן. הקובץ עצמו לא נשמר, ולכן כל נייר בתיק לא נכלל. לניתוח מלא של האחזקות: "רק לתובנות" בייבוא.'
                : 'ניתוח של הנתונים שנשמרו מהדוח האחרון ושל היתרה לאורך זמן.'}
          </Text>
          {busy ? (
            <View style={[styles.row, { justifyContent: 'center', gap: 8, paddingVertical: 8 }]}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>מכין תובנות… (עד דקה)</Text>
            </View>
          ) : (
            <Button title="קבלת תובנות AI" onPress={run} />
          )}
          <ErrorText>{error}</ErrorText>
        </Card>
      )}
      {result ? <Button title="רענון התובנות" variant="secondary" onPress={run} loading={busy} /> : null}
    </>
  );
}
