import { Tabs } from 'expo-router';
import GlassTabBar from '@/components/GlassTabBar';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors, fonts } from '@/components/ui';
import { useDueReports } from '@/lib/dueReports';

// Tab bar: a floating glass capsule (components/GlassTabBar.tsx). Icons are set there by route name.

export default function TabsLayout() {
  const { dueCount } = useDueReports();
  return (
    <Tabs
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{
        headerTitleAlign: 'center',
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.display, fontWeight: '700', fontSize: 20, color: colors.text },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'דף הבית' }} />
      <Tabs.Screen name="import" options={{ title: 'ייבוא ותובנות', tabBarLabel: 'ייבוא' }} />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'חשבונות',
          tabBarBadge: dueCount > 0 ? dueCount : undefined,
          tabBarAccessibilityLabel: dueCount === 0 ? 'חשבונות' : dueCount === 1 ? 'חשבונות, דוח אחד לעדכון' : `חשבונות, ${dueCount} דוחות לעדכון`,
        }}
      />
      {/* Settings has its own stack (menu → section pages) with its own header. */}
      <Tabs.Screen name="settings" options={{ title: 'הגדרות', headerShown: false }} />
    </Tabs>
  );
}
