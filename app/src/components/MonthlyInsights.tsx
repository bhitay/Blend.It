import { PrivateText } from '@/components/PrivateText';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Card, Chips, colors, ErrorText, SectionTitle, Text, styles } from '@/components/ui';
import { InsightCounts, InsightList, toPoints, type InsightItem } from '@/components/InsightList';
import { fetchAccounts, type Account } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { fetchMonthlyTotals, fetchTransactionsSince, type CategorizedTransaction, type MonthlyCategoryTotal } from '@/lib/imports';
import { buildInsights, previousMonths, summarizeMonth, type Insight } from '@/lib/insights';
import { useHousehold } from '@/lib/session';

const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function monthLabel(m: string) {
  const [y, mm] = m.split('-').map(Number);
  return `${MONTH_NAMES[mm - 1]} ${String(y).slice(2)}`;
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The family's own monthly picture, from the transactions they saved: income, expenses,
 * recommendations and where the money went. Shown in the תזרים tab.
 */
export function MonthlyInsights() {
  const { household } = useHousehold();
  const [totals, setTotals] = useState<MonthlyCategoryTotal[] | null>(null);
  const [txns, setTxns] = useState<CategorizedTransaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [month, setMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const from = previousMonths(currentMonth(), 8).at(-1)!;
      const [t, x, a] = await Promise.all([
        fetchMonthlyTotals(household.id, from),
        fetchTransactionsSince(household.id, from),
        fetchAccounts(household.id),
      ]);
      setTotals(t);
      setTxns(x);
      setAccounts(a);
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

  const hasData = (totals ?? []).length > 0;
  // The current month is always first, even before anything was saved for it.
  const months = useMemo(
    () => [...new Set([currentMonth(), ...(totals ?? []).map((t) => t.month)])].sort().reverse().slice(0, 6),
    [totals],
  );
  // Default: the current month (counted so far, by purchase date).
  const selected = month ?? currentMonth();

  const summary = useMemo(() => (totals && selected ? summarizeMonth(totals, selected) : null), [totals, selected]);
  const insights: Insight[] = useMemo(
    () =>
      totals && selected
        ? buildInsights({
            month: selected,
            totals,
            transactions: txns,
            accounts: accounts.map((a) => ({ name: a.name, kind: a.kind, details: a.details })),
            today: new Date().toISOString().slice(0, 10),
          })
        : [],
    [totals, txns, accounts, selected],
  );

  const items: InsightItem[] = insights.map((i) => ({ level: i.level, title: i.title, points: toPoints(i.body) }));

  if (!totals) return error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />;

  if (!hasData || !summary) {
    return (
      <>
        <SectionTitle>התובנות שלכם</SectionTitle>
        <Card style={{ gap: 4 }}>
          <Text style={{ fontWeight: '700' }}>עוד אין נתונים לניתוח חודשי</Text>
          <Text style={[styles.muted, { fontSize: 14 }]}>שמרו קובץ Excel של עו"ש או של כרטיס אשראי, והניתוח החודשי שלכם יופיע כאן.</Text>
        </Card>
      </>
    );
  }

  const maxCat = Math.max(1, ...summary.categories.map((c) => c.amount));

  return (
    <>
      <SectionTitle>התובנות שלכם</SectionTitle>
      <Chips options={months.map((m) => ({ id: m, label: monthLabel(m) }))} value={selected} onChange={setMonth} />
    <Card>
      <View style={styles.row}>
        <Stat label="הכנסות" value={summary.income} color={colors.positive} />
        <Stat label="הוצאות" value={summary.expenses} />
        <Stat label="נשאר" value={summary.net} color={summary.net < 0 ? colors.negative : colors.text} />
      </View>
      {summary.savingsRate != null ? (
        <Text style={styles.muted}>שיעור חיסכון: {Math.round(summary.savingsRate * 100)}%</Text>
      ) : null}
      {summary.expenses > 0 ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.border }}>
            <View style={{ flex: summary.fixed, backgroundColor: colors.primary }} />
            <View style={{ flex: summary.variable, backgroundColor: colors.barSoft }} />
          </View>
          <View style={styles.row}>
            <PrivateText style={[styles.muted, { fontSize: 13 }]}>קבועות {formatMoney(summary.fixed)}</PrivateText>
            <PrivateText style={[styles.muted, { fontSize: 13 }]}>משתנות {formatMoney(summary.variable)}</PrivateText>
          </View>
        </View>
      ) : null}
      {summary.income === 0 && summary.expenses === 0 ? (
        <Text style={[styles.muted, { fontSize: 13 }]}>עוד אין תנועות שמורות בחודש הזה. מעלים קובץ, והוא יתעדכן.</Text>
      ) : selected === currentMonth() ? (
        <Text style={[styles.muted, { fontSize: 13 }]}>החודש עוד לא נגמר: אלה התנועות עד עכשיו.</Text>
      ) : null}
    </Card>

    {insights.length > 0 ? (
      <View style={{ gap: 10 }}>
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          <SectionTitle>תובנות והמלצות</SectionTitle>
          <InsightCounts items={items} />
        </View>
        <InsightList items={items} />
      </View>
    ) : null}

    <SectionTitle>לאן הלך הכסף</SectionTitle>
    <Card style={{ gap: 10 }}>
      {summary.categories.map((c) => (
        <View key={c.category} style={{ gap: 4 }}>
          <View style={styles.row}>
            <Text style={{ flex: 1 }}>
              {c.category}
              {c.isFixed ? <Text style={[styles.muted, { fontSize: 12 }]}>, קבועה</Text> : null}
            </Text>
            <PrivateText style={{ fontWeight: '600' }}>{formatMoney(c.amount)}</PrivateText>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden', flexDirection: 'row' }}>
            <View style={{ width: `${(c.amount / maxCat) * 100}%`, backgroundColor: c.isFixed ? colors.primary : colors.barSoft }} />
          </View>
        </View>
      ))}
      {summary.categories.length === 0 ? <Text style={styles.muted}>אין הוצאות בחודש הזה.</Text> : null}
    </Card>
    </>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={styles.muted}>{label}</Text>
      <PrivateText style={{ fontWeight: '800', fontSize: 18, color: color ?? colors.text }}>{formatMoney(value)}</PrivateText>
    </View>
  );
}
