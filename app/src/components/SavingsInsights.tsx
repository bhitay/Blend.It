// The הון tab: what to improve across pension, study funds, provident funds and managers'
// insurance (fees, negative returns, liquidity). Each card opens its account.

import { router } from 'expo-router';
import { View } from 'react-native';
import { InsightList } from './InsightList';
import { SectionTitle } from './ui';
import type { Account } from '@/lib/api';
import { savingsInsights, type Insight } from '@/lib/insights';

export function SavingsInsights({ accounts }: { accounts: Account[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const items = savingsInsights(
    accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, name: a.name, kind: a.kind, details: a.details })),
    today,
  );
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>לשיפור בחסכונות</SectionTitle>
      <InsightList
        items={items}
        grouped={false}
        onPress={(i) => {
          const id = (i as Insight).accountId;
          if (id) router.push({ pathname: '/account/[id]', params: { id } });
        }}
      />
    </View>
  );
}
