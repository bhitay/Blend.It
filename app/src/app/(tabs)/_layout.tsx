import { Tabs } from 'expo-router';
import GlassTabBar from '@/components/GlassTabBar';
import HeaderMenu from '@/components/HeaderMenu';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors, fonts } from '@/components/ui';
import { useDueReports } from '@/lib/dueReports';
import { badgeLabel } from '@/lib/reportDue';

// Bottom bar: בית, הון, [+], תזרים, ביטוחים (components/GlassTabBar.tsx draws it and the "+" in
// the middle). Settings and the rest live in the three-line menu at the top (components/HeaderMenu.tsx).

export default function TabsLayout() {
  const { badges } = useDueReports();
  return (
    <Tabs
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{
        headerTitleAlign: 'center',
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.display, fontWeight: '600', fontSize: 18, color: colors.text },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
        // Right to left: "left" is drawn on the right (the menu), "right" on the left (hide amounts).
        // The assistant is the round button above the tab bar (GlassTabBar).
        headerLeft: () => <HeaderMenu />,
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'דף הבית', tabBarLabel: 'בית' }} />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'הון',
          tabBarBadge: badges.accounts > 0 ? badges.accounts : undefined,
          tabBarAccessibilityLabel: badgeLabel('הון', badges.accounts),
        }}
      />
      <Tabs.Screen
        name="cashflow"
        options={{
          title: 'תזרים',
          tabBarBadge: badges.cashflow > 0 ? badges.cashflow : undefined,
          tabBarAccessibilityLabel: badgeLabel('תזרים', badges.cashflow),
        }}
      />
      <Tabs.Screen
        name="insurance"
        options={{
          title: 'ביטוחים',
          tabBarBadge: badges.insurance > 0 ? badges.insurance : undefined,
          tabBarAccessibilityLabel: badgeLabel('ביטוחים', badges.insurance),
        }}
      />
    </Tabs>
  );
}
