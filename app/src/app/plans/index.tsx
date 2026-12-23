// Future plans: every goal with its progress, and how much a month gets there in time.

import { router } from 'expo-router';
import { PlanRow, progressOf, usePlans } from '@/components/Plans';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, ErrorText, Loading, Screen, styles, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useAccounts } from '@/lib/useAccounts';

export default function PlansScreen() {
  const { plans, missing, error } = usePlans();
  const { accounts } = useAccounts();
  if (!plans) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  if (missing) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontWeight: '700' }}>התכניות לעתיד עוד לא הופעלו בשרת</Text>
          <Text style={styles.muted}>צריך להריץ פעם אחת את מיגרציה 0013 ב-Supabase (SQL Editor). אחרי זה אפשר להוסיף תכניות.</Text>
        </Card>
      </Screen>
    );
  }

  const progress = plans.map((p) => progressOf(p, accounts ?? []));
  const monthly = plans.reduce((s, p, i) => s + (progress[i].status === 'done' ? 0 : (p.monthly_contribution ?? 0)), 0);

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {plans.length ? (
        <>
          <Card style={{ gap: 4 }}>
            <Text style={styles.muted}>שמים בצד כל חודש</Text>
            <PrivateText style={{ fontSize: 30, fontWeight: '600' }}>{formatMoney(monthly)}</PrivateText>
            <Text style={[styles.muted, { fontSize: 12 }]}>{plans.length === 1 ? 'לתכנית אחת' : `ל-${plans.length} תכניות`}</Text>
          </Card>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {plans.map((p, i) => (
              <PlanRow key={p.id} plan={p} progress={progress[i]} first={i === 0} />
            ))}
          </Card>
        </>
      ) : (
        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700', fontSize: 17 }}>מה אתם רוצים להשיג?</Text>
          <Text style={styles.muted}>
            דירה, רכב, לימודים, חתונה או קרן חירום. מזינים כמה צריך ועד מתי, ורואים כמה לשים בצד כל חודש ואם אתם בדרך.
          </Text>
        </Card>
      )}
      <Button title="תכנית חדשה" onPress={() => router.push('/plans/edit')} />
    </Screen>
  );
}
