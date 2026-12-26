import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { DueReportsCard } from '@/components/DueReports';
import { PolicyRow, renewalText, useInsuredName } from '@/components/Insurance';
import { InsightList, type InsightItem } from '@/components/InsightList';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, colors, display, ErrorText, Loading, Screen, SectionTitle, styles, Text } from '@/components/ui';
import { fetchAccounts } from '@/lib/api';
import { formatMoney, todayISO } from '@/lib/format';
import { HAR_HABITUACH_URL, monthlyTotal, nextRenewal, policyInsights, typeLabel, type Policy } from '@/lib/insurance';
import { useHousehold } from '@/lib/session';
import { usePolicies } from '@/lib/usePolicies';

/** All the family's policies: the monthly cost, insights, and the policies by person. */
export default function InsuranceScreen() {
  const { household } = useHousehold();
  const { policies, error, missing } = usePolicies();
  const nameOf = useInsuredName();
  const [hasMortgage, setHasMortgage] = useState(false);

  useEffect(() => {
    fetchAccounts(household.id)
      .then((a) => setHasMortgage(a.some((x) => x.kind === 'mortgage')))
      .catch(() => {});
  }, [household.id]);

  const today = todayISO();
  const insights: InsightItem[] = (policies ?? []).length
    ? policyInsights(policies!, { today, hasMortgage, nameOf }).map((i) => ({ level: i.tone, title: i.title, points: i.points, action: i.action }))
    : [];

  if (!policies) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  if (missing) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontWeight: '700' }}>הביטוחים עוד לא הופעלו בשרת</Text>
          <Text style={styles.muted}>צריך להריץ פעם אחת את מיגרציה 0012 ב-Supabase (SQL Editor). אחרי זה אפשר להוסיף ביטוחים.</Text>
        </Card>
      </Screen>
    );
  }

  // By person, the people with the most policies first.
  const byPerson = new Map<string, Policy[]>();
  for (const p of policies) byPerson.set(nameOf(p), [...(byPerson.get(nameOf(p)) ?? []), p]);
  const groups = [...byPerson].sort((a, b) => b[1].length - a[1].length);
  const next = nextRenewal(policies, today);

  return (
    <Screen>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <DueReportsCard accounts={[]} policies />

      {policies.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={styles.muted}>עלות הביטוחים בחודש</Text>
          <PrivateText style={{ fontSize: 40, lineHeight: 48, ...display }}>{formatMoney(monthlyTotal(policies))}</PrivateText>
          <PrivateText style={[styles.muted, { fontSize: 13 }]}>
            {[`${policies.length} פוליסות`, `בשנה ${formatMoney(monthlyTotal(policies) * 12)}`].join(', ')}
          </PrivateText>
          {next?.renewal_date ? (
            <Text style={{ fontSize: 13, color: colors.secondaryText }}>{`הבא בתור: ${typeLabel(next.type)}, ${renewalText(next.renewal_date, today)}`}</Text>
          ) : null}
        </Card>
      ) : (
        <Card>
          <Text style={{ fontSize: 20, ...display }}>כל הביטוחים של המשפחה במקום אחד</Text>
          <Text style={[styles.muted, { lineHeight: 21 }]}>
            חיים, בריאות, סיעודי, דירה ורכב: כמה הם עולים בחודש, מתי הם מתחדשים, ואם משלמים פעמיים על אותו כיסוי.
          </Text>
        </Card>
      )}

      {insights.length ? (
        <>
          <SectionTitle>מה מצאנו</SectionTitle>
          <InsightList items={insights} />
        </>
      ) : null}

      {groups.map(([name, list]) => (
        <View key={name} style={{ gap: 8 }}>
          <SectionTitle>{name}</SectionTitle>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {list.map((p, i) => (
              <PolicyRow key={p.id} policy={p} first={i === 0} />
            ))}
          </Card>
        </View>
      ))}

      <View style={{ gap: 10 }}>
        <Button title="ייבוא מהר הביטוח" onPress={() => router.push('/insurance/import')} />
        <Button title="הוספת ביטוח ידנית" variant="secondary" onPress={() => router.push('/insurance/policy')} />
      </View>

      <Card style={{ gap: 6, backgroundColor: colors.subtle, borderColor: colors.subtle }}>
        <Text style={{ fontWeight: '700' }}>איך מוציאים את הקובץ מהר הביטוח</Text>
        <Text style={[styles.muted, { lineHeight: 21 }]}>
          1. נכנסים לאתר הר הביטוח של משרד האוצר, עם תעודת זהות וקוד שמגיע ב-SMS.{'\n'}
          2. במסך הביטוחים לוחצים על ייצוא לאקסל.{'\n'}
          3. מעלים את הקובץ כאן. מספרי תעודת זהות ופוליסה נשארים בטלפון, ולא נשמרים.
        </Text>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(HAR_HABITUACH_URL)} hitSlop={6}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>לאתר הר הביטוח ←</Text>
        </Pressable>
      </Card>
    </Screen>
  );
}
